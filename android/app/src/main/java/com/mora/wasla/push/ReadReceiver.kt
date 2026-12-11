package com.mora.wasla.push

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat
import com.mora.wasla.data.WaslaRepo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * The "تعليم كمقروء" action on a message notification. It tells the server the chat was read and
 * drops the notification, so a message he has already dealt with does not keep asking for him.
 * It never sends a message: replying opens the chat, because a reply must be encrypted on the
 * device with the conversation key and a background tap is the wrong place to fake that.
 */
class ReadReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val peer = intent.getStringExtra(EXTRA_PEER).orEmpty()
        val id = intent.getIntExtra(EXTRA_ID, -1)
        if (id >= 0) {
            try {
                NotificationManagerCompat.from(context).cancel(id)
            } catch (_: SecurityException) {
            }
        }
        if (peer.isBlank()) return
        WaslaMessagingService.clearCount(context, peer)
        val app = context.applicationContext as? Application ?: return
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val repo = WaslaRepo(app)
                if (repo.unlockFromVault()) repo.api.markRead(peer)
            } catch (_: Exception) {
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val EXTRA_PEER = "peer"
        const val EXTRA_ID = "notif_id"
    }
}
