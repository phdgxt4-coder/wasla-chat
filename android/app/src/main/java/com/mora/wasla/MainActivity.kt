package com.mora.wasla

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.mora.wasla.push.WaslaMessagingService
import com.mora.wasla.ui.AppRoot
import com.mora.wasla.ui.WaslaTheme

class MainActivity : ComponentActivity() {

    // Owned here, not inside the composition, so a tapped notification can reach it immediately.
    private val vm: AppViewModel by viewModels()

    // Android 13+ needs a runtime grant before any notification can show, and the mic needs one
    // before a voice note. Asked on first launch; the app still works if he says no.
    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            askNotify.launch(Manifest.permission.RECORD_AUDIO)   // voice notes
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        setContent {
            WaslaTheme {
                AppRoot(vm)
            }
        }
        fromIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        fromIntent(intent)
    }

    /**
     * A call notification opened the app. The screen is woken and shown over the lock screen so the
     * ringing call is in front of him, and the notification is cleared because the app owns it now.
     */
    private fun fromIntent(intent: Intent?) {
        // A wasla link opened the app: https://<site>/?u=<username> means "show that chat".
        val link = try { intent?.data?.getQueryParameter("u")?.trim().orEmpty() } catch (_: Exception) { "" }
        if (link.isNotEmpty() && intent != null) {
            intent.data = null   // handled: a rotation or a second intent must not reopen it
            vm.openFromLink(link)
        }
        val callId = intent?.getStringExtra(EXTRA_CALL) ?: return
        val action = intent.getStringExtra(EXTRA_CALL_ACTION).orEmpty()
        val peer = intent.getStringExtra(EXTRA_CALL_PEER).orEmpty()
        val kind = intent.getStringExtra(EXTRA_CALL_KIND) ?: "audio"
        intent.removeExtra(EXTRA_CALL)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        try {
            NotificationManagerCompat.from(this).cancel(WaslaMessagingService.callNotifId(callId))
        } catch (_: SecurityException) {
        }
        vm.callFromPush(callId, peer, kind, action)
    }

    companion object {
        const val EXTRA_CHAT = "wasla_chat"
        const val EXTRA_CALL = "wasla_call"
        const val EXTRA_CALL_PEER = "wasla_call_peer"
        const val EXTRA_CALL_KIND = "wasla_call_kind"
        const val EXTRA_CALL_ACTION = "wasla_call_action"
    }
}
