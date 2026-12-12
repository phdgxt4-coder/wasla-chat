package com.mora.wasla.data

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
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
                if (id.isEmpty() || (!online && !url.startsWith("https://"))) continue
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
        try {
            root.mkdirs()
            manifestFile.writeText(text)
        } catch (e: Exception) {
        }
    }

    fun dir(id: String, version: Int) = File(root, "$id-$version")

    fun ready(id: String, version: Int) = File(dir(id, version), ".ready").isFile

    fun entry(id: String, version: Int, entry: String) = File(dir(id, version), entry)

    fun part(id: String) = File(File(root, ".tmp"), "$id.part")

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

        val store = GamesStore(applicationContext)
        if (store.ready(id, version)) return@withContext Result.success()

        val part = store.part(id)
        part.parentFile?.mkdirs()
        var have = if (part.isFile) part.length() else 0L
        if (size > 0 && have > size) {
            part.delete()
            have = 0L
        }

        val client = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .build()

        try {
            val builder = Request.Builder().url(url)
            if (have > 0) builder.header("Range", "bytes=$have-")
            client.newCall(builder.build()).execute().use { res ->
                if (res.code != 200 && res.code != 206) return@withContext Result.retry()
                val append = res.code == 206 && have > 0
                if (!append) have = 0L
                val body = res.body ?: return@withContext Result.retry()
                val total = if (size > 0) size else have + body.contentLength()
                var done = have
                var last = done
                FileOutputStream(part, append).use { out ->
                    body.byteStream().use { input ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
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
        } catch (e: Exception) {
            return@withContext Result.retry()
        }

        if (sha.isNotEmpty() && sha256(part) != sha) {
            // a half file from an older pack, or a bad download: start over once, then give up
            part.delete()
            return@withContext if (runAttemptCount < 1) Result.retry() else Result.failure()
        }

        try {
            val tmp = File(store.root, "$id-$version.tmp")
            tmp.deleteRecursively()
            tmp.mkdirs()
            unzip(part, tmp)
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
