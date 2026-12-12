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
        .newBuilder().followRedirects(false).followSslRedirects(false).build()
    private val main = Handler(Looper.getMainLooper())
    private val json = "application/json; charset=utf-8".toMediaType()

    @JavascriptInterface
    fun send(id: Int, method: String, path: String, body: String?) {
        Thread({
            var status = 0
            var text = ""
            try {
                val m = method.uppercase()
                val url = Http.BASE + path
                require(path to m in deliveryRoutes && (body?.length ?: 0) <= 8192)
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

    companion object {
        private val deliveryRoutes = setOf(
            "/api/games/wallet" to "GET",
            "/api/games/delivery/leaderboard" to "GET",
            "/api/games/delivery/round" to "POST",
        )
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
              if (RealWS) window.WebSocket = OfflineWS;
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
                      catch (e) { delete pending[id]; resolve(new Response('', { status: 502 })); }
                    });
                  }
                } catch (e) {}
                return orig ? orig(input, init) : Promise.reject(new Error('no fetch'));
              };
            })();
        """.trimIndent()
    }
}
