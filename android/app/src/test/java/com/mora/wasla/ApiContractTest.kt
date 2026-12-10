package com.mora.wasla

import com.mora.wasla.net.Api
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The exact requests the app makes for every message action, checked against the routes in
 * server.js. A wrong path or body here is a broken feature on the phone, so these run on the JVM
 * with no device.
 */
class ApiContractTest {

    private fun api() = FakeTransport().let { it to Api(it) }

    @Test
    fun react() = runBlocking {
        val (t, api) = api()
        api.react(7, "\uD83D\uDC4D")
        val c = t.last()
        assertEquals("POST", c.method)
        assertEquals("/api/messages/7/react", c.path)
        assertEquals("\uD83D\uDC4D", c.body!!.getString("emoji"))
    }

    @Test
    fun editSendsTheSealedBox() = runBlocking {
        val (t, api) = api()
        api.editMessage(7, "SEALED")
        assertEquals("PATCH", t.last().method)
        assertEquals("/api/messages/7", t.last().path)
        assertEquals("SEALED", t.last().body!!.getString("text"))
    }

    @Test
    fun deleteForEveryone() = runBlocking {
        val (t, api) = api()
        api.deleteMessage(7)
        assertEquals("DELETE", t.last().method)
        assertEquals("/api/messages/7", t.last().path)
        assertNull(t.last().body)
    }

    @Test
    fun deleteForMe() = runBlocking {
        val (t, api) = api()
        api.hideMessage(7)
        assertEquals("POST", t.last().method)
        assertEquals("/api/messages/7/hide", t.last().path)
    }

    @Test
    fun pin() = runBlocking {
        val (t, api) = api()
        api.pinMessage(7)
        assertEquals("POST", t.last().method)
        assertEquals("/api/messages/7/pin", t.last().path)
    }

    @Test
    fun timer() = runBlocking {
        val (t, api) = api()
        api.setTimer("bob", 86400)
        assertEquals("PUT", t.last().method)
        assertEquals("/api/chats/bob/timer", t.last().path)
        assertEquals(86400, t.last().body!!.getInt("seconds"))
    }

    @Test
    fun chatPageAsksForThePage() = runBlocking {
        val (t, api) = api()
        api.chatPage("bob")
        assertEquals("GET", t.last().method)
        assertEquals("/api/messages?with=bob&limit=50", t.last().path)
    }

    @Test
    fun pushRegisterCarriesTheToken() = runBlocking {
        val (t, api) = api()
        api.registerPush("tok-12345678901234567890", "android")
        assertEquals("POST", t.last().method)
        assertEquals("/api/push/register", t.last().path)
        assertEquals("tok-12345678901234567890", t.last().body!!.getString("token"))
        assertEquals("android", t.last().body!!.getString("platform"))
    }

    @Test
    fun groupListAndDetail() = runBlocking {
        val (t, api) = api()
        api.groups()
        assertEquals("GET", t.last().method)
        assertEquals("/api/groups", t.last().path)
        api.group(3)
        assertEquals("/api/groups/3", t.last().path)
    }

    @Test
    fun groupMessageSendCarriesTheEpoch() = runBlocking {
        val (t, api) = api()
        api.sendGroup(3, "SEALED", 5, "c9")
        assertEquals("POST", t.last().method)
        assertEquals("/api/groups/3/messages", t.last().path)
        assertEquals("SEALED", t.last().body!!.getString("text"))
        assertEquals(5, t.last().body!!.getInt("epoch"))
        assertEquals("c9", t.last().body!!.getString("cid"))
    }

    @Test
    fun groupKeysGoToTheKeysRoute() = runBlocking {
        val (t, api) = api()
        api.putGroupKeys(3, 5, JSONObject().put("bob", "W"))
        assertEquals("POST", t.last().method)
        assertEquals("/api/groups/3/keys", t.last().path)
        assertEquals(5, t.last().body!!.getInt("epoch"))
        api.putGroupKeysFor(3, "bob", JSONObject().put("5", "W"))
        assertEquals("/api/groups/3/keys/bob", t.last().path)
        api.rotateGroup(3, JSONObject().put("bob", "W"))
        assertEquals("/api/groups/3/rotate", t.last().path)
    }

    @Test
    fun groupReaction() = runBlocking {
        val (t, api) = api()
        api.reactGroup(3, 9, "\u2764\uFE0F")
        assertEquals("POST", t.last().method)
        assertEquals("/api/groups/3/messages/9/react", t.last().path)
    }

    @Test
    fun mediaGoesToThePhotoAndVoiceRoutes() = runBlocking {
        val t = FakeTransport(JSONObject().put("name", "abc.bin"))
        val api = Api(t)
        assertEquals("abc.bin", api.uploadPhoto(ByteArray(100)))
        assertEquals("/api/photo", t.uploads.last().first)
        assertEquals(100, t.uploads.last().second)
        api.uploadVoice(ByteArray(50))
        assertEquals("/api/voice", t.uploads.last().first)
        api.blob("abc.bin")
        assertEquals("/api/voice/abc.bin", t.downloads.last())
    }

    @Test
    fun loginPostsTheCredentials() = runBlocking {
        val t = FakeTransport(JSONObject().put("user", JSONObject().put("username", "bob")))
        val api = Api(t)
        api.login("Bob ", "pw")
        assertEquals("POST", t.last().method)
        assertEquals("/api/login", t.last().path)
        assertEquals("bob", t.last().body!!.getString("username"))
    }
}
