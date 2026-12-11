package com.mora.wasla.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection

val WaslaBg = Color(0xFF0C0B09)
val WaslaSurface = Color(0xFF17140F)
val WaslaBubbleMine = Color(0xFF3A2E12)
val WaslaBubbleOther = Color(0xFF1E1A14)
val WaslaAccent = Color(0xFFE3B341)
val WaslaText = Color(0xFFF2EDE3)
val WaslaMuted = Color(0xFFA79C86)
val WaslaDivider = Color(0xFF241F17)
val WaslaCard = Color(0xFF14110D)
val WaslaOnAccent = Color(0xFF1A1408)

private val colors = darkColorScheme(
    primary = WaslaAccent,
    onPrimary = WaslaOnAccent,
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
