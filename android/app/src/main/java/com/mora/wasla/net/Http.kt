package com.mora.wasla.net

import android.content.SharedPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** A failure the server named with an `error` code, or a plain HTTP status. */
class ApiException(val status: Int, val code: String) : Exception(code)

/** The one thing Api needs from the network, so the API layer can be exercised without a device. */
interface Transport {
    suspend fun call(method: String, path: String, body: JSONObject? = null): JSONObject
    suspend fun postBytes(path: String, bytes: ByteArray): JSONObject
    suspend fun getBytes(path: String): ByteArray
}

/**
 * The session is a cookie, exactly like the website: no tokens, and no Origin header, so the
 * server's CSRF check (which only guards browser requests that carry Origin) lets us through.
 */
class Http(private val prefs: SharedPreferences) : Transport {
    companion object {
        const val BASE = "https://wasla-chat-production.up.railway.app"
        private const val SID = "wasla_sid"
    }

    private val jsonType = "application/json; charset=utf-8".toMediaType()

    private val jar = object : CookieJar {
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            val sid = cookies.lastOrNull { it.name == SID } ?: return
            if (sid.value.isEmpty() || sid.expiresAt < System.currentTimeMillis()) prefs.edit().remove("sid").apply()
            else prefs.edit().putString("sid", sid.toString()).apply()
        }

        override fun loadForRequest(url: HttpUrl): List<Cookie> {
            val raw = prefs.getString("sid", null) ?: return emptyList()
            val c = Cookie.parse(url, raw) ?: return emptyList()
            return if (c.expiresAt < System.currentTimeMillis() || !c.matches(url)) emptyList() else listOf(c)
        }
    }

    val client: OkHttpClient = OkHttpClient.Builder()
        .cookieJar(jar)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    override suspend fun postBytes(path: String, bytes: ByteArray): JSONObject =
        withContext(Dispatchers.IO) {
            val req = Request.Builder()
                .url(BASE + path)
                .post(bytes.toRequestBody("application/octet-stream".toMediaType()))
                .header("Accept", "application/json")
                .build()
            client.newCall(req).execute().use { res ->
                val text = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    val code = try { JSONObject(text).optString("error") } catch (e: Exception) { "" }
                    throw ApiException(res.code, code.ifEmpty { "http_" + res.code })
                }
                if (text.isBlank()) JSONObject() else JSONObject(text)
            }
        }

    override suspend fun getBytes(path: String): ByteArray =
        withContext(Dispatchers.IO) {
            val req = Request.Builder().url(BASE + path).get().build()
            client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) throw ApiException(res.code, "http_" + res.code)
                res.body?.bytes() ?: ByteArray(0)
            }
        }

    fun hasSession(): Boolean = prefs.getString("sid", null) != null

    fun forgetSession() {
        prefs.edit().remove("sid").apply()
    }

    override suspend fun call(method: String, path: String, body: JSONObject?): JSONObject =
        withContext(Dispatchers.IO) {
            val payload = when {
                body != null -> body.toString().toRequestBody(jsonType)
                method == "POST" || method == "PUT" -> "{}".toRequestBody(jsonType)
                else -> null
            }
            val req = Request.Builder()
                .url(BASE + path)
                .method(method, payload)
                .header("Accept", "application/json")
                .build()
            client.newCall(req).execute().use { res ->
                val text = res.body?.string().orEmpty()
                if (!res.isSuccessful) {
                    val code = try {
                        JSONObject(text).optString("error")
                    } catch (e: Exception) {
                        ""
                    }
                    throw ApiException(res.code, code.ifEmpty { "http_" + res.code })
                }
                if (text.isBlank()) JSONObject() else JSONObject(text)
            }
        }
}
