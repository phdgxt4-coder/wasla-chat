package com.mora.wasla.ui

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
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
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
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
import okhttp3.OkHttpClient
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Request
import org.json.JSONObject

private fun mb(bytes: Long): String {
    if (bytes <= 0) return ""
    val m = bytes / (1024.0 * 1024.0)
    return if (m < 1) "${(bytes + 1023) / 1024} كيلوبايت" else String.format("%.0f ميجا", m)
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
    var wallet by remember { mutableStateOf<GamesWallet?>(null) }

    LaunchedEffect(Unit) {
        val fresh = withContext(Dispatchers.IO) {
            store.purgeRetired()
            val raw = GamesManifestReader.fetchRaw(artClient)
            if (raw != null) {
                GamesManifestReader.parse(raw)?.also { store.saveRaw(raw) }
            } else null
        }
        if (fresh != null) manifest = fresh else offline = true
        loading = false
        wallet = withContext(Dispatchers.IO) {
            try {
                client.newCall(Request.Builder().url(Http.BASE + "/api/games/wallet").build()).execute().use { r ->
                    if (!r.isSuccessful) null else JSONObject(r.body?.string().orEmpty()).let { w ->
                        if (w.optBoolean("ok")) GamesWallet(w.optLong("coins"), w.optInt("level", 1)) else null
                    }
                }
            } catch (_: Exception) { null }
        }
    }

    LaunchedEffect(manifest) {
        val m = manifest ?: return@LaunchedEffect
        val wm = WorkManager.getInstance(ctx)
        while (true) {
            val next = HashMap<String, Float>()
            for (g in m.games.filterNot { it.online }) {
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

            else -> LazyVerticalGrid(
                columns = GridCells.Fixed(2), modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (offline) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        Text(
                            "مفيش نت دلوقتي، دي آخر لعبة عرفناها.",
                            color = WaslaMuted, fontSize = 13.sp,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                        )
                    }
                }
                items(manifest!!.games.filter { !it.online }, key = { it.id }) { g ->
                    GameCard(
                        g = g, wallet = wallet,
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
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        Text(
                            "ألعاب الأونلاين هتظهر هنا لما الجسر يغطي السوكيت.",
                            color = WaslaMuted, fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                        )
                    }
                }
                item(span = { GridItemSpan(maxLineSpan) }) { Box(Modifier.size(24.dp)) }
            }
        }
    }
}

private data class GamesWallet(val coins: Long, val level: Int)

// A public decorative image must never receive the user's Wasla session cookie.
private val artClient = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).build()
@Composable
private fun gameArtwork(url: String?): Bitmap? {
    var image by remember(url) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(url) {
        val u = url?.toHttpUrlOrNull() ?: return@LaunchedEffect
        val site = Http.BASE.toHttpUrlOrNull() ?: return@LaunchedEffect
        if (!u.isHttps || u.host != site.host || u.port != site.port) return@LaunchedEffect
        image = withContext(Dispatchers.IO) {
            try {
                artClient.newCall(Request.Builder().url(u).build()).execute().use { res ->
                    val body = res.body ?: return@use null
                    if (!res.isSuccessful || body.contentLength() !in 1L..750_000L ||
                        body.contentType()?.type != "image") null
                    else body.bytes().let { data -> BitmapFactory.decodeByteArray(data, 0, data.size) }
                }
            } catch (_: Exception) { null }
        }
    }
    return image
}

@Composable
private fun GameCard(g: GameInfo, wallet: GamesWallet?, ready: Boolean, pct: Float?, onOpen: () -> Unit) {
    val downloading = pct != null && !ready
    val cover = gameArtwork(g.cover)
    val icon = gameArtwork(g.icon)
    val shape = RoundedCornerShape(17.dp)
    Box(
        Modifier.fillMaxWidth().aspectRatio(1f).clip(shape)
            .background(Brush.verticalGradient(listOf(Color(0xFF266149), Color(0xFF0F2927))))
            .clickable(enabled = !downloading, onClick = onOpen),
    ) {
        if (cover != null) {
            Box(Modifier.fillMaxSize().background(Color(0xFF050505)))
            Image(cover.asImageBitmap(), null, Modifier.fillMaxWidth().fillMaxHeight(.78f), alignment = Alignment.TopCenter, contentScale = ContentScale.Fit)
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(
                0.20f to Color.Transparent, 0.38f to Color(0x14050505),
                0.61f to Color(0xDB050505), 0.79f to Color(0xFF050505),
            )))
        }
        Column(
            Modifier.fillMaxSize().padding(7.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically),
        ) {
            if (cover == null) {
                Box(Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(Color.White.copy(alpha = .18f)), contentAlignment = Alignment.Center) {
                    if (icon != null) Image(icon.asImageBitmap(), null, Modifier.size(22.dp), contentScale = ContentScale.Fit)
                    else Text(if (g.kind == "3d") "٣D" else "٢D", color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                }
            } else Box(Modifier.size(30.dp))
            Text(g.name, color = Color.White, fontSize = 15.sp, lineHeight = 16.sp, textAlign = TextAlign.Center, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (wallet != null) Text(
                "${wallet.coins} عملة · ليفل ${wallet.level}", color = Color.White, fontSize = 10.sp, lineHeight = 12.sp,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = .17f)).padding(horizontal = 5.dp),
            )
            Text(
                when { ready -> "العب"; downloading -> "${pct?.toInt() ?: 0}%"; else -> "نزّل · ${mb(g.size)}" },
                color = Color(0xFF142D24), fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1,
                modifier = Modifier.clip(RoundedCornerShape(16.dp)).background(Color(0xFFF5FEF7)).padding(horizontal = 9.dp, vertical = 2.dp),
            )
            if (downloading) LinearProgressIndicator(
                progress = { ((pct ?: 0f) / 100f).coerceIn(0f, 1f) },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp), color = WaslaAccent, trackColor = WaslaDivider,
            )
        }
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
                    val appAssetOrigin = "https://appassets.androidplatform.net"
                    val gameRoot = store.dir(g.id, version).canonicalFile
                    settings.blockNetworkLoads = true
                    addJavascriptInterface(GameNet(c, this), "WaslaNet")
                    val startScript = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
                    if (startScript) WebViewCompat.addDocumentStartJavaScript(this, GameNet.SHIM, setOf(appAssetOrigin))
                    val loader = WebViewAssetLoader.Builder()
                        .addPathHandler("/games/${g.id}-$version/", object : WebViewAssetLoader.PathHandler {
                            override fun handle(path: String): WebResourceResponse? {
                                return try {
                                    val f = File(gameRoot, path.removePrefix("/")).canonicalFile
                                    if (!f.isFile || !f.toPath().startsWith(gameRoot.toPath())) null
                                    else WebResourceResponse(
                                        mimeFor(f.name), null, 200, "OK",
                                        mapOf("Cache-Control" to "no-store", "Content-Security-Policy" to
                                            "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-src 'none'; form-action 'none'"),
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
                            if (!startScript && url?.startsWith("$appAssetOrigin/games/${g.id}-$version/") == true) view.evaluateJavascript(GameNet.SHIM, null)
                        }

                        override fun onPageFinished(view: WebView, url: String?) {
                            if (!startScript && url?.startsWith("$appAssetOrigin/games/${g.id}-$version/") == true) view.evaluateJavascript(GameNet.SHIM, null)
                        }

                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

                        override fun shouldInterceptRequest(
                            view: WebView,
                            request: WebResourceRequest,
                        ): WebResourceResponse? {
                            if (request.url.scheme == "https" && request.url.host == "appassets.androidplatform.net") {
                                loader.shouldInterceptRequest(request.url)?.let { return it }
                            }
                            return WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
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
