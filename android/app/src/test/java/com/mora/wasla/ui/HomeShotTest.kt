package com.mora.wasla.ui

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import com.mora.wasla.Ui
import com.mora.wasla.data.Contact
import com.mora.wasla.data.GroupRow
import org.junit.Ignore
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Renders the home screen off-screen and writes a PNG, so the layout can be looked at
 * without a phone. Not a correctness test: it only proves the screen composes and paints.
 */
@Ignore("Off-screen Compose capture needs a working frame loop under Robolectric; kept as the harness for the next run.")
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [33], qualifiers = "w411dp-h891dp-xhdpi")
class HomeShotTest {

    @get:Rule
    val rule = createComposeRule()

    private fun sampleUi() = Ui(
        me = "amr",
        connected = true,
        contacts = listOf(
            Contact("mora", "مورا", 3, "استنى عليا خمس دقايق", System.currentTimeMillis() - 4 * 60_000L, false),
            Contact("bot", "بوت وصلة", 0, "أهلاً بيك في وصلة", System.currentTimeMillis() - 26 * 3600_000L, false),
            Contact("amr", "عمرو", 0, "الصورة وصلت", System.currentTimeMillis() - 30 * 3600_000L, true),
            Contact("sara", "سارة", 0, "تمام يا عمرو", System.currentTimeMillis() - 3 * 24 * 3600_000L, false),
        ),
        groups = listOf(
            GroupRow(1, "أصحاب المدرسة", 12, 5, "مين جاي بكرة؟", System.currentTimeMillis() - 60_000L, false, 0),
            GroupRow(2, "العيلة", 6, 0, null, System.currentTimeMillis() - 2 * 3600_000L, false, 0),
        ),
    )

    private fun shot(name: String) {
        // Robolectric's paused looper never reports idle, so advance the frame clock instead.
        rule.mainClock.advanceTimeByFrame()
        rule.mainClock.advanceTimeByFrame()
        val bmp = rule.onRoot().captureToImage().asAndroidBitmap()
        val out = File(System.getProperty("java.io.tmpdir"), name)
        out.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        println("SHOT " + out.absolutePath + " " + bmp.width + "x" + bmp.height)
    }

    @Test
    fun chatsTab() {
        rule.setContent { WaslaTheme { HomeScreen(sampleUi()) } }
        shot("home-chats.png")
    }

    @Test
    fun groupsTab() {
        rule.setContent { WaslaTheme { HomeScreen(sampleUi()) } }
        rule.onNodeWithText("الجروبات").performClick()
        shot("home-groups.png")
    }

    @Test
    fun accountTab() {
        rule.setContent { WaslaTheme { HomeScreen(sampleUi()) } }
        rule.onNodeWithText("حسابي").performClick()
        shot("home-account.png")
    }
}
