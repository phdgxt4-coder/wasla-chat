package com.mora.wasla.ui

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import androidx.webkit.WebViewAssetLoader
import com.mora.wasla.data.GameInfo
import com.mora.wasla.data.GamesDownloadWorker
import com.mora.wasla.data.GamesManifest
import com.mora.wasla.data.GamesManifestReader
import com.mora.wasla.data.GamesStore
import com.mora.wasla.net.Http
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileInputStream

private fun mb(bytes: Long): String {
    if (bytes <= 0) return ""
    val m = bytes / (1024.0 * 1024.0)
    return String.format("%.0f ميجا", m)
}

/** The games center: what the site publishes, what is already on the phone, and a way in. */
@Composable
fun GamesTab() {
    val ctx = LocalContext.current
    val store = remember { GamesStore(ctx) }
    val client = remember { Http(ctx.getSharedPreferences("wasla", Context.MODE_PRIVATE)).client }
    var manifest by remember { mutableStateOf(store.cached()) }
    var loading by remember { mutableStateOf(manifest == null) }
    var offline by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf<GameInfo?>(null) }
    var running by remember { mutableStateOf<Map<String, Float>>(emptyMap()) }

    LaunchedEffect(Unit) {
        val fresh = withContext(Dispatchers.IO) {
            val raw = GamesManifestReader.fetchRaw(client)
            if (raw != null) {
                store.saveRaw(raw)
                GamesManifestReader.parse(raw)
            } else null
        }
        if (fresh != null) manifest = fresh else offline = true
        loading = false
    }

    LaunchedEffect(manifest) {
        val m = manifest ?: return@LaunchedEffect
        val wm = WorkManager.getInstance(ctx)
        while (true) {
            val next = HashMap<String, Float>()
            for (g in m.games) {
                val infos = withContext(Dispatchers.IO) {
                    try {
                        wm.getWorkInfosForUniqueWork(store.workName(g.id)).get()
                    } catch (e: Exception) {
                        null
                    }
                }
                val info = infos?.lastOrNull() ?: continue
                if (info.state.isFinished) continue
                val bytes = info.progress.getLong("bytes", 0L)
                val total = info.progress.getLong("total", 0L)
                next[g.id] = if (total > 0) (bytes * 100L / total).toFloat() else 0f
            }
            running = next
            delay(800)
        }
    }

    val current = open
    if (current != null && manifest != null) {
        GameScreen(current, manifest!!.version, store) { open = null }
        return
    }

    Box(Modifier.fillMaxSize().background(WaslaBg)) {
        when {
            loading -> Column(
                Modifier.fillMaxSize().padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("بنجهّز مركز الألعاب…", color = WaslaMuted, fontSize = 15.sp)
            }

            manifest == null -> Column(
                Modifier.fillMaxSize().padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("مركز الألعاب مش جاهز", color = WaslaText, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                Text(
                    "افتح النت وجرب تاني عشان نعرف نجيب الألعاب.",
                    color = WaslaMuted, fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp),
                )
            }

            else -> LazyColumn(Modifier.fillMaxSize()) {
                if (offline) {
                    item {
                        Text(
                            "مفيش نت دلوقتي، دي آخر لعبة عرفناها.",
                            color = WaslaMuted, fontSize = 13.sp,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                        )
                    }
                }
                items(manifest!!.games.filter { !it.online }, key = { it.id }) { g ->
                    GameRow(
                        g = g,
                        ready = store.ready(g.id, manifest!!.version),
                        pct = running[g.id],
                        onOpen = {
                            if (store.ready(g.id, manifest!!.version)) {
                                open = g
                            } else {
                                val req = OneTimeWorkRequestBuilder<GamesDownloadWorker>()
                                    .setConstraints(
                                        Constraints.Builder()
                                            .setRequiredNetworkType(NetworkType.CONNECTED)
                                            .build()
                                    )
                                    .setInputData(
                                        workDataOf(
                                            "id" to g.id,
                                            "version" to manifest!!.version,
                                            "url" to g.url,
                                            "sha256" to g.sha256,
                                            "size" to g.size,
                                            "entry" to g.entry,
                                        )
                                    )
                                    .build()
                                WorkManager.getInstance(ctx)
                                    .enqueueUniqueWork(store.workName(g.id), ExistingWorkPolicy.KEEP, req)
                                running = running + (g.id to 0f)
                            }
                        },
                    )
                }
                if (manifest!!.games.any { it.online }) {
                    item {
                        Text(
                            "ألعاب الأونلاين هتظهر هنا لما الجسر يغطي السوكيت.",
                            color = WaslaMuted, fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                        )
                    }
                }
                item { Box(Modifier.size(24.dp)) }
            }
        }
    }
}

@Composable
private fun GameRow(g: GameInfo, ready: Boolean, pct: Float?, onOpen: () -> Unit) {
    val downloading = pct != null && !ready
    Row(
        Modifier.fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(WaslaSurface)
            .clickable { onOpen() }
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(46.dp).clip(RoundedCornerShape(12.dp)).background(WaslaBg),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                if (g.kind == "3d") "٣D" else "٢D",
                color = WaslaAccent, fontSize = 13.sp, fontWeight = FontWeight.Bold,
            )
        }
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(g.name, color = WaslaText, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Text(
                when {
                    ready -> "جاهزة على التليفون"
                    downloading -> "بننزّل… " + ((pct ?: 0f).toInt()) + "%"
                    else -> "تنزيل " + mb(g.size)
                },
                color = WaslaMuted, fontSize = 13.sp,
            )
            if (downloading) {
                LinearProgressIndicator(
                    progress = { ((pct ?: 0f) / 100f).coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                    color = WaslaAccent,
                    trackColor = WaslaDivider,
                )
            }
        }
        Text(
            if (ready) "افتح" else "نزّل",
            color = if (ready) WaslaAccent else WaslaMuted,
            fontSize = 14.sp, fontWeight = FontWeight.Bold,
        )
    }
}

/** A game runs inside the app from files on the phone, never from the site. */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun GameScreen(g: GameInfo, version: Int, store: GamesStore, onClose: () -> Unit) {
    BackHandler { onClose() }
    Box(Modifier.fillMaxSize().background(WaslaBg)) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { c ->
                WebView(c).apply {
                    setBackgroundColor(0xFF0B1220.toInt())
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = false
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
                    addJavascriptInterface(GameNet(c, this), "WaslaNet")
                    val loader = WebViewAssetLoader.Builder()
                        .addPathHandler("/games/", object : WebViewAssetLoader.PathHandler {
                            override fun handle(path: String): WebResourceResponse? {
                                return try {
                                    val root = store.root.canonicalPath
                                    val f = File(store.root, path.removePrefix("/"))
                                    if (!f.isFile || !f.canonicalPath.startsWith(root)) null
                                    else WebResourceResponse(
                                        mimeFor(f.name), null, 200, "OK",
                                        mapOf("Cache-Control" to "no-store"),
                                        FileInputStream(f),
                                    )
                                } catch (e: Exception) {
                                    null
                                }
                            }
                        })
                        .build()
                    webViewClient = object : WebViewClient() {
                        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                            view.evaluateJavascript(GameNet.SHIM, null)
                        }

                        override fun onPageFinished(view: WebView, url: String?) {
                            view.evaluateJavascript(GameNet.SHIM, null)
                        }

                        override fun shouldInterceptRequest(
                            view: WebView,
                            request: WebResourceRequest,
                        ): WebResourceResponse? {
                            val host = request.url.host
                            if (host == "appassets.androidplatform.net") {
                                return loader.shouldInterceptRequest(request.url)
                            }
                            return null
                        }
                    }
                    loadUrl("https://appassets.androidplatform.net/games/${g.id}-$version/${g.entry}")
                }
            },
        )
        Text(
            "رجوع",
            color = WaslaText,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier
                .padding(12.dp)
                .clip(RoundedCornerShape(20.dp))
                .background(WaslaSurface)
                .clickable { onClose() }
                .padding(horizontal = 16.dp, vertical = 8.dp),
        )
    }
}

private fun mimeFor(name: String): String = when (name.substringAfterLast('.', "").lowercase()) {
    "html", "htm" -> "text/html"
    "js", "mjs" -> "application/javascript"
    "css" -> "text/css"
    "json" -> "application/json"
    "png" -> "image/png"
    "jpg", "jpeg" -> "image/jpeg"
    "webp" -> "image/webp"
    "svg" -> "image/svg+xml"
    "gif" -> "image/gif"
    "mp3" -> "audio/mpeg"
    "ogg" -> "audio/ogg"
    "wav" -> "audio/wav"
    "mp4" -> "video/mp4"
    "glb", "gltf" -> "model/gltf-binary"
    "woff" -> "font/woff"
    "woff2" -> "font/woff2"
    "ttf" -> "font/ttf"
    else -> "application/octet-stream"
}
