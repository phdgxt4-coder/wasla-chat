package com.mora.wasla.ui

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.mora.wasla.AppViewModel
import java.io.File

/**
 * Checks the published build on launch and offers the newer one. Never a dead end: a failed
 * download or checksum closes the dialog, says so once, and leaves him using the app as it is.
 */
@Composable
fun UpdateGate(vm: AppViewModel) {
    val ui by vm.ui.collectAsStateWithLifecycle()
    val ctx = LocalContext.current

    LaunchedEffect(Unit) { vm.checkUpdate() }

    LaunchedEffect(ui.updateFile) {
        val path = ui.updateFile ?: return@LaunchedEffect
        vm.updateLaunched()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.packageManager.canRequestPackageInstalls()) {
            vm.updateNote("فعّل خيار تثبيت التطبيقات من وصلة، وبعدين جرّب التحديث تاني. التطبيق شغال عادي.")
            try {
                ctx.startActivity(
                    Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            } catch (_: Exception) {
            }
            return@LaunchedEffect
        }
        try {
            val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".updates", File(path))
            ctx.startActivity(
                Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            )
        } catch (e: Exception) {
            vm.updateNote("مش عارف أفتح المثبت. التطبيق شغال عادي وجرب التحديث بعدين.")
        }
    }

    if (!ui.updateReady) return
    AlertDialog(
        onDismissRequest = { vm.dismissUpdate() },
        title = { Text("نسخة جديدة " + ui.updateName) },
        text = { Text(if (ui.updateNotes.isNotBlank()) ui.updateNotes else "فيه نسخة أحدث من وصلة.") },
        confirmButton = {
            TextButton(onClick = { vm.startUpdate() }, enabled = !ui.updateBusy) {
                Text(if (ui.updateBusy) "بننزل..." else "تحديث الآن")
            }
        },
        dismissButton = {
            TextButton(onClick = { vm.dismissUpdate() }) { Text("بعدين") }
        },
    )
}
