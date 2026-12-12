package com.mora.wasla.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mora.wasla.data.Contact
import com.mora.wasla.data.GroupRow
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/* ---------------------------------------------------------------------------
 * The home screen: chat list, groups, account. Telegram/WhatsApp shape:
 * one list of conversations as the first thing you see, a bottom bar for the
 * other two places, search in the header, and a compose button for a new chat.
 * ------------------------------------------------------------------------- */

private val avatarPalette = listOf(
    Color(0xFF2A6F97) to Color(0xFF61A5C2),
    Color(0xFF6A4C93) to Color(0xFFB08BE0),
    Color(0xFFB5652A) to Color(0xFFE0A458),
    Color(0xFF2D6A4F) to Color(0xFF74C69D),
    Color(0xFF9B2226) to Color(0xFFE07A5F),
    Color(0xFF3A0CA3) to Color(0xFF4361EE),
    Color(0xFF6D4C41) to Color(0xFFA1887F),
    Color(0xFF00695C) to Color(0xFF4DB6AC),
)

private fun paletteFor(key: String): Pair<Color, Color> {
    var h = 7
    for (ch in key) h = h * 31 + ch.code
    return avatarPalette[Math.floorMod(h, avatarPalette.size)]
}

/** Round avatar with the first letter on a colour that stays the same for that name. */
@Composable
fun Avatar(name: String, key: String, size: Dp = 52.dp) {
    val (a, b) = paletteFor(key.ifEmpty { name })
    Box(
        Modifier.size(size).clip(CircleShape).background(Brush.linearGradient(listOf(a, b))),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            name.trim().take(1).uppercase(),
            color = Color.White,
            fontSize = (size.value * 0.38f).sp,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

private fun sameDay(a: Calendar, b: Calendar): Boolean =
    a.get(Calendar.YEAR) == b.get(Calendar.YEAR) &&
        a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR)

/** WhatsApp-style row time: clock for today, "امبارح", weekday this week, date after that. */
fun rowTime(ts: Long, now: Long = System.currentTimeMillis()): String {
    if (ts <= 0L) return ""
    val d = Calendar.getInstance().apply { timeInMillis = ts }
    val t = Calendar.getInstance().apply { timeInMillis = now }
    if (sameDay(d, t)) return SimpleDateFormat("HH:mm", Locale.US).format(Date(ts))
    val yesterday = Calendar.getInstance().apply { timeInMillis = now; add(Calendar.DAY_OF_YEAR, -1) }
    if (sameDay(d, yesterday)) return "امبارح"
    if (now - ts < 6L * 24 * 3600 * 1000) {
        val names = arrayOf("الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت")
        return names[d.get(Calendar.DAY_OF_WEEK) - 1]
    }
    return SimpleDateFormat("dd/MM/yy", Locale.US).format(Date(ts))
}

/** A chat bubble outline for the bottom bar, drawn so it needs no icon font. */
@Composable
private fun ChatGlyph(tint: Color, size: Dp = 24.dp) {
    Canvas(Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val body = Path().apply {
            addRoundRect(
                androidx.compose.ui.geometry.RoundRect(
                    left = w * 0.06f, top = h * 0.14f, right = w * 0.94f, bottom = h * 0.76f,
                    radiusX = w * 0.26f, radiusY = h * 0.26f,
                )
            )
        }
        drawPath(body, tint)
        val tail = Path().apply {
            moveTo(w * 0.26f, h * 0.74f)
            lineTo(w * 0.20f, h * 0.96f)
            lineTo(w * 0.50f, h * 0.74f)
            close()
        }
        drawPath(tail, tint)
    }
}

/** Two heads for the groups tab. */
@Composable
private fun GroupGlyph(tint: Color, size: Dp = 24.dp) {
    Canvas(Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        drawCircle(tint, radius = w * 0.16f, center = Offset(w * 0.33f, h * 0.34f))
        drawCircle(tint, radius = w * 0.13f, center = Offset(w * 0.70f, h * 0.40f))
        drawRoundRect(
            color = tint,
            topLeft = Offset(w * 0.10f, h * 0.58f),
            size = Size(w * 0.46f, h * 0.30f),
            cornerRadius = CornerRadius(w * 0.18f, h * 0.18f),
        )
        drawRoundRect(
            color = tint,
            topLeft = Offset(w * 0.52f, h * 0.62f),
            size = Size(w * 0.36f, h * 0.26f),
            cornerRadius = CornerRadius(w * 0.15f, h * 0.15f),
        )
    }
}

@Composable
private fun PersonGlyph(tint: Color, size: Dp = 24.dp) {
    Canvas(Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        drawCircle(tint, radius = w * 0.20f, center = Offset(w * 0.5f, h * 0.32f))
        drawRoundRect(
            color = tint,
            topLeft = Offset(w * 0.20f, h * 0.60f),
            size = Size(w * 0.60f, h * 0.34f),
            cornerRadius = CornerRadius(w * 0.24f, h * 0.24f),
        )
    }
}

/** Everything the home screen can ask for, so the screen itself holds no ViewModel and can be rendered in a test. */
data class HomeActions(
    val openChat: (String) -> Unit = {},
    val openGroup: (Long) -> Unit = {},
    val loadGroups: () -> Unit = {},
    val refresh: () -> Unit = {},
    val signOut: () -> Unit = {},
    val openAdmin: () -> Unit = {},
    val adminLogin: (String) -> Unit = {},
    val adminError: String? = null,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(ui: com.mora.wasla.Ui, a: HomeActions = HomeActions()) {
    var tab by rememberSaveable { mutableStateOf(0) }
    var searchOpen by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var askToken by remember { mutableStateOf(false) }
    var tokenDraft by remember { mutableStateOf("") }
    var menu by remember { mutableStateOf(false) }
    var newChat by remember { mutableStateOf(false) }

    val totalUnread = ui.contacts.sumOf { it.unread } + ui.groups.sumOf { it.unread }

    val contacts = remember(ui.contacts, query) {
        val q = query.trim().lowercase()
        ui.contacts.filter { q.isEmpty() || it.name.lowercase().contains(q) || it.username.lowercase().contains(q) }
    }
    val groups = remember(ui.groups, query) {
        val q = query.trim().lowercase()
        ui.groups
            .filter { q.isEmpty() || it.name.lowercase().contains(q) }
            .sortedWith(compareByDescending<GroupRow> { it.lastTs }.thenBy { it.name })
    }

    Scaffold(
        containerColor = WaslaBg,
        topBar = {
            Column(Modifier.background(WaslaSurface)) {
                Row(
                    Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 10.dp, bottom = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (searchOpen) {
                        Row(
                            Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(WaslaBg)
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(Icons.Filled.Search, null, tint = WaslaMuted, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            BasicTextField(
                                value = query,
                                onValueChange = { query = it },
                                singleLine = true,
                                textStyle = MaterialTheme.typography.bodyMedium.copy(color = WaslaText),
                                cursorBrush = SolidColor(WaslaAccent),
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                keyboardActions = KeyboardActions(onSearch = {}),
                                modifier = Modifier.weight(1f),
                                decorationBox = { inner ->
                                    if (query.isEmpty()) Text("ابحث باسم أو يوزر", color = WaslaMuted, fontSize = 14.sp)
                                    inner()
                                },
                            )
                        }
                        IconButton(onClick = { searchOpen = false; query = "" }) {
                            Icon(Icons.Filled.Close, "قفل البحث", tint = WaslaMuted)
                        }
                    } else {
                        Column(Modifier.weight(1f)) {
                            Text(
                                when (tab) { 1 -> "الجروبات"; 2 -> "حسابي"; 3 -> "الألعاب"; else -> "وصلة" },
                                color = WaslaText, fontSize = 22.sp, fontWeight = FontWeight.Bold,
                            )
                            if (tab != 2) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        Modifier.size(7.dp).clip(CircleShape)
                                            .background(if (ui.connected) WaslaAccent else Color(0xFFE0A458))
                                    )
                                    Spacer(Modifier.width(6.dp))
                                    Text(
                                        if (ui.connected) "متصل" else "بنعيد الاتصال…",
                                        color = WaslaMuted, fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                        if (tab != 2) {
                            IconButton(onClick = { searchOpen = true }) {
                                Icon(Icons.Filled.Search, "بحث", tint = WaslaMuted)
                            }
                        }
                        Box {
                            IconButton(onClick = { menu = true }) {
                                Icon(Icons.Filled.MoreVert, "المزيد", tint = WaslaMuted)
                            }
                            androidx.compose.material3.DropdownMenu(
                                expanded = menu, onDismissRequest = { menu = false },
                                containerColor = WaslaSurface,
                            ) {
                                androidx.compose.material3.DropdownMenuItem(
                                    text = { Text(if (ui.hasAdmin) "لوحة الإدارة" else "دخول لوحة الإدارة") },
                                    onClick = { menu = false; if (ui.hasAdmin) a.openAdmin() else { tokenDraft = ""; askToken = true } },
                                )
                                androidx.compose.material3.DropdownMenuItem(
                                    text = { Text("تحديث القايمة") },
                                    onClick = { menu = false; a.refresh(); a.loadGroups() },
                                )
                                androidx.compose.material3.DropdownMenuItem(
                                    text = { Text("تسجيل الخروج") },
                                    onClick = { menu = false; a.signOut() },
                                )
                            }
                        }
                    }
                }
                HorizontalDivider(color = WaslaDivider)
            }
        },
        bottomBar = {
            NavigationBar(containerColor = WaslaSurface, tonalElevation = 0.dp) {
                NavigationBarItem(
                    selected = tab == 0,
                    onClick = { tab = 0 },
                    colors = navColors(),
                    icon = {
                        BadgedBox(badge = {
                            if (totalUnread > 0) Badge(containerColor = WaslaAccent, contentColor = Color.Black) {
                                Text(if (totalUnread > 99) "٩٩+" else totalUnread.toString())
                            }
                        }) { ChatGlyph(if (tab == 0) WaslaAccent else WaslaMuted) }
                    },
                    label = { Text("الشاتات") },
                )
                NavigationBarItem(
                    selected = tab == 1,
                    onClick = { tab = 1; a.loadGroups() },
                    colors = navColors(),
                    icon = { GroupGlyph(if (tab == 1) WaslaAccent else WaslaMuted) },
                    label = { Text("الجروبات") },
                )
                NavigationBarItem(
                    selected = tab == 2,
                    onClick = { tab = 2 },
                    colors = navColors(),
                    icon = { PersonGlyph(if (tab == 2) WaslaAccent else WaslaMuted) },
                    label = { Text("حسابي") },
                )
                NavigationBarItem(
                    selected = tab == 3,
                    onClick = { tab = 3 },
                    colors = navColors(),
                    icon = { Icon(Icons.Filled.Star, "الألعاب", tint = if (tab == 3) WaslaAccent else WaslaMuted) },
                    label = { Text("الألعاب") },
                )
            }
        },
        floatingActionButton = {
            if (tab == 0) {
                FloatingActionButton(
                    onClick = { newChat = true },
                    containerColor = WaslaAccent,
                    contentColor = WaslaOnAccent,
                ) { Icon(Icons.Filled.Add, "محادثة جديدة") }
            }
        },
    ) { pad ->
        Box(Modifier.fillMaxSize().padding(pad)) {
            when (tab) {
                3 -> GamesTab()
                0 -> LazyColumn(Modifier.fillMaxSize()) {
                    if (contacts.isEmpty()) {
                        item { EmptyState("مفيش شاتات لسه", "ابدأ محادثة من الزرار اللي تحت") }
                    }
                    items(contacts, key = { it.username }) { c ->
                        ChatListRow(c) { a.openChat(c.username) }
                        HorizontalDivider(color = WaslaDivider, thickness = 0.6.dp, modifier = Modifier.padding(start = 78.dp))
                    }
                }
                1 -> LazyColumn(Modifier.fillMaxSize()) {
                    if (groups.isEmpty()) item { EmptyState("مفيش جروبات لسه", "الجروبات اللي انت فيها هتظهر هنا") }
                    items(groups, key = { it.id }) { g ->
                        GroupListRow(g) { a.openGroup(g.id) }
                        HorizontalDivider(color = WaslaDivider, thickness = 0.6.dp, modifier = Modifier.padding(start = 78.dp))
                    }
                }
                else -> AccountTab(ui, a, onAdmin = { if (ui.hasAdmin) a.openAdmin() else { tokenDraft = ""; askToken = true } })
            }
        }
    }

    if (newChat) {
        val sheetState = rememberModalBottomSheetState()
        ModalBottomSheet(
            onDismissRequest = { newChat = false },
            sheetState = sheetState,
            containerColor = WaslaSurface,
        ) {
            NewChatSheet(a.openChat) { newChat = false }
        }
    }

    if (askToken) {
        AlertDialog(
            onDismissRequest = { askToken = false },
            containerColor = WaslaSurface,
            title = { Text("لوحة الإدارة", color = WaslaText) },
            text = {
                Column {
                    Text("الصق رابط الإدارة السري", fontSize = 13.sp, color = WaslaMuted)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = tokenDraft, onValueChange = { tokenDraft = it },
                        singleLine = true, modifier = Modifier.fillMaxWidth(),
                    )
                    a.adminError?.let { Text(it, color = Color(0xFFFF7A7A), fontSize = 12.sp) }
                }
            },
            confirmButton = { TextButton(onClick = { askToken = false; a.adminLogin(tokenDraft) }) { Text("دخول") } },
            dismissButton = { TextButton(onClick = { askToken = false }) { Text("إلغاء") } },
        )
    }
}

@Composable
private fun navColors() = NavigationBarItemDefaults.colors(
    selectedIconColor = WaslaAccent,
    selectedTextColor = WaslaAccent,
    indicatorColor = WaslaBubbleOther,
    unselectedIconColor = WaslaMuted,
    unselectedTextColor = WaslaMuted,
)

@Composable
private fun EmptyState(title: String, hint: String) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 32.dp, vertical = 72.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(76.dp).clip(CircleShape).background(WaslaBubbleOther),
            contentAlignment = Alignment.Center,
        ) { ChatGlyph(WaslaMuted, size = 34.dp) }
        Spacer(Modifier.height(14.dp))
        Text(title, color = WaslaText, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(4.dp))
        Text(hint, color = WaslaMuted, fontSize = 13.sp)
    }
}

@Composable
private fun ChatListRow(c: Contact, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(c.name, c.username)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    c.name, color = WaslaText, fontSize = 16.sp, fontWeight = FontWeight.SemiBold,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
                )
                Text(rowTime(c.lastTs), color = if (c.unread > 0) WaslaAccent else WaslaMuted, fontSize = 12.sp)
            }
            Spacer(Modifier.height(3.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (c.lastMine && !c.lastText.isNullOrEmpty()) {
                    Icon(
                        Icons.Filled.Check, "اتبعتت",
                        tint = if (c.unread > 0) WaslaAccent else WaslaMuted,
                        modifier = Modifier.size(15.dp),
                    )
                    Spacer(Modifier.width(3.dp))
                }
                Text(
                    c.lastText ?: "ابدأ الشات",
                    color = if (c.unread > 0) WaslaText else WaslaMuted,
                    fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (c.unread > 0) {
                    Spacer(Modifier.width(6.dp))
                    UnreadPill(c.unread)
                }
            }
        }
    }
}

@Composable
private fun GroupListRow(g: GroupRow, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(g.name, "g" + g.id)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    g.name, color = WaslaText, fontSize = 16.sp, fontWeight = FontWeight.SemiBold,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f),
                )
                Text(rowTime(g.lastTs), color = if (g.unread > 0) WaslaAccent else WaslaMuted, fontSize = 12.sp)
            }
            Spacer(Modifier.height(3.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    g.lastText ?: (g.members.toString() + " عضو"),
                    color = if (g.unread > 0) WaslaText else WaslaMuted,
                    fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (g.unread > 0) {
                    Spacer(Modifier.width(6.dp))
                    UnreadPill(g.unread)
                }
            }
        }
    }
}

@Composable
private fun UnreadPill(n: Int) {
    Box(
        Modifier.clip(CircleShape).background(WaslaAccent).padding(horizontal = 7.dp, vertical = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(n.toString(), color = WaslaOnAccent, fontSize = 12.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun AccountTab(ui: com.mora.wasla.Ui, a: HomeActions, onAdmin: () -> Unit) {
    val ctx = LocalContext.current
    val version = remember {
        try {
            @Suppress("DEPRECATION")
            ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: ""
        } catch (e: Exception) { "" }
    }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(20.dp), verticalAlignment = Alignment.CenterVertically) {
            Avatar(ui.me.ifEmpty { "؟" }, ui.me, size = 66.dp)
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(ui.me.ifEmpty { "—" }, color = WaslaText, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Text(
                    if (ui.connected) "متصل" else "بنعيد الاتصال…",
                    color = if (ui.connected) WaslaAccent else Color(0xFFE0A458), fontSize = 13.sp,
                )
            }
        }
        HorizontalDivider(color = WaslaDivider)
        AccountRow("تحديث القايمة") { a.refresh(); a.loadGroups() }
        AccountRow("لوحة الإدارة") { onAdmin() }
        AccountRow("تسجيل الخروج", danger = true) { a.signOut() }
        HorizontalDivider(color = WaslaDivider)
        Text(
            "وصلة" + if (version.isNotEmpty()) " · نسخة $version" else "",
            color = WaslaMuted, fontSize = 12.sp, modifier = Modifier.padding(20.dp),
        )
    }
}

@Composable
private fun AccountRow(label: String, danger: Boolean = false, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 20.dp, vertical = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = if (danger) Color(0xFFFF7A7A) else WaslaText, fontSize = 15.sp)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NewChatSheet(openChat: (String) -> Unit, onDone: () -> Unit) {
    var name by remember { mutableStateOf("") }
    Column(Modifier.fillMaxWidth().imePadding().padding(horizontal = 20.dp).padding(bottom = 28.dp)) {
        Text("محادثة جديدة", color = WaslaText, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(4.dp))
        Text("اكتب اسم المستخدم اللي عايز تكلّمه", color = WaslaMuted, fontSize = 13.sp)
        Spacer(Modifier.height(14.dp))
        OutlinedTextField(
            value = name, onValueChange = { name = it },
            singleLine = true,
            placeholder = { Text("@اسم_المستخدم") },
            modifier = Modifier.fillMaxWidth(),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(onGo = {
                val u = name.trim().removePrefix("@")
                if (u.isNotEmpty()) { openChat(u); onDone() }
            }),
        )
        Spacer(Modifier.height(14.dp))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            TextButton(onClick = onDone) { Text("إلغاء", color = WaslaMuted) }
            Spacer(Modifier.width(8.dp))
            TextButton(onClick = {
                val u = name.trim().removePrefix("@")
                if (u.isNotEmpty()) { openChat(u); onDone() }
            }) { Text("افتح", color = WaslaAccent, fontWeight = FontWeight.SemiBold) }
        }
    }
}
