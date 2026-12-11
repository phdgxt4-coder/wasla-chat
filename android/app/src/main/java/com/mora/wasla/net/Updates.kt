package com.mora.wasla.net

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * The site publishes the native build at /download/android/version.json and the file at
 * /download/android/wasla-native.apk. The app reads the manifest, and when the published versionCode
 * is higher than its own it downloads the APK, checks the published sha256, and hands the file to
 * Android's installer. Android always shows its own confirm dialog; nothing installs silently.
 */
object Updates {

    const val MANIFEST_URL = "https://wasla-chat-production.up.railway.app/download/android/version.json"

    data class Info(
        val versionCode: Long,
        val versionName: String,
        val apkUrl: String,
        val sha256: String,
        val changelog: String,
    )

    @Suppress("DEPRECATION")
    fun installedVersionCode(ctx: Context): Long = try {
        val pi = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        if (android.os.Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()
    } catch (e: Exception) {
        0L
    }

    fun fetch(manifestUrl: String): Info? = try {
        val c = (URL(manifestUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 8000
            readTimeout = 8000
            setRequestProperty("Cache-Control", "no-cache")
        }
        val txt = c.inputStream.bufferedReader().use { it.readText() }
        c.disconnect()
        val o = JSONObject(txt)
        Info(
            versionCode = o.optLong("versionCode"),
            versionName = o.optString("versionName"),
            apkUrl = o.optString("apkUrl"),
            sha256 = o.optString("sha256").lowercase(),
            changelog = o.optString("changelog"),
        )
    } catch (e: Exception) {
        null
    }

    /** Returns the downloaded file only when it matches the published checksum. */
    fun download(ctx: Context, info: Info): File? = try {
        val dir = File(ctx.cacheDir, "updates").apply { mkdirs() }
        val out = File(dir, "wasla-${info.versionCode}.apk")
        if (out.exists()) out.delete()
        val c = (URL(info.apkUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15000
            readTimeout = 180000
        }
        c.inputStream.use { input -> out.outputStream().use { input.copyTo(it) } }
        c.disconnect()
        val md = MessageDigest.getInstance("SHA-256")
        out.inputStream().use { s ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = s.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        val hex = md.digest().joinToString("") { "%02x".format(it) }
        if (info.sha256.isNotBlank() && hex != info.sha256) {
            out.delete()
            null
        } else {
            out
        }
    } catch (e: Exception) {
        null
    }
}
