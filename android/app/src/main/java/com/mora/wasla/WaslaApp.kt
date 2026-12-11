package com.mora.wasla

import android.app.Application
import com.mora.wasla.push.WaslaMessagingService

class WaslaApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Opening the app means he is back: the per-chat notification counts start from zero again.
        WaslaMessagingService.clearAllCounts(this)
    }
}
