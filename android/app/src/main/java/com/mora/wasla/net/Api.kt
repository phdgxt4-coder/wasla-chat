package com.mora.wasla.net

import org.json.JSONArray
import org.json.JSONObject

/** The endpoints milestone 1 needs, named the way the server names them. */
class Api(private val http: Transport) {

    suspend fun login(username: String, password: String): JSONObject =
        http.call("POST", "/api/login", JSONObject()
            .put("username", username.trim().lowercase())
            .put("password", password)
            .put("remember", true)
        ).getJSONObject("user")

    suspend fun signup(username: String, name: String, password: String, publicKey: String, wrappedKey: String): JSONObject =
        http.call("POST", "/api/signup", JSONObject()
            .put("username", username.trim().lowercase())
            .put("name", name)
            .put("password", password)
            .put("publicKey", publicKey)
            .put("wrappedKey", wrappedKey)
            .put("remember", true)
        ).getJSONObject("user")

    suspend fun me(): JSONObject = http.call("GET", "/api/me").getJSONObject("user")

    suspend fun putKeys(publicKey: String, wrappedKey: String): JSONObject =
        http.call("PUT", "/api/keys", JSONObject().put("publicKey", publicKey).put("wrappedKey", wrappedKey))

    suspend fun peerKey(username: String): JSONObject? =
        http.call("GET", "/api/keys/" + username).optJSONObject("publicKey")

    suspend fun greeting(): JSONObject? = http.call("GET", "/api/greeting").optJSONObject("pending")

    suspend fun greetingStart(id: Long): JSONObject = http.call("POST", "/api/greeting/$id/start")

    suspend fun greetingPause(id: Long): JSONObject = http.call("POST", "/api/greeting/$id/pause")

    suspend fun greetingComplete(id: Long, posMs: Long, durMs: Long): JSONObject =
        http.call("POST", "/api/greeting/$id/complete", JSONObject().put("posMs", posMs).put("durMs", durMs))

    suspend fun contacts(): JSONArray = http.call("GET", "/api/contacts").optJSONArray("contacts") ?: JSONArray()

    suspend fun messages(with: String, before: Long? = null, limit: Int = 50): JSONArray {
        val q = StringBuilder("/api/messages?with=").append(with).append("&limit=").append(limit)
        if (before != null && before > 0) q.append("&before=").append(before)
        return http.call("GET", q.toString()).optJSONArray("messages") ?: JSONArray()
    }

    suspend fun markRead(with: String): JSONObject = http.call("POST", "/api/chats/$with/read")

    // Message actions. Edit takes the same sealed box the message was sent with, so the server
    // still never sees plain text.
    suspend fun editMessage(id: Long, sealed: String): JSONObject =
        http.call("PATCH", "/api/messages/" + id, JSONObject().put("text", sealed))

    suspend fun deleteMessage(id: Long): JSONObject = http.call("DELETE", "/api/messages/" + id)

    suspend fun hideMessage(id: Long): JSONObject = http.call("POST", "/api/messages/" + id + "/hide")

    suspend fun pinMessage(id: Long): JSONObject = http.call("POST", "/api/messages/" + id + "/pin")

    suspend fun react(id: Long, emoji: String): JSONObject =
        http.call("POST", "/api/messages/" + id + "/react", JSONObject().put("emoji", emoji))

    suspend fun likeMessage(id: Long): JSONObject = http.call("POST", "/api/messages/" + id + "/like")

    suspend fun setTimer(username: String, seconds: Int): JSONObject =
        http.call("PUT", "/api/chats/" + username + "/timer", JSONObject().put("seconds", seconds))

    /** One page of a chat plus the chat-level state (timer, pinned message). */
    suspend fun chatPage(with: String, before: Long? = null, limit: Int = 50): JSONObject {
        val q = StringBuilder("/api/messages?with=").append(with).append("&limit=").append(limit)
        if (before != null && before > 0) q.append("&before=").append(before)
        return http.call("GET", q.toString())
    }

    // ---------- media ----------
    // The bytes are already encrypted on the device; the server stores an opaque blob and hands back a name.

    suspend fun uploadPhoto(bytes: ByteArray): String =
        http.postBytes("/api/photo", bytes).optString("name")

    suspend fun uploadVoice(bytes: ByteArray): String =
        http.postBytes("/api/voice", bytes).optString("name")

    suspend fun blob(name: String): ByteArray = http.getBytes("/api/voice/" + name)

    // ---------- groups ----------
    // Groups are encrypted with one AES key per epoch; the server only ever stores wrapped copies.

    suspend fun groups(): JSONArray = http.call("GET", "/api/groups").optJSONArray("groups") ?: JSONArray()

    suspend fun group(id: Long): JSONObject = http.call("GET", "/api/groups/" + id)

    suspend fun groupMessages(id: Long, before: Long? = null, limit: Int = 50): JSONArray {
        val q = StringBuilder("/api/groups/").append(id).append("/messages?limit=").append(limit)
        if (before != null && before > 0) q.append("&before=").append(before)
        return http.call("GET", q.toString()).optJSONArray("messages") ?: JSONArray()
    }

    suspend fun sendGroup(id: Long, sealed: String, epoch: Int, cid: String, kind: String = "text", file: String? = null): JSONObject {
        val body = JSONObject()
            .put("text", sealed)
            .put("epoch", epoch)
            .put("cid", cid)
        if (kind != "text") body.put("kind", kind)
        if (file != null) body.put("file", file)
        return http.call("POST", "/api/groups/" + id + "/messages", body)
    }

    suspend fun putGroupKeys(id: Long, epoch: Int, keys: JSONObject): JSONObject =
        http.call("POST", "/api/groups/" + id + "/keys", JSONObject().put("epoch", epoch).put("keys", keys))

    suspend fun putGroupKeysFor(id: Long, username: String, keys: JSONObject): JSONObject =
        http.call("POST", "/api/groups/" + id + "/keys/" + java.net.URLEncoder.encode(username, "UTF-8"),
            JSONObject().put("keys", keys))

    suspend fun rotateGroup(id: Long, keys: JSONObject): JSONObject =
        http.call("POST", "/api/groups/" + id + "/rotate", JSONObject().put("keys", keys))

    suspend fun reactGroup(gid: Long, mid: Long, emoji: String): JSONObject =
        http.call("POST", "/api/groups/" + gid + "/messages/" + mid + "/react", JSONObject().put("emoji", emoji))

    suspend fun hideGroupMessage(gid: Long, mid: Long): JSONObject =
        http.call("POST", "/api/groups/" + gid + "/messages/" + mid + "/hide")

    suspend fun deleteGroupMessage(gid: Long, mid: Long): JSONObject =
        http.call("DELETE", "/api/groups/" + gid + "/messages/" + mid)

    suspend fun markGroupRead(gid: Long): JSONObject = http.call("POST", "/api/groups/" + gid + "/read")

    suspend fun registerPush(token: String, platform: String): JSONObject =
        http.call("POST", "/api/push/register", JSONObject()
            .put("token", token)
            .put("platform", platform)
            .put("app", "wasla-android")
        )

    suspend fun unregisterPush(token: String): JSONObject =
        http.call("POST", "/api/push/unregister", JSONObject().put("token", token))

    suspend fun logout(): JSONObject = http.call("POST", "/api/logout")

    // ---------- admin panel ----------
    // The panel lives behind a secret path segment that only the server's environment knows. The owner types
    // it once into the app and it is kept on the device; a wrong token looks exactly like a 404, same as the site.

    private fun adminBase(token: String): String = "/a/" + token.trim().trim('/')

    suspend fun adminStats(token: String): JSONObject =
        http.call("GET", adminBase(token) + "/api/stats", null)

    suspend fun adminUsers(token: String, query: String): JSONObject =
        http.call("GET", adminBase(token) + "/api/users?q=" + java.net.URLEncoder.encode(query, "UTF-8"), null)

    suspend fun adminGroups(token: String): JSONObject =
        http.call("GET", adminBase(token) + "/api/groups", null)

    suspend fun adminContent(token: String): JSONObject =
        http.call("GET", adminBase(token) + "/api/content", null)

    suspend fun adminBackup(token: String): JSONObject =
        http.call("POST", adminBase(token) + "/backup", JSONObject())

    suspend fun adminDeleteUser(token: String, id: Long): JSONObject =
        http.call("DELETE", adminBase(token) + "/api/users/" + id, null)

    suspend fun adminDeleteGroup(token: String, id: Long): JSONObject =
        http.call("DELETE", adminBase(token) + "/api/groups/" + id, null)

    suspend fun adminDeletePost(token: String, id: Long): JSONObject =
        http.call("DELETE", adminBase(token) + "/api/posts/" + id, null)

    suspend fun adminDeleteStory(token: String, id: Long): JSONObject =
        http.call("DELETE", adminBase(token) + "/api/stories/" + id, null)

    suspend fun adminDeleteReelSource(token: String, handle: String): JSONObject =
        http.call("DELETE", adminBase(token) + "/api/reels/source/" + java.net.URLEncoder.encode(handle, "UTF-8"), null)

    suspend fun adminSetTitle(token: String, id: Long, title: String): JSONObject =
        http.call("POST", adminBase(token) + "/api/users/" + id + "/title", JSONObject().put("title", title))

    // Reports sit on the normal session, not the secret path; the server answers 403 for anyone else.
    suspend fun reports(): JSONObject = http.call("GET", "/api/admin/reports", null)

    suspend fun handleReport(id: Long): JSONObject =
        http.call("POST", "/api/admin/reports/" + id + "/handle", JSONObject())

}
