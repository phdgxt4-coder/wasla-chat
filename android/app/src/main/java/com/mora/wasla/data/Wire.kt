package com.mora.wasla.data

import org.json.JSONArray
import org.json.JSONObject

/**
 * The socket frames and the parsing the chat needs, kept free of Android so the JVM tests can
 * check them against the server's contract.
 */
object Wire {

    /** A direct message frame. `enc` is always 1: the server never gets plain text. */
    fun send(
        to: String,
        sealed: String,
        cid: String,
        replyTo: Long? = null,
        fwd: Long? = null,
        kind: String = "text",
        file: String? = null,
    ): JSONObject {
        val o = JSONObject()
            .put("type", "message")
            .put("to", to)
            .put("text", sealed)
            .put("enc", 1)
            .put("cid", cid)
        if (replyTo != null && replyTo > 0) o.put("replyTo", replyTo)
        if (fwd != null && fwd > 0) o.put("fwd", fwd)
        if (kind != "text") o.put("kind", kind)
        if (file != null) o.put("file", file)
        return o
    }

    // ---------- call signalling ----------
    // The server relays these between the two phones; the audio itself never touches it.

    fun callInvite(to: String, kind: String): JSONObject =
        JSONObject().put("type", "call_invite").put("to", to).put("kind", kind)

    fun callAccept(callId: String): JSONObject = JSONObject().put("type", "call_accept").put("callId", callId)
    fun callDecline(callId: String): JSONObject = JSONObject().put("type", "call_decline").put("callId", callId)
    fun callHangup(callId: String): JSONObject = JSONObject().put("type", "call_hangup").put("callId", callId)
    fun callJoin(callId: String): JSONObject = JSONObject().put("type", "call_join").put("callId", callId)

    fun vcSdp(type: String, sdp: String): JSONObject = JSONObject()
        .put("type", "vc_signal")
        .put("data", JSONObject().put("sdp", JSONObject().put("type", type).put("sdp", sdp)))

    fun vcCandidate(candidate: String, sdpMid: String?, sdpMLineIndex: Int): JSONObject = JSONObject()
        .put("type", "vc_signal")
        .put("data", JSONObject()
            .put("candidate", candidate)
            .put("sdpMid", sdpMid)
            .put("sdpMLineIndex", sdpMLineIndex))

    fun parseReactions(arr: JSONArray?): List<Reaction> {
        if (arr == null) return emptyList()
        val out = ArrayList<Reaction>(arr.length())
        for (i in 0 until arr.length()) {
            val r = arr.optJSONObject(i) ?: continue
            out.add(Reaction(r.optString("emoji"), r.optInt("count"), r.optBoolean("mine")))
        }
        return out
    }

    /** Fills each reply's quoted snippet from the messages already in the list. */
    fun withQuotes(list: List<Msg>): List<Msg> {
        if (list.none { it.replyTo != null }) return list
        val byId = list.associateBy { it.id }
        return list.map { m ->
            if (m.replyTo == null) m
            else m.copy(replyText = m.replyText ?: byId[m.replyTo]?.text?.take(90))
        }
    }
}
