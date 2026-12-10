package com.mora.wasla.crypto

import java.io.ByteArrayOutputStream
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.security.spec.PKCS8EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec
import java.util.Base64

/**
 * Wasla end-to-end crypto, the same bytes the web client makes with WebCrypto.
 *
 * Interop rules this file must never break:
 *  - Identity key: ECDH P-256. Public key travels as a JWK {kty,crv,x,y} (base64url, no padding).
 *  - Private key travels as PKCS#8, wrapped with AES-GCM-256 under PBKDF2-HMAC-SHA256(password, 16B salt, 600000 iters),
 *    stored as {"v":1,"it":600000,"salt":"..","iv":"..","ct":".."} with standard base64.
 *  - The AES key for a chat is the RAW ECDH shared secret (first 32 bytes of X). WebCrypto's ECDH deriveKey does no
 *    KDF, and KeyAgreement("ECDH").generateSecret() gives exactly those 32 bytes for P-256.
 *  - Sealed box = base64(iv[12] || ciphertext || tag), AES/GCM/NoPadding, 128-bit tag.
 *  - Blobs (voice, photos, wallpapers) use the same iv||ct framing with a random 32B key that travels inside the
 *    sealed JSON as {k: base64(rawKey)}.
 *  - A group key is wrapped per member as base64(JSON({"by": sealerUsername, "c": sealedBoxForThatMember})).
 *
 * No Android APIs here on purpose: the conformance harness runs it on a plain JVM.
 */
object WaslaCrypto {
    const val PBKDF2_ITER = 600_000
    const val PBKDF2_ITER_OLD = 310_000
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    private val rnd = SecureRandom()

    val base64: Base64.Encoder = Base64.getEncoder()
    val base64Url: Base64.Encoder = Base64.getUrlEncoder().withoutPadding()
    private val dec64: Base64.Decoder = Base64.getDecoder()
    private val dec64Url: Base64.Decoder = Base64.getUrlDecoder()

    fun b64(bytes: ByteArray): String = base64.encodeToString(bytes)
    fun unb64(text: String): ByteArray = dec64.decode(text)

    private val curve: ECParameterSpec by lazy {
        val ap = AlgorithmParameters.getInstance("EC")
        ap.init(ECGenParameterSpec("secp256r1"))
        ap.getParameterSpec(ECParameterSpec::class.java)
    }

    // ---------- identity keys ----------

    fun generateIdentity(): Pair<ECPublicKey, ECPrivateKey> {
        val g = KeyPairGenerator.getInstance("EC")
        g.initialize(ECGenParameterSpec("secp256r1"), rnd)
        val p = g.generateKeyPair()
        return p.public as ECPublicKey to p.private as ECPrivateKey
    }

    private fun fixed32(v: BigInteger): ByteArray {
        val raw = v.toByteArray()
        val out = ByteArray(32)
        if (raw.size > 32) System.arraycopy(raw, raw.size - 32, out, 0, 32)
        else System.arraycopy(raw, 0, out, 32 - raw.size, raw.size)
        return out
    }

    /** Public key as the web client sends it: JWK with only kty, crv, x, y. */
    fun publicJwk(pub: ECPublicKey): String {
        val x = b64url(fixed32(pub.w.affineX))
        val y = b64url(fixed32(pub.w.affineY))
        return "{\"kty\":\"EC\",\"crv\":\"P-256\",\"x\":\"$x\",\"y\":\"$y\"}"
    }

    private fun b64url(bytes: ByteArray): String = base64Url.encodeToString(bytes)

    fun publicFromJwk(json: String): ECPublicKey {
        val x = field(json, "x") ?: throw IllegalArgumentException("jwk: no x")
        val y = field(json, "y") ?: throw IllegalArgumentException("jwk: no y")
        val point = ECPoint(BigInteger(1, dec64Url.decode(x)), BigInteger(1, dec64Url.decode(y)))
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(point, curve)) as ECPublicKey
    }

    // ---------- password wrapping ----------

    private fun pbkdf2(password: String, salt: ByteArray, iterations: Int): SecretKey {
        // PBEKeySpec takes chars; the JCE encodes them as UTF-8, which is what WebCrypto does with the string.
        val spec = PBEKeySpec(password.toCharArray(), salt, iterations, 256)
        val f = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        val raw = f.generateSecret(spec).encoded
        return SecretKeySpec(raw, "AES")
    }

    fun wrapPrivateKey(password: String, priv: ECPrivateKey, iterations: Int = PBKDF2_ITER): String {
        val salt = ByteArray(16).also { rnd.nextBytes(it) }
        val iv = ByteArray(IV_BYTES).also { rnd.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, pbkdf2(password, salt, iterations), GCMParameterSpec(TAG_BITS, iv))
        val ct = c.doFinal(priv.encoded) // PKCS#8
        return "{\"v\":1,\"it\":$iterations,\"salt\":\"${b64(salt)}\",\"iv\":\"${b64(iv)}\",\"ct\":\"${b64(ct)}\"}"
    }

    fun unwrapPrivateKey(password: String, wrappedJson: String): ECPrivateKey {
        val iters = field(wrappedJson, "it")?.toIntOrNull() ?: PBKDF2_ITER_OLD
        require(iters in PBKDF2_ITER_OLD..2_000_000) { "bad key blob" }
        val salt = unb64(field(wrappedJson, "salt") ?: throw IllegalArgumentException("no salt"))
        val iv = unb64(field(wrappedJson, "iv") ?: throw IllegalArgumentException("no iv"))
        val ct = unb64(field(wrappedJson, "ct") ?: throw IllegalArgumentException("no ct"))
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, pbkdf2(password, salt, iters), GCMParameterSpec(TAG_BITS, iv))
        val pkcs8 = c.doFinal(ct) // wrong password fails here
        return KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(pkcs8)) as ECPrivateKey
    }

    // ---------- shared chat key ----------

    /** Raw ECDH secret, exactly the bytes WebCrypto turns into the AES-GCM key. */
    fun sharedSecretBytes(priv: ECPrivateKey, peer: ECPublicKey): ByteArray {
        val ka = KeyAgreement.getInstance("ECDH")
        ka.init(priv)
        ka.doPhase(peer, true)
        return ka.generateSecret()
    }

    fun sharedKey(priv: ECPrivateKey, peer: ECPublicKey): SecretKey =
        SecretKeySpec(sharedSecretBytes(priv, peer), "AES")

    // ---------- sealed boxes ----------

    fun seal(key: SecretKey, plain: ByteArray): ByteArray {
        val iv = ByteArray(IV_BYTES).also { rnd.nextBytes(it) }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        val ct = c.doFinal(plain)
        val out = ByteArray(iv.size + ct.size)
        System.arraycopy(iv, 0, out, 0, iv.size)
        System.arraycopy(ct, 0, out, iv.size, ct.size)
        return out
    }

    fun open(key: SecretKey, data: ByteArray): ByteArray {
        require(data.size > IV_BYTES) { "short box" }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, data.copyOfRange(0, IV_BYTES)))
        return c.doFinal(data.copyOfRange(IV_BYTES, data.size))
    }

    fun sealText(key: SecretKey, text: String): String = b64(seal(key, text.toByteArray(Charsets.UTF_8)))
    fun openText(key: SecretKey, box: String): String = String(open(key, unb64(box)), Charsets.UTF_8)

    // ---------- media ----------
    // A photo or a voice note gets its own random AES-256 key; that key rides inside the sealed message,
    // so the server holds an opaque blob and nothing else. Same iv||ciphertext layout as the website.

    fun newFileKey(): ByteArray = ByteArray(32).also { rnd.nextBytes(it) }

    fun sealBytes(rawKey: ByteArray, plain: ByteArray): ByteArray = seal(aesKey(rawKey), plain)

    fun openBytes(rawKey: ByteArray, data: ByteArray): ByteArray = open(aesKey(rawKey), data)

    // ---------- groups ----------

    fun newGroupKey(): ByteArray = ByteArray(32).also { rnd.nextBytes(it) }

    fun aesKey(raw: ByteArray): SecretKey = SecretKeySpec(raw, "AES")

    /** base64(JSON({by, c})) where c is the sealer's sealed box for that member holding {k: base64(key)}. */
    fun wrapGroupKeyForMember(byUsername: String, rawGroupKey: ByteArray, memberSharedKey: SecretKey): String {
        val inner = sealText(memberSharedKey, "{\"k\":\"${b64(rawGroupKey)}\"}")
        return b64("{\"by\":\"$byUsername\",\"c\":\"$inner\"}".toByteArray(Charsets.UTF_8))
    }

    /** Opens a wrap made by [sealerUsername] using the DM key you share with that person. */
    fun unwrapGroupKey(wrapped: String, sealerSharedKey: SecretKey): ByteArray {
        val json = String(unb64(wrapped), Charsets.UTF_8)
        val c = field(json, "c") ?: throw IllegalArgumentException("wrap: no c")
        val inner = openText(sealerSharedKey, c)
        val k = field(inner, "k") ?: throw IllegalArgumentException("wrap: no k")
        return unb64(k)
    }

    fun sealerOf(wrapped: String): String? = field(String(unb64(wrapped), Charsets.UTF_8), "by")

    // ---------- tiny flat JSON field reader ----------
    // The payloads we read are flat objects of strings and integers; this keeps the module dependency-free
    // (org.json exists on Android but not on the plain JVM the conformance harness runs on).
    fun field(json: String, name: String): String? {
        val re = Regex("\"" + Regex.escape(name) + "\"\\s*:\\s*(?:\"([^\"]*)\"|(-?[0-9]+))")
        val m = re.find(json) ?: return null
        return if (m.groupValues[1].isNotEmpty() || m.groupValues[2].isEmpty()) m.groupValues[1] else m.groupValues[2]
    }

    fun sha256Hex(data: ByteArray): String {
        val d = java.security.MessageDigest.getInstance("SHA-256").digest(data)
        val sb = StringBuilder(d.size * 2)
        for (b in d) sb.append(String.format("%02x", b))
        return sb.toString()
    }

    fun hex(data: ByteArray): String {
        val sb = StringBuilder(data.size * 2)
        for (b in data) sb.append(String.format("%02x", b))
        return sb.toString()
    }
}
