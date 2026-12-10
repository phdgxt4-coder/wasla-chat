package com.mora.wasla.push

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.mora.wasla.MainActivity
import com.mora.wasla.R

/**
 * Data-only pushes from the server ({t:"msg"|"gmsg"|"call", ...}). The server sends no message
 * text, so the notification body stays generic and the text is only fetched after the app opens
 * and decrypts it. Nothing here reads or logs message content.
 */
class WaslaMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        PushRegistrar.stash(this, token)
    }

    override fun onMessageReceived(msg: RemoteMessage) {
        val d = msg.data
        val kind = d["t"] ?: return
        val sender = d["title"]?.takeIf { it.isNotBlank() } ?: d["u"]?.let { "@$it" } ?: getString(R.string.app_name)
        val body = when (kind) {
            "call" -> getString(R.string.push_call)
            "gmsg" -> getString(R.string.push_group)
            else -> getString(R.string.push_message)
        }
        show(sender, body, d["id"]?.toLongOrNull() ?: 0L, d["u"])
    }

    private fun show(title: String, body: String, id: Long, chat: String?) {
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            mgr.createNotificationChannel(
                NotificationChannel(CHANNEL, getString(R.string.app_name), NotificationManager.IMPORTANCE_HIGH).apply {
                    setShowBadge(false)
                    enableVibration(true)
                }
            )
        }
        val open = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                if (!chat.isNullOrBlank()) putExtra(MainActivity.EXTRA_CHAT, chat)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_wasla)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(open)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        try {
            NotificationManagerCompat.from(this).notify((id % Int.MAX_VALUE).toInt(), n)
        } catch (_: SecurityException) {
        }
    }

    companion object {
        const val CHANNEL = "wasla_messages"
    }
}
