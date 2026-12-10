package com.mora.wasla.push

import android.content.Context
import com.google.firebase.messaging.FirebaseMessaging
import com.mora.wasla.net.Api
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * Gets the device's FCM token and hands it to the server (POST /api/push/register), which is what
 * lets a closed app still get a push. The token is kept locally so a fresh sign-in can register it
 * without waiting for onNewToken.
 */
object PushRegistrar {
    private const val PREFS = "wasla_push"
    private const val KEY = "token"

    fun stash(ctx: Context, token: String) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, token).apply()
    }

    fun cached(ctx: Context): String? =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)

    private suspend fun token(): String? = suspendCancellableCoroutine { cont ->
        runCatching {
            FirebaseMessaging.getInstance().token
                .addOnSuccessListener { t -> if (cont.isActive) cont.resume(t) }
                .addOnFailureListener { if (cont.isActive) cont.resume(null) }
        }.onFailure { if (cont.isActive) cont.resume(null) }
    }

    /** Best effort: a device without push still works, so a failure here never blocks sign-in. */
    suspend fun register(ctx: Context, api: Api) {
        val t = token() ?: cached(ctx) ?: return
        stash(ctx, t)
        runCatching { api.registerPush(t, "android") }
    }

    suspend fun unregister(ctx: Context, api: Api) {
        val t = cached(ctx) ?: return
        runCatching { api.unregisterPush(t) }
    }
}
