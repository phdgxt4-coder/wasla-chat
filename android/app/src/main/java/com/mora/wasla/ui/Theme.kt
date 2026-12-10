package com.mora.wasla.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection

val WaslaBg = Color(0xFF0B141A)
val WaslaSurface = Color(0xFF16232B)
val WaslaBubbleMine = Color(0xFF1F6F5C)
val WaslaBubbleOther = Color(0xFF1E2C34)
val WaslaAccent = Color(0xFF25D366)
val WaslaText = Color(0xFFE9EDEF)
val WaslaMuted = Color(0xFF8AA0AB)

private val colors = darkColorScheme(
    primary = WaslaAccent,
    onPrimary = Color(0xFF06231A),
    background = WaslaBg,
    onBackground = WaslaText,
    surface = WaslaSurface,
    onSurface = WaslaText,
    surfaceVariant = WaslaBubbleOther,
    onSurfaceVariant = WaslaMuted,
)

@Composable
fun WaslaTheme(content: @Composable () -> Unit) {
    // The app speaks Arabic: everything flows right to left, like the website does for Arabic.
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        MaterialTheme(colorScheme = colors, content = content)
    }
}
