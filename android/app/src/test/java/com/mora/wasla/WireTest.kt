package com.mora.wasla

import com.mora.wasla.data.Msg
import com.mora.wasla.data.Wire
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WireTest {

    @Test
    fun plainSendHasNoReplyOrForward() {
        val f = Wire.send("bob", "SEALED", "c1")
        assertEquals("message", f.getString("type"))
        assertEquals("bob", f.getString("to"))
        assertEquals(1, f.getInt("enc"))
        assertFalse(f.has("replyTo"))
        assertFalse(f.has("fwd"))
    }

    @Test
    fun replyCarriesTheParentId() {
        val f = Wire.send("bob", "SEALED", "c1", replyTo = 42)
        assertEquals(42L, f.getLong("replyTo"))
    }

    @Test
    fun aZeroReplyIdIsDropped() {
        val f = Wire.send("bob", "SEALED", "c1", replyTo = 0)
        assertFalse(f.has("replyTo"))
    }

    @Test
    fun forwardCarriesTheSourceId() {
        val f = Wire.send("bob", "SEALED", "c1", fwd = 9)
        assertEquals(9L, f.getLong("fwd"))
    }

    @Test
    fun aPhotoFrameCarriesKindAndFile() {
        val f = Wire.send("bob", "SEALED", "c1", kind = "photo", file = "abc.bin")
        assertEquals("photo", f.getString("kind"))
        assertEquals("abc.bin", f.getString("file"))
    }

    @Test
    fun aTextFrameStaysBare() {
        val f = Wire.send("bob", "SEALED", "c1")
        assertFalse(f.has("kind"))
        assertFalse(f.has("file"))
    }

    @Test
    fun reactionsParse() {
        val arr = JSONArray()
            .put(JSONObject().put("emoji", "\u2764\uFE0F").put("count", 2).put("mine", true))
            .put(JSONObject().put("emoji", "\uD83D\uDE02").put("count", 1).put("mine", false))
        val rs = Wire.parseReactions(arr)
        assertEquals(2, rs.size)
        assertEquals("\u2764\uFE0F", rs[0].emoji)
        assertEquals(2, rs[0].count)
        assertTrue(rs[0].mine)
        assertFalse(rs[1].mine)
    }

    @Test
    fun missingReactionsIsEmpty() {
        assertTrue(Wire.parseReactions(null).isEmpty())
    }

    @Test
    fun repliesGetTheirQuotedText() {
        val first = Msg(1, null, false, "الرسالة الأصلية", 100, "text")
        val reply = Msg(2, null, true, "رد عليها", 200, "text", replyTo = 1)
        val out = Wire.withQuotes(listOf(first, reply))
        assertEquals("الرسالة الأصلية", out[1].replyText)
    }

    @Test
    fun aQuoteToAMessageNotLoadedStaysEmpty() {
        val reply = Msg(2, null, true, "رد", 200, "text", replyTo = 99)
        val out = Wire.withQuotes(listOf(reply))
        assertEquals(null, out[0].replyText)
    }
}

/** Call signalling: the server relays these exact frames, so the names and fields must match server.js. */
class CallWireTest {

    @Test
    fun inviteCarriesThePeerAndKind() {
        val f = com.mora.wasla.data.Wire.callInvite("bob", "audio")
        org.junit.Assert.assertEquals("call_invite", f.getString("type"))
        org.junit.Assert.assertEquals("bob", f.getString("to"))
        org.junit.Assert.assertEquals("audio", f.getString("kind"))
    }

    @Test
    fun acceptDeclineHangupAndJoinCarryTheCallId() {
        org.junit.Assert.assertEquals("call_accept", com.mora.wasla.data.Wire.callAccept("c1").getString("type"))
        org.junit.Assert.assertEquals("c1", com.mora.wasla.data.Wire.callAccept("c1").getString("callId"))
        org.junit.Assert.assertEquals("call_decline", com.mora.wasla.data.Wire.callDecline("c1").getString("type"))
        org.junit.Assert.assertEquals("call_hangup", com.mora.wasla.data.Wire.callHangup("c1").getString("type"))
        org.junit.Assert.assertEquals("call_join", com.mora.wasla.data.Wire.callJoin("c1").getString("type"))
    }

    @Test
    fun sdpGoesInsideData() {
        val f = com.mora.wasla.data.Wire.vcSdp("offer", "v=0...")
        org.junit.Assert.assertEquals("vc_signal", f.getString("type"))
        val d = f.getJSONObject("data").getJSONObject("sdp")
        org.junit.Assert.assertEquals("offer", d.getString("type"))
        org.junit.Assert.assertEquals("v=0...", d.getString("sdp"))
    }

    @Test
    fun aCandidateCarriesItsMidAndLine() {
        val f = com.mora.wasla.data.Wire.vcCandidate("cand", "audio", 0)
        val d = f.getJSONObject("data")
        org.junit.Assert.assertEquals("cand", d.getString("candidate"))
        org.junit.Assert.assertEquals("audio", d.getString("sdpMid"))
        org.junit.Assert.assertEquals(0, d.getInt("sdpMLineIndex"))
    }
}
