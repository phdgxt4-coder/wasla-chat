package com.mora.wasla.net

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

/**
 * The live channel: one WebSocket on /ws, cookie-authenticated like the website.
 * Frames are JSON with a `type`. Reconnects with backoff; the website uses the same numbers.
 */
class Socket(private val http: Http) {
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private var ws: WebSocket? = null
    private var retry = 0
    private var pingJob: Job? = null
    private var stopped = false

    private val _events = MutableSharedFlow<JSONObject>(extraBufferCapacity = 512)
    val events: SharedFlow<JSONObject> = _events

    private val _connected = MutableStateFlow(false)
    val connected: StateFlow<Boolean> = _connected

    private val listener = object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            ws = webSocket
            retry = 0
            _connected.value = true
            pingJob?.cancel()
            pingJob = scope.launch {
                while (true) {
                    delay(25_000)
                    webSocket.send(JSONObject().put("type", "ping").toString())
                }
            }
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            val obj = try { JSONObject(text) } catch (e: Exception) { return }
            _events.tryEmit(obj)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            ws = null
            _connected.value = false
            reconnect()
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            ws = null
            _connected.value = false
            reconnect()
        }
    }

    private fun reconnect() {
        if (stopped) return
        val wait = (500L * (1 shl retry.coerceAtMost(5))).coerceAtMost(15_000L)
        retry++
        scope.launch {
            delay(wait)
            if (!stopped) open()
        }
    }

    private fun open() {
        val url = Http.BASE.replaceFirst("https://", "wss://") + "/ws"
        ws = http.client.newWebSocket(Request.Builder().url(url).build(), listener)
    }

    fun connect() {
        stopped = false
        retry = 0
        open()
    }

    /** Connect only when there is no live socket, so returning to the app never opens a second one. */
    fun ensureConnected() {
        stopped = false
        if (_connected.value || ws != null) return
        retry = 0
        open()
    }

    fun send(obj: JSONObject): Boolean = ws?.send(obj.toString()) ?: false

    fun stop() {
        stopped = true
        pingJob?.cancel()
        ws?.close(1000, null)
        ws = null
        _connected.value = false
    }
}
