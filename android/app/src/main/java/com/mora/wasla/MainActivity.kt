package com.mora.wasla

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.activity.compose.setContent
import androidx.core.content.ContextCompat
import com.mora.wasla.ui.AppRoot
import com.mora.wasla.ui.WaslaTheme

class MainActivity : ComponentActivity() {

    // Created here rather than inside the composition so onStart and a push intent can reach it
    // before the first frame is drawn.
    private val vm: AppViewModel by viewModels()

    // Android 13+ needs a runtime grant before any notification can show. Asked once, on first
    // launch; if he says no, the app still works and messages still arrive while it is open.
    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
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
        pushTarget(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pushTarget(intent)
    }

    // Coming back from the background: re-check the socket and the open chat instead of trusting
    // whatever was on screen when he left.
    override fun onStart() {
        super.onStart()
        vm.onForeground()
    }

    /** A tapped notification carries the sender, so the app opens on that chat. */
    private fun pushTarget(intent: Intent?) {
        val chat = intent?.getStringExtra(EXTRA_CHAT) ?: return
        intent.removeExtra(EXTRA_CHAT)
        vm.deepLink(chat)
    }

    companion object {
        const val EXTRA_CHAT = "wasla_chat"
    }
}
