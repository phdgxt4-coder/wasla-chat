package com.mora.wasla.data

import android.content.Context
import androidx.core.util.AtomicFile
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.zip.ZipInputStream

/** One game, as the site's games.json describes it. */
data class GameInfo(
    val id: String,
    val name: String,
    val kind: String,
    val online: Boolean,
    val entry: String,
    val size: Long,
    val sha256: String,
    val url: String,
    val icon: String?,
    val cover: String? = null,
)

data class GamesManifest(val version: Int, val games: List<GameInfo>)

/**
 * The games manifest lives at /download/android/games.json. The app keeps the last copy it got so
 * the center still opens with no network, and a game counts as installed only when the marker file
 * for that exact pack version exists.
 */
object GamesManifestReader {
    const val URL = "https://wasla-chat-production.up.railway.app/download/android/games.json"

    private val retired = setOf("foodrush", "food-rush", "food_rush")
    fun isRetired(id: String) = id.lowercase() in retired
    fun isRetiredFile(name: String) = retired.any { id ->
        name.equals("$id.part", true) || Regex("^${Regex.escape(id)}-[0-9]+(?:\\.(?:tmp|part))?$", RegexOption.IGNORE_CASE).matches(name)
    }
    fun firstParty(url: String): Boolean {
        val target = url.toHttpUrlOrNull() ?: return false
        val site = URL.toHttpUrl()
        return target.isHttps && target.host == site.host && target.port == site.port &&
            target.username.isEmpty() && target.password.isEmpty()
    }

    fun parse(text: String): GamesManifest? {
        return try {
            val o = JSONObject(text)
            val arr = o.optJSONArray("games") ?: return null
            val list = ArrayList<GameInfo>()
            for (i in 0 until arr.length()) {
                val g = arr.optJSONObject(i) ?: continue
                val id = g.optString("id", "")
                val url = g.optString("url", "")
                val online = g.optBoolean("online", false)
                if (!id.matches(Regex("[a-z0-9][a-z0-9_-]{0,49}")) || isRetired(id)) continue
                if (!online && (!firstParty(url) || g.optLong("size") <= 0 ||
                            !g.optString("sha256").matches(Regex("[a-fA-F0-9]{64}")))) continue
                list.add(
                    GameInfo(
                        id = id,
                        name = g.optString("name", id),
                        kind = g.optString("kind", "2d"),
                        online = online,
                        entry = g.optString("entry", "index.html"),
                        size = g.optLong("size", 0L),
                        sha256 = g.optString("sha256", "").lowercase(),
                        url = url,
                        icon = g.optString("icon", "").ifEmpty { null },
                        cover = g.optString("cover", "").ifEmpty { null },
                    )
                )
            }
            GamesManifest(o.optInt("version", 0), list)
        } catch (e: Exception) {
            null
        }
    }

    fun fetchRaw(client: OkHttpClient): String? = try {
        val req = Request.Builder().url(URL).header("Accept", "application/json").build()
        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) null else res.body?.string()
        }
    } catch (e: Exception) {
        null
    }
}

class GamesStore(private val ctx: Context) {
    val root = File(ctx.filesDir, "games")
    private val manifestFile = File(root, "manifest.json")

    fun cached(): GamesManifest? = try {
        if (manifestFile.isFile) GamesManifestReader.parse(manifestFile.readText()) else null
    } catch (e: Exception) {
        null
    }

    fun saveRaw(text: String) {
        val atomic = AtomicFile(manifestFile)
        var stream: FileOutputStream? = null
        try {
            val clean = JSONObject(text)
            val raw = clean.getJSONArray("games")
            val keep = org.json.JSONArray()
            for (i in 0 until raw.length()) raw.optJSONObject(i)?.let {
                if (!GamesManifestReader.isRetired(it.optString("id"))) keep.put(it)
            }
            clean.put("games", keep)
            root.mkdirs()
            stream = atomic.startWrite()
            stream.write(clean.toString().toByteArray(Charsets.UTF_8))
            atomic.finishWrite(stream)
        } catch (_: Exception) { stream?.let { atomic.failWrite(it) } }
    }

    fun purgeRetired() {
        root.listFiles()?.filter { GamesManifestReader.isRetiredFile(it.name) }?.forEach { it.deleteRecursively() }
        File(root, ".tmp").listFiles()?.filter { GamesManifestReader.isRetiredFile(it.name) }?.forEach { it.delete() }
        if (manifestFile.isFile) runCatching { saveRaw(manifestFile.readText()) }
    }

    fun dir(id: String, version: Int) = File(root, "$id-$version")

    fun ready(id: String, version: Int) = File(dir(id, version), ".ready").isFile

    fun entry(id: String, version: Int, entry: String) = File(dir(id, version), entry)

    fun part(id: String, version: Int) = File(File(root, ".tmp"), "$id-$version.part")

    fun workName(id: String) = "game-" + id
}

/**
 * Downloads one game pack, resuming where it stopped, checks the sha256 the manifest gave, then
 * unpacks it next to the other games. WorkManager keeps it alive when the screen closes, and a
 * dropped connection comes back as retry with the partial file still on disk.
 */
class GamesDownloadWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val id = inputData.getString("id") ?: return@withContext Result.failure()
        val version = inputData.getInt("version", 0)
        val url = inputData.getString("url") ?: return@withContext Result.failure()
        val sha = inputData.getString("sha256").orEmpty().lowercase()
        val size = inputData.getLong("size", 0L)

        val entry = inputData.getString("entry") ?: return@withContext Result.failure()
        if (!id.matches(Regex("[a-z0-9][a-z0-9_-]{0,49}")) || GamesManifestReader.isRetired(id) ||
            version <= 0 || size <= 0 || !sha.matches(Regex("[a-f0-9]{64}")) || !GamesManifestReader.firstParty(url)) {
            return@withContext Result.failure()
        }
        val store = GamesStore(applicationContext)
        if (store.ready(id, version)) return@withContext Result.success()

        val part = store.part(id, version)
        part.parentFile?.mkdirs()
        var have = if (part.isFile) part.length() else 0L
        if (size > 0 && have > size) {
            part.delete()
            have = 0L
        }

        val client = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .followRedirects(false)
            .build()

        try {
            if (have < size) {
                val builder = Request.Builder().url(url).header("Accept-Encoding", "identity")
                if (have > 0) builder.header("Range", "bytes=$have-")
                client.newCall(builder.build()).execute().use { res ->
                    if (res.code != 200 && res.code != 206) return@withContext Result.retry()
                    val append = res.code == 206
                    if (append && (have <= 0 || res.header("Content-Range") != "bytes $have-${size - 1}/$size")) {
                        part.delete()
                        return@withContext Result.retry()
                    }
                    if (!append) have = 0L
                    val body = res.body ?: return@withContext Result.retry()
                    val total = size
                    var done = have
                    var last = done
                    FileOutputStream(part, append).use { out ->
                        body.byteStream().use { input ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                val n = input.read(buf)
                                if (n <= 0) break
                                if (done + n > size) throw java.io.IOException("pack exceeds expected size")
                                out.write(buf, 0, n)
                                done += n
                                if (done - last >= 512 * 1024) {
                                    last = done
                                    setProgress(workDataOf("bytes" to done, "total" to total))
                                }
                            }
                        }
                    }
                    setProgress(workDataOf("bytes" to done, "total" to total))
                }
            }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: java.io.IOException) {
            return@withContext Result.retry()
        }

        if (part.length() != size) return@withContext Result.retry()
        if (sha256(part) != sha) {
            // a half file from an older pack, or a bad download: start over once, then give up
            part.delete()
            return@withContext if (runAttemptCount < 1) Result.retry() else Result.failure()
        }

        try {
            val tmp = File(store.root, "$id-$version.tmp")
            tmp.deleteRecursively()
            tmp.mkdirs()
            unzip(part, tmp)
            val page = File(tmp, entry).canonicalFile
            check(page.toPath().startsWith(tmp.canonicalFile.toPath()) && page.isFile)
            File(tmp, ".ready").writeText("")
            val dest = store.dir(id, version)
            dest.deleteRecursively()
            if (!tmp.renameTo(dest)) {
                tmp.copyRecursively(dest, overwrite = true)
                tmp.deleteRecursively()
            }
            part.delete()
            Result.success()
        } catch (e: Exception) {
            Result.failure()
        }
    }

    private fun unzip(zip: File, into: File) {
        val rootPath = into.canonicalPath + File.separator
        ZipInputStream(zip.inputStream().buffered()).use { zin ->
            while (true) {
                val e = zin.nextEntry ?: break
                val f = File(into, e.name)
                if (!f.canonicalPath.startsWith(rootPath)) {
                    zin.closeEntry()
                    continue
                }
                if (e.isDirectory) {
                    f.mkdirs()
                } else {
                    f.parentFile?.mkdirs()
                    FileOutputStream(f).use { out -> zin.copyTo(out) }
                }
                zin.closeEntry()
            }
        }
    }

    private fun sha256(f: File): String = try {
        val md = MessageDigest.getInstance("SHA-256")
        f.inputStream().use { input ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        md.digest().joinToString("") { "%02x".format(it) }
    } catch (e: Exception) {
        ""
    }
}
