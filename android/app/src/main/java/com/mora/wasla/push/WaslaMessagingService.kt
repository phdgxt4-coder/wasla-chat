package com.mora.wasla.push

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.mora.wasla.MainActivity
import com.mora.wasla.R

/**
 * Data-only pushes from the server ({t:"msg"|"gmsg"|"call"|"call_end", ...}). The server sends no
 * message text, so a message notification stays generic and the text is only fetched after the app
 * opens and decrypts it. A call push carries the caller name and the call id, which is everything
 * the ringing screen needs: it is posted as a call notification with a ringtone, answer and decline
 * actions, and a full-screen intent, so the phone rings even when the app is closed.
 */
class WaslaMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        PushRegistrar.stash(this, token)
    }

    override fun onMessageReceived(msg: RemoteMessage) {
        val d = msg.data
        val kind = d["t"] ?: return
        when (kind) {
            "call" -> ringCall(d)
            "call_end" -> cancelCall(d["call"])
            else -> {
                val sender = d["title"]?.takeIf { it.isNotBlank() }
                    ?: d["u"]?.let { "@$it" }
                    ?: getString(R.string.app_name)
                val body = if (kind == "gmsg") getString(R.string.push_group) else getString(R.string.push_message)
                show(sender, body, d["id"]?.toLongOrNull() ?: 0L, d["u"])
            }
        }
    }

    // ---------- incoming call ----------

    private fun ringCall(d: Map<String, String>) {
        val callId = d["call"] ?: return
        val peer = d["u"].orEmpty()
        val callerName = d["title"]?.takeIf { it.isNotBlank() } ?: peer.ifBlank { getString(R.string.app_name) }
        val media = if (d["media"] == "video") "video" else "audio"
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        channels(mgr)

        val caller = Person.Builder().setName(callerName).setImportant(true).build()
        val answer = callIntent(callId, peer, media, ACTION_ACCEPT, 1)
        val decline = callIntent(callId, peer, media, ACTION_DECLINE, 2)
        val n = NotificationCompat.Builder(this, CHANNEL_CALLS)
            .setSmallIcon(R.drawable.ic_stat_wasla)
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(caller, decline, answer))
            .addPerson(caller)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setOngoing(true)
            .setAutoCancel(false)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setFullScreenIntent(answer, true)
            .setContentIntent(answer)
            .setTimeoutAfter(CALL_RING_MS)
            .build()
        try {
            NotificationManagerCompat.from(this).notify(callNotifId(callId), n)
        } catch (_: SecurityException) {
        }
    }

    private fun cancelCall(callId: String?) {
        if (callId.isNullOrBlank()) return
        try {
            NotificationManagerCompat.from(this).cancel(callNotifId(callId))
        } catch (_: SecurityException) {
        }
    }

    private fun callIntent(callId: String, peer: String, media: String, action: String, code: Int): PendingIntent {
        val i = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_CALL, callId)
            putExtra(MainActivity.EXTRA_CALL_PEER, peer)
            putExtra(MainActivity.EXTRA_CALL_KIND, media)
            putExtra(MainActivity.EXTRA_CALL_ACTION, action)
        }
        return PendingIntent.getActivity(
            this,
            code,
            i,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    // ---------- message notification ----------

    private fun show(title: String, body: String, id: Long, chat: String?) {
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        channels(mgr)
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

    private fun channels(mgr: NotificationManager) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        mgr.createNotificationChannel(
            NotificationChannel(CHANNEL, getString(R.string.app_name), NotificationManager.IMPORTANCE_HIGH).apply {
                setShowBadge(false)
                enableVibration(true)
            }
        )
        val ring = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        mgr.createNotificationChannel(
            NotificationChannel(CHANNEL_CALLS, getString(R.string.push_call), NotificationManager.IMPORTANCE_HIGH).apply {
                enableVibration(true)
                setSound(
                    ring,
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
    }

    companion object {
        const val CHANNEL = "wasla_messages"
        const val CHANNEL_CALLS = "wasla_calls"
        private const val CALL_RING_MS = 32_000L
        private const val ACTION_ACCEPT = "accept"
        private const val ACTION_DECLINE = "decline"

        /** Same id the service posts and the activity cancels, so a call never rings twice. */
        fun callNotifId(callId: String): Int = 7000 + (callId.hashCode() and 0x0FFF)
    }
}
