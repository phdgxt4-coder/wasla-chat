package com.mora.wasla

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.mora.wasla.push.PushRegistrar
import androidx.lifecycle.viewModelScope
import com.mora.wasla.data.Contact
import com.mora.wasla.data.Msg
import com.mora.wasla.data.WaslaRepo
import com.mora.wasla.net.ApiException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject

enum class Screen { Boot, Login, Gate, List, Chat }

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
        viewModelScope.launch { boot() }
        viewModelScope.launch {
            repo.socket.events.collect { onEvent(it) }
        }
        viewModelScope.launch {
            repo.socket.connected.collect { c -> _ui.update { it.copy(connected = c) } }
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
        _ui.update { it.copy(screen = Screen.List, busy = false, error = null, me = repo.displayName) }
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
            val byId = list.associateBy { it.id }
            val quoted = list.map { m -> if (m.replyTo != null) m.copy(replyText = byId[m.replyTo]?.text?.take(90)) else m }
            val pin = page.optJSONObject("pinned")
            val pinText = pin?.let { p -> if (p.optBoolean("enc")) repo.openText(username, p.optString("text")) else p.optString("text") }
            _ui.update { it.copy(messages = quoted, loadingChat = false, timer = page.optInt("timer"), pinned = pinText) }
            try { repo.api.markRead(username) } catch (e: Exception) { }
            loadContacts()
        }
    }

    private fun nameOf(username: String): String =
        _ui.value.contacts.firstOrNull { it.username == username }?.name ?: username

    private fun parseReactions(arr: org.json.JSONArray?): List<com.mora.wasla.data.Reaction> {
        if (arr == null) return emptyList()
        val out = ArrayList<com.mora.wasla.data.Reaction>(arr.length())
        for (i in 0 until arr.length()) {
            val r = arr.optJSONObject(i) ?: continue
            out.add(com.mora.wasla.data.Reaction(r.optString("emoji"), r.optInt("count"), r.optBoolean("mine")))
        }
        return out
    }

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
        )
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
                val wire = JSONObject()
                    .put("type", "message")
                    .put("to", peer)
                    .put("text", sealed)
                    .put("enc", 1)
                    .put("cid", cid)
                if (reply?.id != null && reply.id != 0L) wire.put("replyTo", reply.id)
                val sent = repo.socket.send(wire)
                if (!sent) markFailed(cid)
            } catch (e: Exception) {
                markFailed(cid)
            }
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
                val sent = repo.socket.send(JSONObject()
                    .put("type", "message")
                    .put("to", to)
                    .put("text", sealed)
                    .put("enc", 1)
                    .put("cid", cid)
                    .put("fwd", m.id)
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

    private suspend fun onEvent(d: JSONObject) {
        when (d.optString("type")) {
            "hello" -> loadContacts()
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
            "error" -> {
                val cid = d.optString("cid")
                if (cid.isNotEmpty()) markFailed(cid)
            }
        }
    }
}
