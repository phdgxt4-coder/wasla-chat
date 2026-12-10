package com.mora.wasla.net

import org.json.JSONArray
import org.json.JSONObject

/** The endpoints milestone 1 needs, named the way the server names them. */
class Api(private val http: Http) {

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

    suspend fun registerPush(token: String, platform: String): JSONObject =
        http.call("POST", "/api/push/register", JSONObject()
            .put("token", token)
            .put("platform", platform)
            .put("app", "wasla-android")
        )

    suspend fun unregisterPush(token: String): JSONObject =
        http.call("POST", "/api/push/unregister", JSONObject().put("token", token))

    suspend fun logout(): JSONObject = http.call("POST", "/api/logout")
}
