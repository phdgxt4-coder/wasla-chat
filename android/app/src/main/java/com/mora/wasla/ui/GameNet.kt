package com.mora.wasla.ui

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.mora.wasla.net.Http
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

/**
 * The bridge between a game running from the phone and the site's API.
 *
 * A WebView cannot hand us the body of a request in shouldInterceptRequest, so POST would be
 * impossible that way. Instead the page's fetch is shimmed in JS and every /api call comes here
 * with its method and body; the app performs it with its own OkHttp client, which carries the
 * session cookie. The WebView itself never holds the session.
 */
class GameNet(ctx: Context, private val web: WebView) {

    private val client = Http(ctx.getSharedPreferences("wasla", Context.MODE_PRIVATE)).client
    private val main = Handler(Looper.getMainLooper())
    private val sockets = HashMap<Int, WebSocket>()
    private val json = "application/json; charset=utf-8".toMediaType()

    @JavascriptInterface
    fun send(id: Int, method: String, path: String, body: String?) {
        Thread({
            var status = 0
            var text = ""
            try {
                val url = if (path.startsWith("http")) path else Http.BASE + path
                val m = method.uppercase()
                val payload = if (m == "GET" || m == "HEAD") null else (body ?: "").toRequestBody(json)
                val req = Request.Builder()
                    .url(url)
                    .method(m, payload)
                    .header("Accept", "application/json")
                    .build()
                client.newCall(req).execute().use { res ->
                    status = res.code
                    text = res.body?.string().orEmpty()
                }
            } catch (e: Exception) {
                status = 0
                text = ""
            }
            val js = "window.__waslaNetResult&&window.__waslaNetResult(" + id + "," + status + "," +
                JSONObject.quote(text) + ");"
            main.post { web.evaluateJavascript(js, null) }
        }, "game-net").start()
    }

    /** A game socket goes through the app, so the page never holds the session cookie. */
    @JavascriptInterface
    fun wsOpen(id: Int, url: String) {
        val full = if (url.startsWith("ws://") || url.startsWith("wss://")) url
        else Http.BASE.replaceFirst("https://", "wss://") + url
        try {
            val ws = client.newWebSocket(Request.Builder().url(full).build(), object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) = emitWs(id, "open", "")

                override fun onMessage(webSocket: WebSocket, text: String) = emitWs(id, "message", text)

                override fun onMessage(webSocket: WebSocket, bytes: okio.ByteString) =
                    emitWs(id, "message", String(bytes.toByteArray(), Charsets.UTF_8))

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    sockets.remove(id)
                    emitWs(id, "close", code.toString())
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    sockets.remove(id)
                    emitWs(id, "error", t.message ?: "")
                    emitWs(id, "close", "1006")
                }
            })
            sockets[id] = ws
        } catch (e: Exception) {
            emitWs(id, "error", "bridge")
            emitWs(id, "close", "1006")
        }
    }

    @JavascriptInterface
    fun wsSend(id: Int, text: String) {
        try {
            sockets[id]?.send(text)
        } catch (e: Exception) {
        }
    }

    @JavascriptInterface
    fun wsClose(id: Int) {
        try {
            sockets.remove(id)?.close(1000, null)
        } catch (e: Exception) {
        }
    }

    private fun emitWs(id: Int, kind: String, data: String) {
        val js = "window.__waslaWs&&window.__waslaWs(" + id + "," + JSONObject.quote(kind) + "," +
            JSONObject.quote(data) + ");"
        main.post { web.evaluateJavascript(js, null) }
    }

    companion object {
        /** Sent into the page before its own scripts, so fetch is already routed to the app. */
        val SHIM = """
            (function(){
              if (window.__waslaNetShim) return; window.__waslaNetShim = 1;
              var pending = {}, seq = 0;
              window.__waslaNetResult = function(id, status, body){
                var p = pending[id]; if (!p) return; delete pending[id];
                p(status, body);
              };
              var RealWS = window.WebSocket;
              function OfflineWS(url){
                var self = this;
                this.url = String(url); this.readyState = 3; this.bufferedAmount = 0;
                this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
                setTimeout(function(){
                  try { if (self.onerror) self.onerror({ type:'error', message:'offline' }); } catch(e){}
                  try { if (self.onclose) self.onclose({ type:'close', code:1006, reason:'offline', wasClean:false }); } catch(e){}
                }, 0);
              }
              OfflineWS.prototype.addEventListener = function(t, fn){
                if (t === 'error') this.onerror = fn;
                else if (t === 'close') this.onclose = fn;
                else if (t === 'message') this.onmessage = fn;
                else if (t === 'open') this.onopen = fn;
              };
              OfflineWS.prototype.removeEventListener = function(){};
              OfflineWS.prototype.send = function(){};
              OfflineWS.prototype.close = function(){};
              OfflineWS.CONNECTING = 0; OfflineWS.OPEN = 1; OfflineWS.CLOSING = 2; OfflineWS.CLOSED = 3;
              OfflineWS.prototype.CONNECTING = 0; OfflineWS.prototype.OPEN = 1;
              OfflineWS.prototype.CLOSING = 2; OfflineWS.prototype.CLOSED = 3;
              var wsPending = {}, wsSeq = 1000;
              window.__waslaWs = function(id, kind, data){
                var s = wsPending[id]; if (!s) return;
                if (kind === 'open') { s.readyState = 1; if (s.onopen) s.onopen({ type:'open' }); }
                else if (kind === 'message') { if (s.onmessage) s.onmessage({ type:'message', data:data }); }
                else if (kind === 'error') { if (s.onerror) s.onerror({ type:'error', message:data }); }
                else if (kind === 'close') {
                  s.readyState = 3; delete wsPending[id];
                  if (s.onclose) s.onclose({ type:'close', code: parseInt(data || '1006', 10), wasClean:false });
                }
              };
              function BridgeWS(url){
                var self = this;
                this.url = String(url); this.readyState = 0; this.bufferedAmount = 0;
                this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
                this._id = ++wsSeq; wsPending[this._id] = this;
                try { window.WaslaNet.wsOpen(this._id, String(url)); }
                catch (e) {
                  setTimeout(function(){
                    if (self.onerror) self.onerror({ type:'error', message:'bridge' });
                    if (self.onclose) self.onclose({ type:'close', code:1006, wasClean:false });
                  }, 0);
                }
              }
              BridgeWS.prototype.send = function(d){ try { window.WaslaNet.wsSend(this._id, String(d)); } catch(e){} };
              BridgeWS.prototype.close = function(){ try { window.WaslaNet.wsClose(this._id); } catch(e){} this.readyState = 3; };
              BridgeWS.prototype.addEventListener = function(t, fn){
                if (t === 'error') this.onerror = fn;
                else if (t === 'close') this.onclose = fn;
                else if (t === 'message') this.onmessage = fn;
                else if (t === 'open') this.onopen = fn;
              };
              BridgeWS.prototype.removeEventListener = function(){};
              BridgeWS.CONNECTING = 0; BridgeWS.OPEN = 1; BridgeWS.CLOSING = 2; BridgeWS.CLOSED = 3;
              BridgeWS.prototype.CONNECTING = 0; BridgeWS.prototype.OPEN = 1;
              BridgeWS.prototype.CLOSING = 2; BridgeWS.prototype.CLOSED = 3;
              if (RealWS) window.WebSocket = (window.WaslaNet && window.WaslaNet.wsOpen) ? BridgeWS : OfflineWS;
              var orig = window.fetch ? window.fetch.bind(window) : null;
              window.fetch = function(input, init){
                try {
                  var url = (typeof input === 'string') ? input : ((input && input.url) || '');
                  var rel = null;
                  if (url.indexOf('/api/') === 0) rel = url;
                  else if (url.indexOf(location.origin + '/api/') === 0) rel = url.substring(location.origin.length);
                  if (rel) {
                    var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
                    var body = (init && init.body != null) ? String(init.body) : '';
                    var id = ++seq;
                    return new Promise(function(resolve){
                      pending[id] = function(status, text){
                        resolve(new Response(text, { status: status || 502,
                          headers: { 'Content-Type': 'application/json' } }));
                      };
                      try { window.WaslaNet.send(id, method, rel, body); }
                      catch (e) { resolve(new Response('', { status: 502 })); }
                    });
                  }
                } catch (e) {}
                return orig ? orig(input, init) : Promise.reject(new Error('no fetch'));
              };
            })();
        """.trimIndent()
    }
}
