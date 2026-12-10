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
        _ui.update { it.copy(screen = Screen.Chat, chat = username, chatName = nameOf(username), messages = emptyList(), loadingChat = true, error = null) }
        viewModelScope.launch {
            val arr = try { repo.api.messages(username) } catch (e: Exception) {
                _ui.update { it.copy(loadingChat = false, error = text(e)) }
                return@launch
            }
            val list = ArrayList<Msg>(arr.length())
            for (i in 0 until arr.length()) {
                val m = arr.optJSONObject(i) ?: continue
                list.add(toMsg(m, username))
            }
            list.sortBy { it.ts }
            _ui.update { it.copy(messages = list, loadingChat = false) }
            try { repo.api.markRead(username) } catch (e: Exception) { }
            loadContacts()
        }
    }

    private fun nameOf(username: String): String =
        _ui.value.contacts.firstOrNull { it.username == username }?.name ?: username

    private suspend fun toMsg(m: JSONObject, peer: String): Msg {
        val mine = m.optString("from") == repo.username
        val kind = m.optString("kind", "text")
        val text = when {
            m.optBoolean("deleted") -> "اتمسحت"
            kind == "voice" -> "رسالة صوتية"
            kind == "photo" -> "صورة"
            kind == "photos" -> "صور"
            m.optBoolean("enc") -> repo.openText(peer, m.optString("text")) ?: "الرسالة دي مش مفتوحة على الجهاز ده"
            else -> m.optString("text")
        }
        return Msg(m.optLong("id"), m.optString("cid").ifEmpty { null }, mine, text, m.optLong("ts"), kind)
    }

    fun backToList() {
        _ui.update { it.copy(screen = Screen.List, chat = null, messages = emptyList()) }
        refresh()
    }

    fun send(text: String) {
        val peer = _ui.value.chat ?: return
        val body = text.trim()
        if (body.isEmpty()) return
        val cid = "a" + System.currentTimeMillis()
        val now = System.currentTimeMillis()
        _ui.update { it.copy(messages = it.messages + Msg(0, cid, true, body, now, "text", pending = true)) }
        viewModelScope.launch {
            try {
                val sealed = repo.sealText(peer, body)
                val sent = repo.socket.send(JSONObject()
                    .put("type", "message")
                    .put("to", peer)
                    .put("text", sealed)
                    .put("enc", 1)
                    .put("cid", cid)
                )
                if (!sent) markFailed(cid)
            } catch (e: Exception) {
                markFailed(cid)
            }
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
                    val msg = toMsg(m, cur)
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
            "error" -> {
                val cid = d.optString("cid")
                if (cid.isNotEmpty()) markFailed(cid)
            }
        }
    }
}
