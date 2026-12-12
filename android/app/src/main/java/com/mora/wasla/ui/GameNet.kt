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
    private val main = Handler(Looper.getMainLooper())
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
