package com.mora.wasla.data

import android.app.Application
import android.content.Context
import android.content.SharedPreferences
import com.mora.wasla.crypto.KeyVault
import com.mora.wasla.crypto.WaslaCrypto
import com.mora.wasla.net.Api
import com.mora.wasla.net.ApiException
import com.mora.wasla.net.Http
import com.mora.wasla.net.Socket
import org.json.JSONObject
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.KeyFactory
import javax.crypto.SecretKey

data class Contact(
    val username: String,
    val name: String,
    val unread: Int,
    val lastText: String?,
    val lastTs: Long,
    val lastMine: Boolean,
)

data class Reaction(val emoji: String, val count: Int, val mine: Boolean)

data class Msg(
    val id: Long,
    val cid: String?,
    val mine: Boolean,
    val text: String,
    val ts: Long,
    val kind: String,
    val pending: Boolean = false,
    val failed: Boolean = false,
    val replyTo: Long? = null,
    val replyText: String? = null,
    val fwdFrom: String? = null,
    val edited: Boolean = false,
    val deleted: Boolean = false,
    val reactions: List<Reaction> = emptyList(),
    // Media: the server blob name, the message's own key (base64), and the decrypted local file once we have it.
    val file: String? = null,
    val mediaKey: String? = null,
    val mediaMime: String? = null,
    val durSec: Double = 0.0,
    val localPath: String? = null,
)

/** Everything the screens talk to: session, keys, HTTP and the socket. */
class WaslaRepo(app: Application) {
    val prefs: SharedPreferences = app.getSharedPreferences("wasla", Context.MODE_PRIVATE)
    val http = Http(prefs)
    val api = Api(http)
    val socket = Socket(http)

    var me: JSONObject? = null
    var username: String = ""
    var displayName: String = ""

    private var priv: ECPrivateKey? = null
    private val peerPub = HashMap<String, ECPublicKey>()
    private val shared = HashMap<String, SecretKey>()

    // ---------- keys ----------

    /** Restores the unlocked identity key from the keystore. False means the password is needed. */
    fun unlockFromVault(): Boolean {
        val pkcs8 = KeyVault.get(prefs, "identity") ?: return false
        return try {
            priv = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(pkcs8)) as ECPrivateKey
            true
        } catch (e: Exception) {
            false
        }
    }

    fun lock() {
        priv = null
        peerPub.clear()
        shared.clear()
        KeyVault.clear(prefs, "identity")
    }

    /** Unwraps the key blob the server holds with the account password, then keeps it in the keystore. */
    fun unlockWithPassword(password: String, user: JSONObject) {
        val keys = user.optJSONObject("keys")
        if (keys == null) {
            // An account that never made keys (older account): make them here, like the website does at signup.
            val (pub, p) = WaslaCrypto.generateIdentity()
            val wrapped = WaslaCrypto.wrapPrivateKey(password, p)
            priv = p
            KeyVault.put(prefs, "identity", p.encoded)
            pendingKeys = WaslaCrypto.publicJwk(pub) to wrapped
            return
        }
        val wrapped = keys.optJSONObject("wrapped") ?: throw ApiException(400, "bad_keys")
        val p = WaslaCrypto.unwrapPrivateKey(password, wrapped.toString())
        priv = p
        KeyVault.put(prefs, "identity", p.encoded)
    }

    var pendingKeys: Pair<String, String>? = null

    /** The server did not have our public key yet; upload it once. */
    suspend fun uploadPendingKeys() {
        val k = pendingKeys ?: return
        api.putKeys(k.first, k.second)
        pendingKeys = null
    }

    suspend fun sharedKey(peer: String): SecretKey {
        shared[peer]?.let { return it }
        val p = priv ?: throw IllegalStateException("locked")
        val pub = peerPub[peer] ?: run {
            val jwk = api.peerKey(peer) ?: throw ApiException(404, "nokey")
            WaslaCrypto.publicFromJwk(jwk.toString()).also { peerPub[peer] = it }
        }
        return WaslaCrypto.sharedKey(p, pub).also { shared[peer] = it }
    }

    suspend fun sealText(peer: String, text: String): String =
        WaslaCrypto.sealText(sharedKey(peer), "{\"t\":" + JSONObject.quote(text) + "}")

    /** Null when this device cannot open the message (no key, or someone else's message). */
    suspend fun openText(peer: String, box: String): String? = try {
        WaslaCrypto.field(WaslaCrypto.openText(sharedKey(peer), box), "t") ?: ""
    } catch (e: Exception) {
        null
    }

    // ---------- media ----------
    // Photos and voice notes are downloaded as opaque bytes and opened on the device with the key that came
    // inside the message. The decrypted file is cached under filesDir/media so it is fetched once.

    fun mediaFile(name: String): java.io.File {
        val dir = java.io.File(prefsFileDir(), "media")
        if (!dir.exists()) dir.mkdirs()
        return java.io.File(dir, name)
    }

    private fun prefsFileDir(): java.io.File = java.io.File(prefs.getString("files_dir", null) ?: ".")

    fun setFilesDir(dir: String) { prefs.edit().putString("files_dir", dir).apply() }

    // The admin panel's secret path segment, kept on the device after the owner types it once.
    fun adminToken(): String? = prefs.getString("admin_token", null)?.takeIf { it.isNotBlank() }

    fun setAdminToken(token: String?) {
        prefs.edit().apply { if (token.isNullOrBlank()) remove("admin_token") else putString("admin_token", token.trim()) }.apply()
    }

    /** Decrypted bytes for one message's blob, downloading and caching on first use. Null when it cannot open. */
    suspend fun mediaBytes(file: String, keyB64: String): ByteArray? {
        val out = mediaFile(file)
        if (out.exists() && out.length() > 0) return runCatching { out.readBytes() }.getOrNull()
        val raw = WaslaCrypto.unb64(keyB64)
        val sealedBytes = runCatching { api.blob(file) }.getOrNull() ?: return null
        val plain = runCatching { WaslaCrypto.openBytes(raw, sealedBytes) }.getOrNull() ?: return null
        runCatching { out.writeBytes(plain) }
        return plain
    }

    // ---------- group keys ----------
    // One AES key per epoch per group. The server holds only wrapped copies, so a key is opened with the
    // sender's ECDH box the first time the group is opened on this device.

    private val groupRaw = HashMap<Long, HashMap<Int, ByteArray>>()
    private val groupAes = HashMap<Long, HashMap<Int, SecretKey>>()

    fun groupKey(groupId: Long, epoch: Int): SecretKey? = groupAes[groupId]?.get(epoch)

    fun putGroupRaw(groupId: Long, epoch: Int, raw: ByteArray) {
        groupRaw.getOrPut(groupId) { HashMap() }[epoch] = raw
        groupAes.getOrPut(groupId) { HashMap() }[epoch] = WaslaCrypto.aesKey(raw)
    }

    fun groupEpochs(groupId: Long): List<Pair<Int, ByteArray>> =
        groupRaw[groupId]?.map { (e, raw) -> e to raw } ?: emptyList()

    /** Opens every wrapped key this device can, and keeps the rest unopened (another member holds them). */
    suspend fun storeGroupKeys(groupId: Long, keys: org.json.JSONArray?) {
        if (keys == null) return
        for (i in 0 until keys.length()) {
            val k = keys.optJSONObject(i) ?: continue
            val epoch = k.optInt("epoch")
            if (groupAes[groupId]?.containsKey(epoch) == true) continue
            val wrapped = k.optString("wrapped")
            if (wrapped.isEmpty()) continue
            try {
                val sealer = WaslaCrypto.sealerOf(wrapped) ?: continue
                val raw = WaslaCrypto.unwrapGroupKey(wrapped, sharedKey(sealer))
                putGroupRaw(groupId, epoch, raw)
            } catch (e: Exception) {
                // This epoch was wrapped for someone else's key, or the peer key is gone.
            }
        }
    }

    suspend fun wrapGroupKeyFor(username: String, raw: ByteArray): String =
        WaslaCrypto.wrapGroupKeyForMember(this.username, raw, sharedKey(username))

    fun groupSeal(groupId: Long, epoch: Int, text: String): String? {
        val k = groupAes[groupId]?.get(epoch) ?: return null
        return WaslaCrypto.sealText(k, "{\"t\":" + JSONObject.quote(text) + "}")
    }

    /**
     * Photos and voice notes in a group are sealed with the room's own epoch key, not a per-file key the
     * way direct messages do it, because the web client does the same and both must open each other's.
     */
    fun groupSealBytes(groupId: Long, epoch: Int, bytes: ByteArray): ByteArray? {
        val raw = groupRaw[groupId]?.get(epoch) ?: return null
        return WaslaCrypto.sealBytes(raw, bytes)
    }

    fun putMedia(name: String, plain: ByteArray) {
        runCatching { mediaFile(name).writeBytes(plain) }
    }

    /** Decrypted bytes of a group attachment, downloaded and cached once. Null when this device has no key. */
    suspend fun groupMediaBytes(groupId: Long, epoch: Int, file: String): ByteArray? {
        val out = mediaFile(file)
        if (out.exists() && out.length() > 0) return runCatching { out.readBytes() }.getOrNull()
        val raw = groupRaw[groupId]?.get(epoch) ?: return null
        val sealedBytes = runCatching { api.blob(file) }.getOrNull() ?: return null
        val plain = runCatching { WaslaCrypto.openBytes(raw, sealedBytes) }.getOrNull() ?: return null
        runCatching { out.writeBytes(plain) }
        return plain
    }

    fun groupOpen(groupId: Long, epoch: Int, box: String): String? {
        val k = groupAes[groupId]?.get(epoch) ?: return null
        return try { WaslaCrypto.field(WaslaCrypto.openText(k, box), "t") } catch (e: Exception) { null }
    }

    // ---------- session ----------

    fun setSession(user: JSONObject) {
        me = user
        username = user.optString("username")
        displayName = user.optString("name").ifEmpty { username }
    }

    fun signOut() {
        socket.stop()
        groupRaw.clear()
        groupAes.clear()
        lock()
        http.forgetSession()
        me = null
        username = ""
        displayName = ""
    }
}
