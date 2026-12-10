package com.mora.wasla

import com.mora.wasla.net.Transport
import org.json.JSONObject

/** Records what the app would put on the wire, so the server contract can be checked off-device. */
class FakeTransport(private val reply: JSONObject = JSONObject()) : Transport {
    data class Call(val method: String, val path: String, val body: JSONObject?)
    val calls = ArrayList<Call>()

    override suspend fun call(method: String, path: String, body: JSONObject?): JSONObject {
        calls.add(Call(method, path, body))
        return reply
    }

    fun last(): Call = calls.last()
}
