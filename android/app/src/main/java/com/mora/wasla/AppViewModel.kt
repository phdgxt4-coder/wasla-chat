package com.mora.wasla

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.mora.wasla.push.PushRegistrar
import androidx.lifecycle.viewModelScope
import com.mora.wasla.data.AdminParse
import com.mora.wasla.data.Contact
import com.mora.wasla.data.GroupMsg
import com.mora.wasla.data.GroupRow
import com.mora.wasla.data.Msg
import com.mora.wasla.data.WaslaRepo
import com.mora.wasla.net.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import org.json.JSONObject

enum class Screen { Boot, Login, Gate, List, Chat, GroupChat, Admin }

enum class CallPhase { None, Outgoing, Incoming, Active }

data class Ui(
    val screen: Screen = Screen.Boot,
    val busy: Boolean = false,
    val error: String? = null,
    val me: String = "",
    val contacts: List<Contact> = emptyList(),
    val chat: String? = null,
    val chatName: String = "",
    val messages: List<Msg> = emptyList(),
    val loadingChat: Boolean = false,
    val gate: JSONObject? = null,
    val connected: Boolean = false,
    val sheet: Msg? = null,        // the message whose action sheet is open
    val forwarding: Msg? = null,   // picking a chat to forward this message to
    val editing: Msg? = null,
    val replyTo: Msg? = null,
    val pinned: String? = null,
    val timer: Int = 0,
    val groups: List<GroupRow> = emptyList(),
    val groupId: Long? = null,
    val groupName: String = "",
    val groupEpoch: Int = 0,
    val groupMessages: List<GroupMsg> = emptyList(),
    val loadingGroup: Boolean = false,
    val callPhase: CallPhase = CallPhase.None,
    val callId: String = "",
    val callPeer: String = "",
    val callKind: String = "audio",
    val callStatus: String = "",
    val callMuted: Boolean = false,
    // The admin panel: its secret path is typed once, then kept on the device.
    val hasAdmin: Boolean = false,
    val adminTab: Int = 0,
    val adminBusy: Boolean = false,
    val adminError: String? = null,
    val adminNotice: String = "",
    val adminQuery: String = "",
    val adminStats: com.mora.wasla.data.AdminStats? = null,
    val adminUsers: List<com.mora.wasla.data.AdminUser> = emptyList(),
    val adminGroups: List<com.mora.wasla.data.AdminGroup> = emptyList(),
    val adminPosts: List<com.mora.wasla.data.AdminPost> = emptyList(),
    val adminStories: List<com.mora.wasla.data.AdminStory> = emptyList(),
    val adminReels: List<com.mora.wasla.data.AdminReelSource> = emptyList(),
    val adminReports: List<com.mora.wasla.data.AdminReport> = emptyList(),
    // Self-update: the app reads the published build and offers the newer APK.
    val updateReady: Boolean = false,
    val updateBusy: Boolean = false,
    val updateName: String = "",
    val updateNotes: String = "",
    val updateFile: String? = null,
)

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = WaslaRepo(app)
    private val _ui = MutableStateFlow(Ui())
    val ui: StateFlow<Ui> = _ui

    private val errors = mapOf(
        "invalid_credentials" to "الاسم أو الباسورد مش صح",
        "username_taken" to "الاسم ده متاخد، جرب اسم تاني",
        "bad_username" to "اسم المستخدم حروف إنجليزي صغيرة أو أرقام أو _ (من 3 لـ 20)",
        "bad_password" to "الباسورد لازم 8 حروف على الأقل، فيه حروف وأرقام",
        "bad_name" to "اكتب اسمك",
        "too_many" to "محاولات كتير، استنى شوية وجرب تاني",
        "not_signed_in" to "انتهت الجلسة. سجّل الدخول تاني",
        "nokey" to "الشخص ده لسه ماعملش مفاتيح تشفير",
        "not_contact" to "الشخص ده مش في جهات اتصالك",
        "blocked" to "مش مسموح",
        "greeting_required" to "",
    )

    private fun text(e: Throwable): String = when (e) {
        is ApiException -> errors[e.code] ?: if (e.code == "http_0") "مفيش اتصال بالإنترنت" else "حصلت مشكلة، جرب تاني"
        else -> "مفيش اتصال بالإنترنت"
    }

    init {
        repo.setFilesDir(getApplication<Application>().filesDir.absolutePath)
        _ui.update { it.copy(hasAdmin = repo.adminToken() != null) }
        viewModelScope.launch { boot() }
        viewModelScope.launch {
            repo.socket.events.collect { onEvent(it) }
        }
        viewModelScope.launch {
            repo.socket.connected.collect { c ->
                _ui.update { it.copy(connected = c) }
                if (c) applyPendingCall()
            }
        }
    }

    // ---------- start-up ----------

    private suspend fun boot() {
        if (!repo.http.hasSession()) {
            _ui.update { it.copy(screen = Screen.Login) }
            return
        }
        try {
            val me = repo.api.me()
            repo.setSession(me)
            if (!repo.unlockFromVault()) {
                // Session without the key on this device: ask for the password again.
                repo.http.forgetSession()
                _ui.update { it.copy(screen = Screen.Login, error = "ادخل الباسورد تاني عشان نفتح مفاتيحك") }
                return
            }
            afterAuth()
        } catch (e: ApiException) {
            if (e.code == "greeting_required") {
                showGate()
            } else {
                repo.http.forgetSession()
                _ui.update { it.copy(screen = Screen.Login) }
            }
        } catch (e: Exception) {
            _ui.update { it.copy(screen = Screen.Login, error = text(e)) }
        }
    }

    // A link can open the app before the session is ready, so it waits here until the list is up.
    private var pendingLink: String? = null

    /** A wasla link carried a username (?u=): open that chat, or remember it until we are signed in. */
    fun openFromLink(username: String) {
        val u = username.trim().trimStart('@')
        if (u.isEmpty()) return
        if (_ui.value.screen == Screen.List) openChat(u) else pendingLink = u
    }

    private suspend fun afterAuth() {
        repo.uploadPendingKeys()
        val gate = try { repo.api.greeting() } catch (e: Exception) { null }
        if (gate != null) {
            _ui.update { it.copy(screen = Screen.Gate, gate = gate, busy = false, error = null) }
            return
        }
        repo.socket.connect()
        runCatching { PushRegistrar.register(getApplication(), repo.api) }   // push is best effort
        loadContacts()
        loadGroupsNow()
        _ui.update { it.copy(screen = Screen.List, busy = false, error = null, me = repo.displayName) }
        pendingLink?.let { pendingLink = null; openChat(it) }
        applyPendingCall()
    }

    private suspend fun showGate() {
        val gate = try { repo.api.greeting() } catch (e: Exception) { null }
        _ui.update { it.copy(screen = if (gate != null) Screen.Gate else Screen.Login, gate = gate) }
        if (gate == null) afterAuth()
    }

    // ---------- auth ----------

    fun login(username: String, password: String) {
        if (username.isBlank() || password.isBlank()) {
            _ui.update { it.copy(error = "اكتب الاسم والباسورد") }
            return
        }
        _ui.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            try {
                val user = repo.api.login(username, password)
                repo.setSession(user)
                repo.unlockWithPassword(password, user)
                afterAuth()
            } catch (e: Exception) {
                repo.http.forgetSession()
                _ui.update { it.copy(busy = false, error = text(e)) }
            }
        }
    }

    fun createAccount(username: String, name: String, password: String) {
        if (username.isBlank() || password.isBlank() || name.isBlank()) {
            _ui.update { it.copy(error = "اكتب الاسم واسم المستخدم والباسورد") }
            return
        }
        _ui.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            try {
                val (pub, priv) = com.mora.wasla.crypto.WaslaCrypto.generateIdentity()
                val wrapped = com.mora.wasla.crypto.WaslaCrypto.wrapPrivateKey(password, priv)
                val user = repo.api.signup(username, name, password, com.mora.wasla.crypto.WaslaCrypto.publicJwk(pub), wrapped)
                repo.setSession(user)
                repo.unlockWithPassword(password, user)
                afterAuth()
            } catch (e: Exception) {
                repo.http.forgetSession()
                _ui.update { it.copy(busy = false, error = text(e)) }
            }
        }
    }

    fun signOut() {
        runCatching { call.stop() }
        viewModelScope.launch {
            try { repo.api.logout() } catch (e: Exception) { /* the cookie is dropped locally anyway */ }
            repo.signOut()
            _ui.update { Ui(screen = Screen.Login) }
        }
    }

    // ---------- greeting ----------

    fun gateStart(id: Long) {
        viewModelScope.launch { try { repo.api.greetingStart(id) } catch (e: Exception) { } }
    }

    fun gatePause(id: Long) {
        viewModelScope.launch { try { repo.api.greetingPause(id) } catch (e: Exception) { } }
    }

    fun gateComplete(id: Long, posMs: Long, durMs: Long) {
        _ui.update { it.copy(busy = true) }
        viewModelScope.launch {
            try {
                repo.api.greetingComplete(id, posMs, durMs)
                afterAuth()
            } catch (e: Exception) {
                _ui.update { it.copy(busy = false, error = text(e)) }
            }
        }
    }

    // ---------- chats ----------

    private suspend fun loadContacts() {
        val arr = try { repo.api.contacts() } catch (e: Exception) { return }
        val out = ArrayList<Contact>(arr.length())
        for (i in 0 until arr.length()) {
            val c = arr.optJSONObject(i) ?: continue
            val u = c.optString("username")
            val last = c.optJSONObject("last")
            var preview: String? = null
            if (last != null) {
                val kind = last.optString("kind", "text")
                preview = when {
                    kind == "voice" -> "رسالة صوتية"
                    kind == "photo" -> "صورة"
                    kind == "photos" -> "صور"
                    kind == "wallpaper" -> "خلفية شات"
                    last.optBoolean("enc") -> repo.openText(u, last.optString("text")) ?: "رسالة مشفرة"
                    else -> last.optString("text")
                }
            }
            out.add(Contact(u, c.optString("name").ifEmpty { u }, c.optInt("unread"), preview, last?.optLong("ts") ?: 0L, last?.optBoolean("mine") ?: false))
        }
        out.sortWith(compareByDescending<Contact> { it.lastTs }.thenBy { it.name })
        _ui.update { it.copy(contacts = out) }
    }

    fun refresh() {
        viewModelScope.launch { loadContacts() }
    }

    fun openChat(username: String) {
        _ui.update {
            it.copy(
                screen = Screen.Chat, chat = username, chatName = nameOf(username), messages = emptyList(),
                loadingChat = true, error = null, replyTo = null, editing = null, sheet = null, forwarding = null,
                pinned = null, timer = 0,
            )
        }
        viewModelScope.launch {
            val page = try { repo.api.chatPage(username) } catch (e: Exception) {
                _ui.update { it.copy(loadingChat = false, error = text(e)) }
                return@launch
            }
            val arr = page.optJSONArray("messages") ?: org.json.JSONArray()
            val list = ArrayList<Msg>(arr.length())
            for (i in 0 until arr.length()) {
                val m = arr.optJSONObject(i) ?: continue
                list.add(toMsg(m, username))
            }
            list.sortBy { it.ts }
            val quoted = com.mora.wasla.data.Wire.withQuotes(list)
            val pin = page.optJSONObject("pinned")
            val pinText = pin?.let { p -> if (p.optBoolean("enc")) repo.openText(username, p.optString("text")) else p.optString("text") }
            _ui.update { it.copy(messages = quoted, loadingChat = false, timer = page.optInt("timer"), pinned = pinText) }
            try { repo.api.markRead(username) } catch (e: Exception) { }
            loadContacts()
        }
    }

    private fun nameOf(username: String): String =
        _ui.value.contacts.firstOrNull { it.username == username }?.name ?: username

    private fun parseReactions(arr: org.json.JSONArray?) = com.mora.wasla.data.Wire.parseReactions(arr)

    private suspend fun toMsg(m: JSONObject, peer: String): Msg {
        val mine = m.optString("from") == repo.username
        val kind = m.optString("kind", "text")
        val deleted = m.optBoolean("deleted")
        val text = when {
            deleted -> "اتمسحت"
            kind == "voice" -> "رسالة صوتية"
            kind == "photo" -> "صورة"
            kind == "photos" -> "صور"
            m.optBoolean("enc") -> repo.openText(peer, m.optString("text")) ?: "الرسالة دي مش مفتوحة على الجهاز ده"
            else -> m.optString("text")
        }
        val replyTo = if (m.isNull("replyTo")) null else m.optLong("replyTo").takeIf { it > 0 }
        var file: String? = null
        var mediaKey: String? = null
        var mediaMime: String? = null
        var dur = 0.0
        var localPath: String? = null
        if (!deleted && (kind == "photo" || kind == "voice")) {
            val payload = if (m.optBoolean("enc")) repo.openText(peer, m.optString("text")) else m.optString("text")
            val o = payload?.let { runCatching { JSONObject(it) }.getOrNull() }
            val p = o?.optJSONObject("p")
            val a = o?.optJSONObject("a")
            if (p != null) { mediaKey = p.optString("k").ifEmpty { null }; mediaMime = p.optString("m").ifEmpty { null } }
            if (a != null) {
                mediaKey = a.optString("k").ifEmpty { null }
                mediaMime = a.optString("m").ifEmpty { null }
                dur = a.optDouble("d", 0.0)
            }
            val v = m.optString("voice")
            file = if (v.isNotEmpty()) v.substringAfterLast('/') else null
            if (file != null && mediaKey != null) {
                val bytes = repo.mediaBytes(file!!, mediaKey!!)
                if (bytes != null) localPath = repo.mediaFile(file!!).absolutePath
            }
        }
        return Msg(
            id = m.optLong("id"),
            cid = m.optString("cid").ifEmpty { null },
            mine = mine,
            text = text,
            ts = m.optLong("ts"),
            kind = kind,
            replyTo = replyTo,
            fwdFrom = m.optString("fwdFrom").ifEmpty { null },
            edited = m.optBoolean("edited"),
            deleted = deleted,
            reactions = if (deleted) emptyList() else parseReactions(m.optJSONArray("reactions")),
            file = file,
            mediaKey = mediaKey,
            mediaMime = mediaMime,
            durSec = dur,
            localPath = localPath,
        )
    }

    // ---------- media ----------

    /** Encrypts and uploads a photo, then sends the message that carries its key. */
    fun sendPhoto(bytes: ByteArray, mime: String) {
        val peer = _ui.value.chat ?: return
        val cid = "p" + System.currentTimeMillis()
        _ui.update { it.copy(messages = it.messages + Msg(0, cid, true, "صورة", System.currentTimeMillis(), "photo", pending = true)) }
        viewModelScope.launch {
            try {
                val raw = com.mora.wasla.crypto.WaslaCrypto.newFileKey()
                val name = repo.api.uploadPhoto(com.mora.wasla.crypto.WaslaCrypto.sealBytes(raw, bytes))
                val payload = JSONObject().put("t", "").put("p", JSONObject()
                    .put("k", com.mora.wasla.crypto.WaslaCrypto.b64(raw)).put("m", mime))
                val sealed = com.mora.wasla.crypto.WaslaCrypto.sealText(repo.sharedKey(peer), payload.toString())
                val ok = repo.socket.send(com.mora.wasla.data.Wire.send(peer, sealed, cid, kind = "photo", file = name))
                if (!ok) markFailed(cid)
            } catch (e: Exception) {
                markFailed(cid)
            }
        }
    }

    /** Same for a voice note; `durSec` is what the player shows before it loads. */
    fun sendVoice(bytes: ByteArray, mime: String, durSec: Double) {
        val peer = _ui.value.chat ?: return
        val cid = "v" + System.currentTimeMillis()
        _ui.update { it.copy(messages = it.messages + Msg(0, cid, true, "رسالة صوتية", System.currentTimeMillis(), "voice", pending = true)) }
        viewModelScope.launch {
            try {
                val raw = com.mora.wasla.crypto.WaslaCrypto.newFileKey()
                val name = repo.api.uploadVoice(com.mora.wasla.crypto.WaslaCrypto.sealBytes(raw, bytes))
                val payload = JSONObject().put("t", "").put("a", JSONObject()
                    .put("k", com.mora.wasla.crypto.WaslaCrypto.b64(raw))
                    .put("m", mime)
                    .put("d", durSec))
                val sealed = com.mora.wasla.crypto.WaslaCrypto.sealText(repo.sharedKey(peer), payload.toString())
                val ok = repo.socket.send(com.mora.wasla.data.Wire.send(peer, sealed, cid, kind = "voice", file = name))
                if (!ok) markFailed(cid)
            } catch (e: Exception) {
                markFailed(cid)
            }
        }
    }

    fun backToList() {
        _ui.update { it.copy(screen = Screen.List, chat = null, messages = emptyList()) }
        refresh()
    }

    fun send(text: String) {
        val peer = _ui.value.chat ?: return
        val body = text.trim()
        if (body.isEmpty()) return
        val editing = _ui.value.editing
        if (editing != null && editing.id != 0L) { saveEdit(editing, body); return }
        val reply = _ui.value.replyTo
        val cid = "a" + System.currentTimeMillis()
        val now = System.currentTimeMillis()
        _ui.update {
            it.copy(
                messages = it.messages + Msg(
                    0, cid, true, body, now, "text", pending = true,
                    replyTo = reply?.id, replyText = reply?.text?.take(90),
                ),
                replyTo = null,
            )
        }
        viewModelScope.launch {
            try {
                val sealed = repo.sealText(peer, body)
                val sent = repo.socket.send(
                    com.mora.wasla.data.Wire.send(peer, sealed, cid, replyTo = reply?.id)
                )
                if (!sent) markFailed(cid)
            } catch (e: Exception) {
                markFailed(cid)
            }
        }
    }

    // ---------- calls ----------

    private val call by lazy {
        com.mora.wasla.call.CallManager(getApplication()) { ev -> repo.socket.send(ev) }.also { m ->
            m.onConnectionState = { st ->
                val label = when (st) {
                    "CONNECTED" -> "متصل"
                    "FAILED" -> "الشبكتين مش عارفين يوصلوا لبعض"
                    "DISCONNECTED" -> "الاتصال ضاع…"
                    "CLOSED" -> "المكالمة اتقفلت"
                    else -> "بنوصل…"
                }
                _ui.update { it.copy(callStatus = label) }
            }
        }
    }

    fun startCall(peer: String, kind: String = "audio") {
        _ui.update {
            it.copy(
                callPhase = CallPhase.Outgoing, callPeer = peer, callKind = kind,
                callStatus = "بيرن…", callMuted = false, callId = "",
            )
        }
        repo.socket.send(com.mora.wasla.data.Wire.callInvite(peer, kind))
    }

    fun acceptCall() {
        val id = _ui.value.callId
        if (id.isEmpty()) return
        repo.socket.send(com.mora.wasla.data.Wire.callAccept(id))
        _ui.update { it.copy(callPhase = CallPhase.Active, callStatus = "بنوصل…") }
    }

    fun declineCall() {
        val id = _ui.value.callId
        if (id.isNotEmpty()) repo.socket.send(com.mora.wasla.data.Wire.callDecline(id))
        call.stop()
        _ui.update { it.copy(callPhase = CallPhase.None, callId = "", callStatus = "") }
    }

    fun hangup() {
        val id = _ui.value.callId
        if (id.isNotEmpty()) repo.socket.send(com.mora.wasla.data.Wire.callHangup(id))
        call.stop()
        _ui.update { it.copy(callPhase = CallPhase.None, callId = "", callStatus = "", callMuted = false) }
    }

    fun toggleMute() {
        val m = !_ui.value.callMuted
        call.setMuted(m)
        _ui.update { it.copy(callMuted = m) }
    }

    private fun endCallUi(reason: String) {
        call.stop()
        _ui.update { it.copy(callPhase = CallPhase.None, callId = "", callStatus = "", callMuted = false, error = reason) }
    }

    // ---------- a call that arrived by push ----------

    private data class PushCall(val id: String, val peer: String, val kind: String, val action: String)

    /** Set when a call notification opened the app; applied as soon as the session is ready. */
    private var pendingCall: PushCall? = null

    /**
     * The app was opened from a call notification: show the ringing screen, or answer or decline it
     * when that is the button he pressed. The server accepts an answer by callId, so this works even
     * though the call invite itself was never seen by a socket.
     */
    fun callFromPush(callId: String, peer: String, kind: String, action: String) {
        if (callId.isBlank()) return
        pendingCall = PushCall(callId, peer, if (kind == "video") "video" else "audio", action)
        applyPendingCall()
    }

    private fun applyPendingCall() {
        val pc = pendingCall ?: return
        val s = _ui.value
        if (s.screen == Screen.Boot || s.screen == Screen.Login || s.screen == Screen.Gate) return
        when (pc.action) {
            "decline" -> {
                pendingCall = null
                repo.socket.send(com.mora.wasla.data.Wire.callDecline(pc.id))
                _ui.update { it.copy(callPhase = CallPhase.None, callId = "", callStatus = "") }
            }
            "accept" -> {
                _ui.update {
                    it.copy(
                        callPhase = CallPhase.Incoming, callId = pc.id, callPeer = pc.peer,
                        callKind = pc.kind, callStatus = "بندخل المكالمة...",
                    )
                }
                if (repo.socket.connected.value) {
                    pendingCall = null
                    acceptCall()
                }
            }
            else -> {
                pendingCall = null
                _ui.update {
                    it.copy(
                        callPhase = CallPhase.Incoming, callId = pc.id, callPeer = pc.peer,
                        callKind = pc.kind, callStatus = "مكالمة واردة",
                    )
                }
            }
        }
    }

    // ---------- self-update ----------

    private var updateInfo: com.mora.wasla.net.Updates.Info? = null

    /** Reads the published manifest; offers the new build only when it is actually newer. */
    fun checkUpdate() {
        if (_ui.value.updateReady || _ui.value.updateBusy || _ui.value.updateFile != null) return
        viewModelScope.launch {
            val info = withContext(Dispatchers.IO) {
                com.mora.wasla.net.Updates.fetch(com.mora.wasla.net.Updates.MANIFEST_URL)
            } ?: return@launch
            val mine = com.mora.wasla.net.Updates.installedVersionCode(getApplication())
            if (info.versionCode > mine) {
                updateInfo = info
                _ui.update { it.copy(updateReady = true, updateName = info.versionName, updateNotes = info.changelog) }
            }
        }
    }

    /** Downloads the published APK and checks its checksum. A failure never blocks the app. */
    fun startUpdate() {
        val info = updateInfo ?: return
        if (_ui.value.updateBusy) return
        _ui.update { it.copy(updateBusy = true) }
        viewModelScope.launch {
            val f = withContext(Dispatchers.IO) {
                com.mora.wasla.net.Updates.download(getApplication(), info)
            }
            if (f == null) {
                _ui.update {
                    it.copy(
                        updateBusy = false, updateReady = false,
                        error = "التحديث مشي، كمّل عادي وجرب تاني بعدين",
                    )
                }
            } else {
                _ui.update { it.copy(updateBusy = false, updateFile = f.absolutePath) }
            }
        }
    }

    fun dismissUpdate() = _ui.update { it.copy(updateReady = false) }

    fun updateLaunched() = _ui.update { it.copy(updateReady = false, updateFile = null) }

    fun updateNote(msg: String) = _ui.update { it.copy(updateReady = false, updateFile = null, error = msg) }

    // ---------- groups ----------

    fun loadGroups() {
        viewModelScope.launch { loadGroupsNow() }
    }

    private suspend fun loadGroupsNow() {
        val arr = try { repo.api.groups() } catch (e: Exception) { return }
        val out = ArrayList<GroupRow>(arr.length())
        for (i in 0 until arr.length()) {
            val g = arr.optJSONObject(i) ?: continue
            val id = g.optLong("id")
            val last = g.optJSONObject("last")
            var preview: String? = null
            if (last != null) {
                preview = if (last.optBoolean("deleted")) "اتمسحت"
                else repo.groupOpen(id, last.optInt("epoch"), last.optString("text")) ?: "رسالة مشفرة"
            }
            out.add(
                GroupRow(
                    id, g.optString("name"), g.optInt("members"), g.optInt("unread"), preview,
                    last?.optLong("ts") ?: 0L, g.optBoolean("pending"), g.optInt("epoch"),
                )
            )
        }
        out.sortWith(compareByDescending<GroupRow> { it.lastTs }.thenBy { it.name })
        _ui.update { it.copy(groups = out) }
    }

    fun openGroup(id: Long) {
        _ui.update {
            it.copy(
                screen = Screen.GroupChat, groupId = id,
                groupName = it.groups.firstOrNull { g -> g.id == id }?.name ?: "",
                groupMessages = emptyList(), loadingGroup = true, error = null,
            )
        }
        viewModelScope.launch { loadGroupChat(id) }
    }

    fun backFromGroup() {
        _ui.update { it.copy(screen = Screen.List, groupId = null, groupMessages = emptyList()) }
        loadGroups()
    }

    private suspend fun loadGroupChat(id: Long) {
        val d = try { repo.api.group(id) } catch (e: Exception) {
            _ui.update { it.copy(loadingGroup = false, error = text(e)) }
            return
        }
        repo.storeGroupKeys(id, d.optJSONArray("keys"))
        ensureGroupKeys(d)
        val arr = try { repo.api.groupMessages(id) } catch (e: Exception) { org.json.JSONArray() }
        val list = ArrayList<GroupMsg>(arr.length())
        for (i in 0 until arr.length()) {
            val m = arr.optJSONObject(i) ?: continue
            list.add(toGroupMsg(m, id))
        }
        list.sortBy { it.ts }
        _ui.update {
            it.copy(
                groupMessages = list, loadingGroup = false,
                groupName = d.optString("name").ifEmpty { it.groupName },
                groupEpoch = d.optInt("epoch"),
            )
        }
        runCatching { repo.api.markGroupRead(id) }
        loadGroupsNow()
    }

    private suspend fun toGroupMsg(m: JSONObject, gid: Long): GroupMsg {
        val deleted = m.optBoolean("deleted")
        val epoch = m.optInt("epoch")
        val kind = m.optString("kind", "text")
        val text = when {
            deleted -> "اتمسحت"
            kind == "photo" -> "صورة"
            kind == "voice" -> "رسالة صوتية"
            kind != "text" -> "مرفق"
            else -> repo.groupOpen(gid, epoch, m.optString("text")) ?: "الرسالة دي مش مفتوحة على الجهاز ده"
        }
        var file: String? = null
        var localPath: String? = null
        if (!deleted && (kind == "photo" || kind == "voice")) {
            val media = m.optString("media")
            if (media.isNotEmpty()) {
                val name = media.substringAfterLast('/')
                file = name
                if (repo.groupMediaBytes(gid, epoch, name) != null) localPath = repo.mediaFile(name).absolutePath
            }
        }
        return GroupMsg(
            id = m.optLong("id"),
            cid = m.optString("cid").ifEmpty { null },
            mine = m.optString("from") == repo.username,
            from = m.optString("fromName").ifEmpty { m.optString("from") },
            text = text,
            ts = m.optLong("ts"),
            epoch = epoch,
            deleted = deleted,
            reactions = if (deleted) emptyList() else parseReactions(m.optJSONArray("reactions")),
            kind = kind,
            file = file,
            localPath = localPath,
        )
    }


    /**
     * Keeps the group readable for everyone while the server stays key-blind: with no key for the current
     * epoch this device makes one and wraps it for every member; when others are missing epochs it holds, it
     * hands them over; when the room needs a new epoch after someone left, it rotates.
     */
    private suspend fun ensureGroupKeys(d: JSONObject) {
        val id = d.optLong("id")
        val epoch = d.optInt("epoch")
        if (id == 0L || d.optBoolean("pending")) return
        val members = d.optJSONArray("members")

        suspend fun wrapAll(raw: ByteArray): JSONObject {
            val keys = JSONObject()
            for (i in 0 until (members?.length() ?: 0)) {
                val m = members!!.optJSONObject(i) ?: continue
                if (m.optBoolean("pending") || m.optJSONObject("publicKey") == null) continue
                val u = m.optString("username")
                if (u.isEmpty()) continue
                runCatching { keys.put(u, repo.wrapGroupKeyFor(u, raw)) }
            }
            return keys
        }

        if (d.optBoolean("needsRotation") && repo.groupKey(id, epoch) != null) {
            val raw = com.mora.wasla.crypto.WaslaCrypto.newGroupKey()
            val keys = wrapAll(raw)
            if (keys.length() == 0) return
            runCatching {
                val r = repo.api.rotateGroup(id, keys)
                repo.putGroupRaw(id, r.optInt("epoch", epoch + 1), raw)
            }
            return
        }

        if (repo.groupKey(id, epoch) == null) {
            val existing = d.optJSONArray("keys")
            if (existing != null && existing.length() > 0) return   // another member's copy is on its way
            val raw = com.mora.wasla.crypto.WaslaCrypto.newGroupKey()
            val keys = wrapAll(raw)
            if (keys.length() == 0) return
            runCatching {
                repo.api.putGroupKeys(id, epoch, keys)
                repo.putGroupRaw(id, epoch, raw)
            }
            return
        }

        val missing = d.optJSONArray("missing") ?: return
        for (i in 0 until missing.length()) {
            val u = missing.optString(i)
            if (u.isEmpty() || u == repo.username) continue
            val keys = JSONObject()
            for ((ep, raw) in repo.groupEpochs(id)) {
                runCatching { keys.put(ep.toString(), repo.wrapGroupKeyFor(u, raw)) }
            }
            if (keys.length() == 0) continue
            runCatching { repo.api.putGroupKeysFor(id, u, keys) }
        }
    }

    fun sendGroup(text: String) {
        val gid = _ui.value.groupId ?: return
        val body = text.trim()
        if (body.isEmpty()) return
        val cid = "g" + System.currentTimeMillis()
        _ui.update {
            it.copy(
                groupMessages = it.groupMessages + GroupMsg(
                    0, cid, true, repo.displayName, body, System.currentTimeMillis(), it.groupEpoch, pending = true,
                ),
            )
        }
        viewModelScope.launch {
            try {
                var ep = _ui.value.groupEpoch
                var sealed = repo.groupSeal(gid, ep, body)
                if (sealed == null) {
                    val d = runCatching { repo.api.group(gid) }.getOrNull()
                    if (d != null) {
                        repo.storeGroupKeys(gid, d.optJSONArray("keys"))
                        ensureGroupKeys(d)
                        ep = d.optInt("epoch")
                        sealed = repo.groupSeal(gid, ep, body)
                        _ui.update { it.copy(groupEpoch = ep) }
                    }
                }
                if (sealed == null) { markGroupFailed(cid); return@launch }
                try {
                    repo.api.sendGroup(gid, sealed, ep, cid)
                } catch (e: ApiException) {
                    if (e.code != "stale_epoch") throw e
                    val d = repo.api.group(gid)
                    repo.storeGroupKeys(gid, d.optJSONArray("keys"))
                    ensureGroupKeys(d)
                    val ep2 = d.optInt("epoch")
                    val s2 = repo.groupSeal(gid, ep2, body) ?: throw e
                    repo.api.sendGroup(gid, s2, ep2, cid)
                    _ui.update { it.copy(groupEpoch = ep2) }
                }
                _ui.update { s ->
                    s.copy(groupMessages = s.groupMessages.map { if (it.cid == cid) it.copy(pending = false) else it })
                }
            } catch (e: Exception) {
                markGroupFailed(cid)
            }
        }
    }

    /** A photo in a group: sealed with the room key, uploaded as opaque bytes, then a message that points at them. */
    fun sendGroupPhoto(bytes: ByteArray, mime: String) = sendGroupMedia(bytes, "photo")

    /** A voice note in a group, same path as a photo. */
    fun sendGroupVoice(bytes: ByteArray, mime: String, durSec: Double) = sendGroupMedia(bytes, "voice")

    private fun sendGroupMedia(bytes: ByteArray, kind: String) {
        val gid = _ui.value.groupId ?: return
        if (bytes.isEmpty()) return
        val cid = (if (kind == "photo") "gp" else "gv") + System.currentTimeMillis()
        val label = if (kind == "photo") "صورة" else "رسالة صوتية"
        _ui.update {
            it.copy(
                groupMessages = it.groupMessages + GroupMsg(
                    0, cid, true, repo.displayName, label, System.currentTimeMillis(), it.groupEpoch,
                    pending = true, kind = kind,
                ),
            )
        }
        viewModelScope.launch {
            try {
                var ep = _ui.value.groupEpoch
                var sealed = repo.groupSealBytes(gid, ep, bytes)
                if (sealed == null) {
                    val d = runCatching { repo.api.group(gid) }.getOrNull()
                    if (d != null) {
                        repo.storeGroupKeys(gid, d.optJSONArray("keys"))
                        ensureGroupKeys(d)
                        ep = d.optInt("epoch")
                        sealed = repo.groupSealBytes(gid, ep, bytes)
                        _ui.update { s -> s.copy(groupEpoch = ep) }
                    }
                }
                if (sealed == null) { markGroupFailed(cid); return@launch }
                val name = repo.api.uploadVoice(sealed)
                val marker = repo.groupSeal(gid, ep, "")
                if (marker == null) { markGroupFailed(cid); return@launch }
                repo.api.sendGroup(gid, marker, ep, cid, kind = kind, file = name)
                repo.putMedia(name, bytes)
                _ui.update { s ->
                    s.copy(groupMessages = s.groupMessages.map {
                        if (it.cid == cid) it.copy(pending = false, file = name, localPath = repo.mediaFile(name).absolutePath) else it
                    })
                }
            } catch (e: Exception) {
                markGroupFailed(cid)
            }
        }
    }

    private fun markGroupFailed(cid: String) {
        _ui.update { s -> s.copy(groupMessages = s.groupMessages.map { if (it.cid == cid) it.copy(pending = false, failed = true) else it }) }
    }

    private fun replaceGroup(id: Long, f: (GroupMsg) -> GroupMsg) {
        _ui.update { s -> s.copy(groupMessages = s.groupMessages.map { if (it.id == id) f(it) else it }) }
    }

    fun reactGroup(m: GroupMsg, emoji: String) {
        val gid = _ui.value.groupId ?: return
        if (m.id == 0L) return
        viewModelScope.launch {
            runCatching {
                val r = repo.api.reactGroup(gid, m.id, emoji)
                val rs = parseReactions(r.optJSONArray("reactions"))
                replaceGroup(m.id) { it.copy(reactions = rs) }
            }
        }
    }

    fun deleteGroupForMe(m: GroupMsg) {
        val gid = _ui.value.groupId ?: return
        if (m.id == 0L) return
        viewModelScope.launch {
            runCatching { repo.api.hideGroupMessage(gid, m.id) }
            _ui.update { s -> s.copy(groupMessages = s.groupMessages.filterNot { it.id == m.id }) }
        }
    }

    fun deleteGroupForAll(m: GroupMsg) {
        val gid = _ui.value.groupId ?: return
        if (m.id == 0L) return
        viewModelScope.launch {
            runCatching { repo.api.deleteGroupMessage(gid, m.id) }
            replaceGroup(m.id) { it.copy(deleted = true, text = "اتمسحت", reactions = emptyList()) }
        }
    }

    // ---------- message actions ----------

    fun openSheet(m: Msg) { _ui.update { it.copy(sheet = m) } }
    fun closeSheet() { _ui.update { it.copy(sheet = null, forwarding = null) } }
    fun startReply(m: Msg) { _ui.update { it.copy(sheet = null, replyTo = m, editing = null) } }
    fun startEdit(m: Msg) { _ui.update { it.copy(sheet = null, editing = m, replyTo = null) } }
    fun startForward(m: Msg) { _ui.update { it.copy(forwarding = m) } }
    fun cancelComposeMode() { _ui.update { it.copy(editing = null, replyTo = null) } }

    private fun replace(id: Long, f: (Msg) -> Msg) {
        _ui.update { s -> s.copy(messages = s.messages.map { if (it.id == id) f(it) else it }) }
    }

    fun react(m: Msg, emoji: String) {
        if (m.id == 0L) return
        viewModelScope.launch {
            try {
                val r = repo.api.react(m.id, emoji)
                val rs = parseReactions(r.optJSONArray("reactions"))
                replace(m.id) { it.copy(reactions = rs) }
            } catch (e: Exception) { }
            closeSheet()
        }
    }

    fun pin(m: Msg) {
        if (m.id == 0L) return
        viewModelScope.launch {
            try {
                val r = repo.api.pinMessage(m.id)
                val id = if (r.isNull("pinned")) null else r.optLong("pinned")
                _ui.update { it.copy(pinned = if (id == null) null else m.text) }
            } catch (e: Exception) { }
            closeSheet()
        }
    }

    fun deleteForAll(m: Msg) {
        if (m.id == 0L) return
        viewModelScope.launch {
            try {
                repo.api.deleteMessage(m.id)
                replace(m.id) { it.copy(deleted = true, text = "اتمسحت", reactions = emptyList()) }
                if (_ui.value.pinned != null && _ui.value.pinned == m.text) _ui.update { it.copy(pinned = null) }
            } catch (e: Exception) { }
            closeSheet()
        }
    }

    fun deleteForMe(m: Msg) {
        if (m.id == 0L) return
        viewModelScope.launch {
            try {
                repo.api.hideMessage(m.id)
                _ui.update { s -> s.copy(messages = s.messages.filterNot { it.id == m.id }) }
            } catch (e: Exception) { }
            closeSheet()
        }
    }

    fun saveEdit(m: Msg, text: String) {
        val peer = _ui.value.chat ?: return
        val body = text.trim()
        if (body.isEmpty()) return
        viewModelScope.launch {
            try {
                val sealed = repo.sealText(peer, body)
                repo.api.editMessage(m.id, sealed)
                replace(m.id) { it.copy(text = body, edited = true) }
            } catch (e: Exception) { }
            _ui.update { it.copy(editing = null) }
        }
    }

    fun setTimer(seconds: Int) {
        val peer = _ui.value.chat ?: return
        viewModelScope.launch {
            try {
                repo.api.setTimer(peer, seconds)
                _ui.update { it.copy(timer = seconds) }
            } catch (e: Exception) { }
        }
    }

    fun forwardTo(m: Msg, to: String) {
        val body = m.text
        if (body.isEmpty()) return
        val cid = "f" + System.currentTimeMillis()
        viewModelScope.launch {
            try {
                val sealed = repo.sealText(to, body)
                val sent = repo.socket.send(
                    com.mora.wasla.data.Wire.send(to, sealed, cid, fwd = m.id)
                )
                if (sent && to == _ui.value.chat) {
                    _ui.update {
                        it.copy(messages = it.messages + Msg(0, cid, true, body, System.currentTimeMillis(), "text", pending = true, fwdFrom = repo.username))
                    }
                }
            } catch (e: Exception) { }
            closeSheet()
        }
    }

    private fun markFailed(cid: String) {
        _ui.update { s -> s.copy(messages = s.messages.map { if (it.cid == cid) it.copy(pending = false, failed = true) else it }) }
    }

    // ---------- socket events ----------

    // ---------- admin panel ----------

    /** Checks the secret path against the server before keeping it; a wrong one is a 404 there. */
    fun adminLogin(token: String) {
        val t = token.trim().trim('/')
        if (t.isEmpty()) return
        _ui.update { it.copy(adminBusy = true, adminError = null) }
        viewModelScope.launch {
            try {
                val s = repo.api.adminStats(t)
                repo.setAdminToken(t)
                _ui.update {
                    it.copy(
                        adminBusy = false, hasAdmin = true, screen = Screen.Admin, adminTab = 0,
                        adminStats = AdminParse.stats(s), adminError = null,
                    )
                }
                adminLoad(1)
            } catch (e: Exception) {
                _ui.update { it.copy(adminBusy = false, adminError = "الرابط مش صح") }
            }
        }
    }

    fun adminForget() {
        repo.setAdminToken(null)
        _ui.update { it.copy(hasAdmin = false, screen = Screen.List, adminStats = null, adminError = null) }
    }

    fun openAdmin() {
        if (!_ui.value.hasAdmin) return
        _ui.update { it.copy(screen = Screen.Admin, adminError = null, adminNotice = "") }
        adminLoad(_ui.value.adminTab)
    }

    fun closeAdmin() = _ui.update { it.copy(screen = Screen.List, adminError = null, adminNotice = "") }

    fun adminTab(i: Int) {
        _ui.update { it.copy(adminTab = i) }
        adminLoad(i)
    }

    fun adminRefresh() = adminLoad(_ui.value.adminTab)

    fun adminSearch(q: String) {
        _ui.update { it.copy(adminQuery = q) }
        adminLoad(1)
    }

    private fun adminLoad(tab: Int) {
        val t = repo.adminToken() ?: return
        _ui.update { it.copy(adminBusy = true, adminError = null) }
        viewModelScope.launch {
            try {
                when (tab) {
                    0 -> {
                        val s = repo.api.adminStats(t)
                        _ui.update { it.copy(adminStats = AdminParse.stats(s)) }
                    }
                    1 -> {
                        val u = repo.api.adminUsers(t, _ui.value.adminQuery)
                        _ui.update { it.copy(adminUsers = AdminParse.users(u)) }
                    }
                    2 -> {
                        val g = repo.api.adminGroups(t)
                        _ui.update { it.copy(adminGroups = AdminParse.groups(g)) }
                    }
                    3 -> {
                        val c = repo.api.adminContent(t)
                        _ui.update {
                            it.copy(
                                adminPosts = AdminParse.posts(c),
                                adminStories = AdminParse.stories(c),
                                adminReels = AdminParse.reels(c),
                            )
                        }
                    }
                    else -> {
                        val r = repo.api.reports()
                        _ui.update { it.copy(adminReports = AdminParse.reports(r)) }
                    }
                }
                _ui.update { it.copy(adminBusy = false) }
            } catch (e: Exception) {
                _ui.update { it.copy(adminBusy = false, adminError = text(e)) }
            }
        }
    }

    fun adminDeleteUser(id: Long) = adminWrite { t -> repo.api.adminDeleteUser(t, id); adminLoad(1) }
    fun adminDeleteGroup(id: Long) = adminWrite { t -> repo.api.adminDeleteGroup(t, id); adminLoad(2) }
    fun adminDeletePost(id: Long) = adminWrite { t -> repo.api.adminDeletePost(t, id); adminLoad(3) }
    fun adminDeleteStory(id: Long) = adminWrite { t -> repo.api.adminDeleteStory(t, id); adminLoad(3) }
    fun adminDeleteReelSource(handle: String) = adminWrite { t -> repo.api.adminDeleteReelSource(t, handle); adminLoad(3) }
    fun adminHandleReport(id: Long) = adminWrite { t -> repo.api.handleReport(id); adminLoad(4) }

    fun adminBackup() = adminWrite("النسخة الاحتياطية اتعملت") { t -> repo.api.adminBackup(t) }

    private fun adminWrite(notice: String = "اتمسح", body: suspend (String) -> Unit) {
        val t = repo.adminToken() ?: return
        _ui.update { it.copy(adminBusy = true, adminError = null, adminNotice = "") }
        viewModelScope.launch {
            try {
                body(t)
                _ui.update { it.copy(adminBusy = false, adminNotice = notice) }
            } catch (e: Exception) {
                _ui.update { it.copy(adminBusy = false, adminError = text(e)) }
            }
        }
    }

    private suspend fun onEvent(d: JSONObject) {
        when (d.optString("type")) {
            "hello" -> {
                loadContacts()
                applyPendingCall()
            }
            "message" -> {
                val m = d.optJSONObject("msg") ?: return
                val from = m.optString("from")
                val cur = _ui.value.chat
                if (cur != null && from == cur) {
                    val msg = toMsg(m, cur).let { mm ->
                        if (mm.replyTo != null) mm.copy(replyText = _ui.value.messages.firstOrNull { it.id == mm.replyTo }?.text?.take(90)) else mm
                    }
                    if (_ui.value.messages.none { it.id == msg.id && msg.id != 0L }) {
                        _ui.update { it.copy(messages = it.messages + msg) }
                    }
                    try { repo.api.markRead(cur) } catch (e: Exception) { }
                }
                loadContacts()
            }
            "ack" -> {
                val cid = d.optString("cid")
                val m = d.optJSONObject("msg")
                if (cid.isNotEmpty() && m != null) {
                    _ui.update { s ->
                        s.copy(messages = s.messages.map {
                            if (it.cid == cid) it.copy(id = m.optLong("id"), pending = false, failed = false) else it
                        })
                    }
                }
            }
            "edit" -> {
                val mm = d.optJSONObject("msg") ?: return
                val peer = _ui.value.chat ?: return
                val id = mm.optLong("id")
                val t = if (mm.optBoolean("enc")) repo.openText(peer, mm.optString("text")) else mm.optString("text")
                replace(id) { it.copy(text = t ?: it.text, edited = true) }
            }
            "deleted" -> {
                val id = d.optJSONObject("msg")?.optLong("id") ?: return
                replace(id) { it.copy(deleted = true, text = "اتمسحت", reactions = emptyList()) }
            }
            "reaction" -> {
                val id = d.optLong("id")
                val rs = parseReactions(d.optJSONArray("reactions"))
                replace(id) { it.copy(reactions = rs) }
            }
            "pin" -> {
                if (d.optString("with") != _ui.value.chat) return
                val id = if (d.isNull("id")) null else d.optLong("id")
                _ui.update { s ->
                    s.copy(pinned = if (id == null) null else s.messages.firstOrNull { it.id == id }?.text ?: s.pinned)
                }
            }
            "timer" -> {
                if (d.optString("with") == _ui.value.chat) _ui.update { it.copy(timer = d.optInt("seconds")) }
            }
            "group_message" -> {
                val mm = d.optJSONObject("msg") ?: return
                val gid = mm.optLong("groupId")
                if (gid == _ui.value.groupId) {
                    val msg = toGroupMsg(mm, gid)
                    _ui.update { s ->
                        if (s.groupMessages.any { it.id == msg.id && msg.id != 0L }) s
                        else s.copy(groupMessages = s.groupMessages.filterNot { it.cid != null && it.cid == msg.cid } + msg)
                    }
                    runCatching { repo.api.markGroupRead(gid) }
                }
                loadGroupsNow()
            }
            "group_message_deleted" -> {
                val gid = d.optLong("groupId")
                if (gid == _ui.value.groupId) {
                    val id = d.optLong("id")
                    replaceGroup(id) { it.copy(deleted = true, text = "اتمسحت", reactions = emptyList()) }
                }
            }
            "group_reaction" -> {
                val gid = d.optLong("groupId")
                if (gid == _ui.value.groupId) {
                    val id = d.optLong("id")
                    val rs = parseReactions(d.optJSONArray("reactions"))
                    replaceGroup(id) { it.copy(reactions = rs) }
                }
            }
            "group_event" -> {
                val gid = d.optLong("groupId")
                if (gid == _ui.value.groupId) {
                    val det = runCatching { repo.api.group(gid) }.getOrNull()
                    if (det != null) {
                        repo.storeGroupKeys(gid, det.optJSONArray("keys"))
                        ensureGroupKeys(det)
                        _ui.update { it.copy(groupEpoch = det.optInt("epoch")) }
                    }
                }
                loadGroupsNow()
            }
            "call_incoming" -> {
                _ui.update {
                    it.copy(
                        callPhase = CallPhase.Incoming,
                        callId = d.optString("callId"),
                        callPeer = d.optString("from").ifEmpty { d.optString("username") },
                        callKind = d.optString("kind", "audio"),
                        callStatus = "مكالمة واردة",
                    )
                }
            }
            "call_ringing" -> {
                _ui.update { it.copy(callPhase = CallPhase.Outgoing, callStatus = "بيرن…") }
            }
            "call_active" -> {
                val id = d.optString("callId")
                _ui.update { it.copy(callPhase = CallPhase.Active, callId = id, callStatus = "بنوصل…") }
                repo.socket.send(com.mora.wasla.data.Wire.callJoin(id))
            }
            "vc_start" -> {
                _ui.update { it.copy(callPhase = CallPhase.Active, callStatus = "بنوصل…") }
                call.start(d.optBoolean("initiator"))
            }
            "vc_signal" -> {
                d.optJSONObject("data")?.let { call.onSignal(it) }
            }
            "vc_peer_left", "call_ended" -> {
                endCallUi(if (d.optString("reason") == "hangup") "المكالمة اتقفلت" else "المكالمة خلصت")
            }
            "call_declined" -> endCallUi("مردش على المكالمة")
            "call_cancelled" -> endCallUi("المتصل قفل")
            "call_missed" -> endCallUi("مكالمة فايتة")
            "call_error" -> {
                val code = d.optString("code")
                endCallUi(
                    when (code) {
                        "busy" -> "مشغول في مكالمة تانية"
                        "offline" -> "مش متصل دلوقتي"
                        "blocked" -> "مش مسموح"
                        else -> "المكالمة مش ممكنة"
                    }
                )
            }
            "error" -> {
                val cid = d.optString("cid")
                if (cid.isNotEmpty()) markFailed(cid)
            }
        }
    }
}
