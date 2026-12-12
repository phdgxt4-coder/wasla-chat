package com.mora.wasla.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.widget.VideoView
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.mora.wasla.AppViewModel
import com.mora.wasla.CallPhase
import com.mora.wasla.Screen
import com.mora.wasla.data.Contact
import com.mora.wasla.data.Msg
import com.mora.wasla.net.Http
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URL
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.SmallFloatingActionButton

@Composable
fun AppRoot(vm: AppViewModel) {
    val ui by vm.ui.collectAsStateWithLifecycle()
    // The system back gesture used to close the whole app from any screen, including the admin
    // panel and an open chat. Now it walks back one step at a time, like every other Android app.
    BackHandler(
        enabled = ui.callPhase == CallPhase.None && (
            ui.sheet != null || ui.forwarding != null || ui.editing != null || ui.replyTo != null ||
                ui.screen == Screen.Chat || ui.screen == Screen.GroupChat || ui.screen == Screen.Admin
            ),
    ) {
        when {
            ui.sheet != null || ui.forwarding != null -> vm.closeSheet()
            ui.editing != null || ui.replyTo != null -> vm.cancelComposeMode()
            ui.screen == Screen.Chat -> vm.backToList()
            ui.screen == Screen.GroupChat -> vm.backFromGroup()
            ui.screen == Screen.Admin -> vm.closeAdmin()
        }
    }
    Surface(color = WaslaBg, modifier = Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize()) {
            when (ui.screen) {
                Screen.Boot -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = WaslaAccent)
                }
                Screen.Login -> LoginScreen(vm, ui.busy, ui.error)
                Screen.Gate -> GateScreen(vm, ui.gate, ui.error)
                Screen.List -> HomeScreen(ui, HomeActions(
                    openChat = vm::openChat,
                    openGroup = vm::openGroup,
                    loadGroups = vm::loadGroups,
                    refresh = vm::refresh,
                    signOut = vm::signOut,
                    openAdmin = vm::openAdmin,
                    adminLogin = vm::adminLogin,
                    adminError = ui.adminError,
                ))
                Screen.GroupChat -> GroupChatScreen(vm, ui)
                Screen.Chat -> ChatScreen(vm, ui)
                Screen.Admin -> AdminScreen(vm, ui)
            }
            if (ui.callPhase != CallPhase.None) CallScreen(vm, ui)
            UpdateGate(vm)
        }
    }
}

@Composable
private fun LoginScreen(vm: AppViewModel, busy: Boolean, error: String?) {
    var username by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var signup by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text("وصلة", fontSize = 40.sp, fontWeight = FontWeight.Bold, color = WaslaAccent)
        Text("كل ناسك في مكان واحد", color = WaslaMuted)
        Spacer(Modifier.height(28.dp))
        OutlinedTextField(
            value = username, onValueChange = { username = it },
            label = { Text("اسم المستخدم") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Next),
            modifier = Modifier.fillMaxWidth(),
        )
        if (signup) {
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = name, onValueChange = { name = it },
                label = { Text("اسمك اللي هيظهر") }, singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Spacer(Modifier.height(10.dp))
        OutlinedTextField(
            value = password, onValueChange = { password = it },
            label = { Text("الباسورد") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
            modifier = Modifier.fillMaxWidth(),
        )
        if (error != null && error.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            Text(error, color = Color(0xFFFF7A7A))
        }
        Spacer(Modifier.height(18.dp))
        Button(
            onClick = { if (signup) vm.createAccount(username, name, password) else vm.login(username, password) },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth().height(50.dp),
        ) {
            if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.Black, strokeWidth = 2.dp)
            else Text(if (signup) "اعمل حساب" else "دخول", fontSize = 17.sp)
        }
        Spacer(Modifier.height(8.dp))
        TextButton(onClick = { signup = !signup }, modifier = Modifier.fillMaxWidth()) {
            Text(if (signup) "عندي حساب بالفعل" else "معندكش حساب؟ اعمل واحد", color = WaslaMuted)
        }
        Text(
            "رسايلك مشفّرة من موبايلك، والسيرفر مش بيقدر يقراها.",
            color = WaslaMuted, fontSize = 12.sp, modifier = Modifier.padding(top = 18.dp),
        )
    }
}

/** The 21 second greeting the server will not let the account past without. */
@Composable
private fun GateScreen(vm: AppViewModel, gate: JSONObject?, error: String?) {
    if (gate == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = WaslaAccent) }
        return
    }
    val id = gate.optLong("id")
    val scene = gate.optInt("scene", 0)
    val title = gate.optString("title").ifEmpty { "دي تحية لعمك مورا" }
    val durMs = gate.optLong("durMs", 21_000L)

    var ready by remember { mutableStateOf(false) }
    var playing by remember { mutableStateOf(false) }
    var pos by remember { mutableLongStateOf(0L) }
    var done by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }

    val player = remember {
        MediaPlayer().apply {
            setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            )
        }
    }

    DisposableEffect(Unit) {
        try {
            player.setDataSource(Http.BASE + "/greeting.mp3")
            player.setOnPreparedListener { ready = true }
            player.setOnErrorListener { _, _, _ -> failure = "التحية مش راضية تشتغل، جرب تاني"; true }
            player.prepareAsync()
        } catch (e: Exception) {
            failure = "التحية مش راضية تشتغل، جرب تاني"
        }
        onDispose {
            try { if (player.isPlaying) player.pause() } catch (e: Exception) { }
            if (!done) vm.gatePause(id)
            player.release()
        }
    }

    LaunchedEffect(playing, done) {
        while (playing && !done) {
            pos = try { player.currentPosition.toLong() } catch (e: Exception) { pos }
            if (pos >= durMs - 200) {
                done = true
                playing = false
                vm.gateComplete(id, pos, durMs)
            }
            delay(150)
        }
    }

    Box(Modifier.fillMaxSize()) {
        // Scene 0 is a clip, the rest are stills; muted either way, the audio is the greeting itself.
        if (scene == 0) {
            AndroidView(
                factory = { ctx ->
                    VideoView(ctx).apply {
                        setVideoURI(Uri.parse(Http.BASE + "/gate/scene0.mp4"))
                        setOnPreparedListener { mp -> mp.isLooping = true; mp.setVolume(0f, 0f); start() }
                    }
                },
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            val bmp = rememberRemoteBitmap(Http.BASE + "/gate/scene" + scene + ".jpg")
            if (bmp != null) {
                Image(bitmap = bmp.asImageBitmap(), contentDescription = null, modifier = Modifier.fillMaxSize())
            }
        }
        Box(Modifier.fillMaxSize().background(Color(0xAA000000)))
        Column(
            modifier = Modifier.fillMaxSize().padding(28.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(title, fontSize = 30.sp, fontWeight = FontWeight.Bold, color = WaslaAccent)
            Spacer(Modifier.height(20.dp))
            if (!done) {
                LinearProgressIndicator(
                    progress = { (pos.toFloat() / durMs.toFloat()).coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth().height(6.dp),
                    color = WaslaAccent,
                )
                Spacer(Modifier.height(20.dp))
                if (!playing) {
                    Button(
                        onClick = {
                            if (ready) {
                                player.start()
                                playing = true
                                vm.gateStart(id)
                            }
                        },
                        enabled = ready,
                    ) { Text(if (ready) "شغّل التحية" else "بنجهّز…", fontSize = 17.sp) }
                } else {
                    Text("اسمعها للآخر…", color = WaslaText)
                }
            } else {
                Text("تمام، اتفضل", color = WaslaText)
                Spacer(Modifier.height(10.dp))
                CircularProgressIndicator(color = WaslaAccent, modifier = Modifier.size(24.dp))
            }
            if (failure != null) {
                Spacer(Modifier.height(14.dp))
                Text(failure!!, color = Color(0xFFFF7A7A))
            }
            if (error != null && error.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                Text(error, color = Color(0xFFFF7A7A))
            }
        }
    }
}

@Composable
private fun rememberRemoteBitmap(url: String): Bitmap? {
    var bmp by remember(url) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(url) {
        bmp = withContext(Dispatchers.IO) {
            try { URL(url).openStream().use { BitmapFactory.decodeStream(it) } } catch (e: Exception) { null }
        }
    }
    return bmp
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
private fun ListScreen(vm: AppViewModel, ui: com.mora.wasla.Ui) {
    var tab by remember { mutableStateOf(0) }
    var askToken by remember { mutableStateOf(false) }
    var tokenDraft by remember { mutableStateOf("") }
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column(
                        Modifier.combinedClickable(onClick = {}, onLongClick = { tokenDraft = ""; askToken = true }),
                    ) {
                        Text("وصلة", fontWeight = FontWeight.Bold)
                        Text(if (ui.connected) "متصل" else "بنعيد الاتصال…", fontSize = 12.sp, color = WaslaMuted)
                    }
                },
                actions = {
                    if (ui.hasAdmin) TextButton(onClick = { vm.openAdmin() }) { Text("\u2699", color = WaslaMuted) }
                    TextButton(onClick = { vm.signOut() }) { Text("خروج", color = WaslaMuted) }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = WaslaSurface, titleContentColor = WaslaText),
            )
        },
    ) { pad ->
        Column(Modifier.fillMaxSize().padding(pad)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)) {
                TextButton(onClick = { tab = 0 }) {
                    Text(
                        "الشاتات",
                        color = if (tab == 0) WaslaText else WaslaMuted,
                        fontWeight = if (tab == 0) FontWeight.Bold else FontWeight.Normal,
                    )
                }
                Spacer(Modifier.width(8.dp))
                TextButton(onClick = { tab = 1; vm.loadGroups() }) {
                    Text(
                        "الجروبات" + if (ui.groups.isNotEmpty()) " (" + ui.groups.size + ")" else "",
                        color = if (tab == 1) WaslaText else WaslaMuted,
                        fontWeight = if (tab == 1) FontWeight.Bold else FontWeight.Normal,
                    )
                }
            }
            HorizontalDivider(color = WaslaBubbleOther)
            if (tab == 0) {
                LazyColumn(Modifier.fillMaxSize()) {
                    items(ui.contacts, key = { it.username }) { c -> ContactRow(c) { vm.openChat(c.username) } }
                    if (ui.contacts.isEmpty()) {
                        item {
                            Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                                Text("مفيش شاتات لسه", color = WaslaMuted)
                            }
                        }
                    }
                }
            } else {
                LazyColumn(Modifier.fillMaxSize()) {
                    items(ui.groups, key = { it.id }) { g -> GroupRowItem(g) { vm.openGroup(g.id) } }
                    if (ui.groups.isEmpty()) {
                        item {
                            Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                                Text("مفيش جروبات لسه", color = WaslaMuted)
                            }
                        }
                    }
                }
            }
        }
    }

    // The panel's path is a secret the server keeps; the owner types it here once and it stays on the phone.
    if (askToken) {
        AlertDialog(
            onDismissRequest = { askToken = false },
            title = { Text("لوحة الإدارة") },
            text = {
                Column {
                    Text("الصق رابط الإدارة السري", fontSize = 13.sp, color = WaslaMuted)
                    OutlinedTextField(
                        value = tokenDraft, onValueChange = { tokenDraft = it },
                        singleLine = true, modifier = Modifier.fillMaxWidth(),
                    )
                    if (ui.adminError != null) Text(ui.adminError, color = Color(0xFFFF7A7A), fontSize = 12.sp)
                }
            },
            confirmButton = {
                TextButton(onClick = { askToken = false; vm.adminLogin(tokenDraft) }) { Text("دخول") }
            },
            dismissButton = {
                TextButton(onClick = { askToken = false }) { Text("إلغاء") }
            },
        )
    }
}

@Composable
private fun GroupRowItem(g: com.mora.wasla.data.GroupRow, onClick: () -> Unit) {
    Column {
        Row(
            modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.size(48.dp).clip(CircleShape).background(WaslaBubbleMine),
                contentAlignment = Alignment.Center,
            ) { Text(g.name.take(1), color = WaslaText, fontWeight = FontWeight.Bold) }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(g.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    (g.lastText ?: "جروب جديد") + " · " + g.members + " أعضاء",
                    color = WaslaMuted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
            if (g.unread > 0) {
                Box(Modifier.clip(CircleShape).background(WaslaAccent).padding(horizontal = 7.dp, vertical = 2.dp)) {
                    Text(g.unread.toString(), color = Color.Black, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        HorizontalDivider(color = Color(0xFF16232B))
    }
}

@Composable
private fun ContactRow(c: Contact, onClick: () -> Unit) {
    Column {
        Row(
            modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.size(48.dp).clip(CircleShape).background(WaslaBubbleMine),
                contentAlignment = Alignment.Center,
            ) { Text(c.name.take(1), color = WaslaText, fontWeight = FontWeight.Bold) }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(c.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    (if (c.lastMine) "انت: " else "") + (c.lastText ?: "ابدأ الشات"),
                    color = WaslaMuted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
            if (c.unread > 0) {
                Box(Modifier.clip(CircleShape).background(WaslaAccent).padding(horizontal = 7.dp, vertical = 2.dp)) {
                    Text(c.unread.toString(), color = Color.Black, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        HorizontalDivider(color = Color(0xFF1B2A33))
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
private fun ChatScreen(vm: AppViewModel, ui: com.mora.wasla.Ui) {
    var draft by remember { mutableStateOf("") }
    val state = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    var timerMenu by remember { mutableStateOf(false) }

    LaunchedEffect(ui.editing?.id) { ui.editing?.let { draft = it.text } }
    LaunchedEffect(ui.messages.size) {
        if (ui.messages.isNotEmpty()) state.animateScrollToItem(ui.messages.lastIndex)
    }

    // Day separators and "these two came from the same person a moment apart" grouping.
    val rows = remember(ui.messages) {
        val out = ArrayList<ChatRow>(ui.messages.size + 8)
        var lastDay = ""
        var prev: Msg? = null
        for (m in ui.messages) {
            val day = dayKey(m.ts)
            if (day != lastDay) { out.add(ChatRow.Day(dayLabel(m.ts))); lastDay = day; prev = null }
            val grouped = prev != null && prev.mine == m.mine && prev.kind == m.kind &&
                prev.replyText == null && m.replyText == null && m.ts - prev.ts < 4 * 60_000L
            out.add(ChatRow.Line(m, grouped))
            prev = m
        }
        out
    }

    Scaffold(
        containerColor = WaslaBg,
        topBar = {
            Row(
                Modifier.fillMaxWidth().background(WaslaSurface).padding(start = 2.dp, end = 2.dp, top = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { vm.backToList() }) {
                    Icon(Icons.Filled.ArrowBack, "رجوع", tint = WaslaText)
                }
                Avatar(ui.chatName, ui.chat ?: ui.chatName, size = 40.dp)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        ui.chatName, color = WaslaText, fontSize = 17.sp, fontWeight = FontWeight.SemiBold,
                        maxLines = 1, overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        when {
                            ui.timer >= 604800 -> "الرسايل بتتمسح بعد ٧ أيام"
                            ui.timer > 0 -> "الرسايل بتتمسح بعد ٢٤ ساعة"
                            else -> "مشفّر من طرف لطرف"
                        },
                        color = WaslaMuted, fontSize = 12.sp, maxLines = 1,
                    )
                }
                IconButton(onClick = { ui.chat?.let { vm.startCall(it) } }) {
                    Icon(Icons.Filled.Call, "مكالمة", tint = WaslaAccent)
                }
                Box {
                    IconButton(onClick = { timerMenu = true }) { Icon(Icons.Filled.MoreVert, "المزيد", tint = WaslaMuted) }
                    DropdownMenu(expanded = timerMenu, onDismissRequest = { timerMenu = false }) {
                        DropdownMenuItem(text = { Text("الرسايل تفضل") }, onClick = { timerMenu = false; vm.setTimer(0) })
                        DropdownMenuItem(text = { Text("تتمسح بعد ٢٤ ساعة") }, onClick = { timerMenu = false; vm.setTimer(86400) })
                        DropdownMenuItem(text = { Text("تتمسح بعد ٧ أيام") }, onClick = { timerMenu = false; vm.setTimer(604800) })
                    }
                }
            }
            HorizontalDivider(color = WaslaDivider, thickness = 0.6.dp)
        },
        bottomBar = {
            Column(Modifier.fillMaxWidth().background(WaslaSurface).imePadding()) {
                ui.pinned?.let { p ->
                    Row(
                        Modifier.fillMaxWidth().background(WaslaBubbleOther).padding(horizontal = 14.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("\uD83D\uDCCC", fontSize = 12.sp)
                        Spacer(Modifier.width(8.dp))
                        Text(p, fontSize = 12.sp, color = WaslaMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                if (ui.replyTo != null || ui.editing != null) {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.width(3.dp).height(34.dp).clip(RoundedCornerShape(2.dp)).background(WaslaAccent))
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                if (ui.editing != null) "بتعدّل الرسالة" else "رد على",
                                fontSize = 11.sp, color = WaslaAccent, fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                (ui.editing ?: ui.replyTo)?.text ?: "",
                                fontSize = 12.sp, color = WaslaMuted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                        }
                        IconButton(onClick = { vm.cancelComposeMode() }) {
                            Icon(Icons.Filled.Close, "إلغاء", tint = WaslaMuted, modifier = Modifier.size(18.dp))
                        }
                    }
                }
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.Bottom,
                ) {
                    AttachButtons(
                        onPhoto = { bytes -> vm.sendPhoto(bytes, "image/jpeg") },
                        onVoice = { bytes, dur -> vm.sendVoice(bytes, "audio/mp4", dur) },
                    )
                    Spacer(Modifier.width(4.dp))
                    Box(
                        Modifier.weight(1f).clip(RoundedCornerShape(22.dp)).background(WaslaBubbleOther)
                            .padding(horizontal = 14.dp, vertical = 11.dp),
                    ) {
                        BasicTextField(
                            value = draft,
                            onValueChange = { draft = it },
                            textStyle = MaterialTheme.typography.bodyMedium.copy(color = WaslaText, fontSize = 15.sp),
                            cursorBrush = androidx.compose.ui.graphics.SolidColor(WaslaAccent),
                            maxLines = 5,
                            modifier = Modifier.fillMaxWidth(),
                            decorationBox = { inner ->
                                if (draft.isEmpty()) Text("اكتب رسالة", color = WaslaMuted, fontSize = 15.sp)
                                inner()
                            },
                        )
                    }
                    Spacer(Modifier.width(6.dp))
                    val canSend = draft.isNotBlank()
                    Box(
                        Modifier.size(46.dp).clip(CircleShape)
                            .background(if (canSend) WaslaAccent else WaslaBubbleOther),
                        contentAlignment = Alignment.Center,
                    ) {
                        IconButton(
                            onClick = {
                                if (canSend) { val t = draft; draft = ""; vm.send(t) }
                            },
                            enabled = canSend,
                        ) {
                            Icon(
                                Icons.Filled.Send,
                                if (ui.editing != null) "عدّل" else "ابعت",
                                tint = if (canSend) WaslaOnAccent else WaslaMuted,
                            )
                        }
                    }
                }
            }
        },
        floatingActionButton = {
            if (ui.messages.isNotEmpty() && state.firstVisibleItemIndex < ui.messages.size - 5) {
                SmallFloatingActionButton(
                    onClick = { scope.launch { state.animateScrollToItem(ui.messages.lastIndex) } },
                    containerColor = WaslaSurface,
                    contentColor = WaslaMuted,
                ) { Icon(Icons.Filled.KeyboardArrowDown, "آخر الرسايل") }
            }
        },
    ) { pad ->
        Box(
            Modifier.fillMaxSize().padding(pad)
                .background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(WaslaBg, Color(0xFF0E1A20))))
        ) {
            if (ui.loadingChat) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = WaslaAccent)
                }
            } else {
                LazyColumn(
                    state = state,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    items(rows) { row ->
                        when (row) {
                            is ChatRow.Day -> DaySeparator(row.label)
                            is ChatRow.Line -> Bubble(row.m, row.grouped, onLong = { vm.openSheet(row.m) })
                        }
                    }
                }
            }
        }
    }

    val sheetMsg = ui.sheet
    if (sheetMsg != null) {
        MessageSheet(vm, sheetMsg, ui) {
            clipboard.setText(AnnotatedString(sheetMsg.text))
            vm.closeSheet()
        }
    }
}

/** One rendered line of the conversation: a day marker, or a message. */
private sealed interface ChatRow {
    data class Day(val label: String) : ChatRow
    data class Line(val m: Msg, val grouped: Boolean) : ChatRow
}

private fun dayKey(ts: Long): String {
    val c = java.util.Calendar.getInstance().apply { timeInMillis = ts }
    return c.get(java.util.Calendar.YEAR).toString() + "-" + (c.get(java.util.Calendar.DAY_OF_YEAR))
}

private fun dayLabel(ts: Long): String {
    val d = java.util.Calendar.getInstance().apply { timeInMillis = ts }
    val t = java.util.Calendar.getInstance()
    val y = java.util.Calendar.getInstance().apply { add(java.util.Calendar.DAY_OF_YEAR, -1) }
    if (d.get(java.util.Calendar.YEAR) == t.get(java.util.Calendar.YEAR) && d.get(java.util.Calendar.DAY_OF_YEAR) == t.get(java.util.Calendar.DAY_OF_YEAR)) return "اليوم"
    if (d.get(java.util.Calendar.YEAR) == y.get(java.util.Calendar.YEAR) && d.get(java.util.Calendar.DAY_OF_YEAR) == y.get(java.util.Calendar.DAY_OF_YEAR)) return "امبارح"
    return java.text.SimpleDateFormat("d MMMM", java.util.Locale("ar", "EG")).format(java.util.Date(ts))
}

@Composable
private fun DaySeparator(label: String) {
    Box(Modifier.fillMaxWidth().padding(vertical = 10.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.clip(RoundedCornerShape(12.dp)).background(WaslaBubbleOther).padding(horizontal = 12.dp, vertical = 4.dp)) {
            Text(label, color = WaslaMuted, fontSize = 11.sp)
        }
    }
}

/** The camera and mic buttons the direct-message and group composers share. */
@Composable
private fun AttachButtons(onPhoto: (ByteArray) -> Unit, onVoice: (ByteArray, Double) -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var recording by remember { mutableStateOf(false) }
    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var recStart by remember { mutableLongStateOf(0L) }
    var recFile by remember { mutableStateOf<java.io.File?>(null) }

    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val bytes = withContext(Dispatchers.IO) { readScaledJpeg(ctx, uri) }
                if (bytes != null) onPhoto(bytes)
            }
        }
    }

    fun stop() {
        val r = recorder ?: return
        recording = false
        recorder = null
        val dur = ((System.currentTimeMillis() - recStart) / 1000.0)
        try { r.stop() } catch (e: Exception) { }
        r.release()
        val f = recFile
        recFile = null
        if (f != null && f.exists() && dur >= 0.5) {
            scope.launch {
                val bytes = withContext(Dispatchers.IO) { f.readBytes() }
                if (bytes.isNotEmpty()) onVoice(bytes, dur)
                f.delete()
            }
        }
    }

    // Leaving the screen mid-recording gives the mic back instead of holding it.
    DisposableEffect(Unit) {
        onDispose {
            try { recorder?.stop() } catch (e: Exception) { }
            recorder?.release()
            recorder = null
        }
    }

    TextButton(onClick = { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }) {
        Text("\uD83D\uDCF7", fontSize = 20.sp)
    }
    TextButton(onClick = {
        if (recording) { stop(); return@TextButton }
        val f = java.io.File(ctx.cacheDir, "voice-" + System.currentTimeMillis() + ".m4a")
        try {
            recorder = MediaRecorder(ctx).apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioSamplingRate(44100)
                setAudioEncodingBitRate(64000)
                setOutputFile(f.absolutePath)
                prepare()
                start()
            }
            recFile = f
            recStart = System.currentTimeMillis()
            recording = true
        } catch (e: Exception) {
            recorder?.release()
            recorder = null
            recording = false
        }
    }) { Text(if (recording) "\u23F9" else "\uD83C\uDF99", fontSize = 20.sp) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MessageSheet(vm: AppViewModel, m: Msg, ui: com.mora.wasla.Ui, onCopy: () -> Unit) {
    ModalBottomSheet(onDismissRequest = { vm.closeSheet() }, containerColor = WaslaSurface) {
        Column(Modifier.fillMaxWidth().padding(16.dp)) {
            val fwd = ui.forwarding
            if (fwd != null) {
                Text("تحويل لـ", fontWeight = FontWeight.SemiBold, color = WaslaText)
                Spacer(Modifier.height(8.dp))
                LazyColumn(Modifier.heightIn(max = 320.dp)) {
                    items(ui.contacts) { c ->
                        TextButton(onClick = { vm.forwardTo(fwd, c.username) }, modifier = Modifier.fillMaxWidth()) {
                            Text(c.name, color = WaslaText)
                        }
                    }
                }
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                    listOf("\uD83D\uDC4D", "\u2764\uFE0F", "\uD83D\uDE02", "\uD83D\uDE2E", "\uD83D\uDE22", "\uD83D\uDE4F").forEach { e ->
                        TextButton(onClick = { vm.react(m, e) }) { Text(e, fontSize = 20.sp) }
                    }
                }
                HorizontalDivider(color = WaslaBubbleOther)
                if (!m.deleted) {
                    SheetAction("رد") { vm.startReply(m) }
                    SheetAction("نسخ") { onCopy() }
                    SheetAction("تحويل") { vm.startForward(m) }
                    SheetAction(if (ui.pinned != null && ui.pinned == m.text) "شيل التثبيت" else "تثبيت") { vm.pin(m) }
                }
                if (m.mine && !m.deleted && m.kind == "text") SheetAction("تعديل") { vm.startEdit(m) }
                if (!m.deleted) SheetAction("حذف عندي") { vm.deleteForMe(m) }
                if (m.mine && !m.deleted) SheetAction("حذف للجميع") { vm.deleteForAll(m) }
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

@Composable
private fun SheetAction(label: String, onClick: () -> Unit) {
    TextButton(onClick = onClick, modifier = Modifier.fillMaxWidth()) {
        Text(label, color = WaslaText, modifier = Modifier.fillMaxWidth())
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Bubble(m: Msg, grouped: Boolean = false, onLong: () -> Unit) {
    val shape = RoundedCornerShape(
        topStart = 16.dp,
        topEnd = 16.dp,
        bottomEnd = if (m.mine) 4.dp else 16.dp,
        bottomStart = if (m.mine) 16.dp else 4.dp,
    )
    Row(
        Modifier.fillMaxWidth().padding(top = if (grouped) 1.dp else 4.dp, bottom = 1.dp),
        horizontalArrangement = if (m.mine) Arrangement.Start else Arrangement.End,
    ) {
        Box(
            Modifier
                .fillMaxWidth(0.80f)
                .clip(shape)
                .background(if (m.mine) WaslaBubbleMine else WaslaBubbleOther)
                .combinedClickable(onClick = {}, onLongClick = onLong)
                .padding(horizontal = 11.dp, vertical = 7.dp)
        ) {
            Column {
                m.replyText?.let { q ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(Color(0x33000000))
                            .padding(horizontal = 8.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.width(2.5.dp).height(26.dp).clip(RoundedCornerShape(2.dp)).background(WaslaAccent))
                        Spacer(Modifier.width(8.dp))
                        Text(q, fontSize = 11.5.sp, color = WaslaMuted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    Spacer(Modifier.height(5.dp))
                }
                m.fwdFrom?.let {
                    Text("محوّلة من @" + it, fontSize = 11.sp, color = WaslaAccent)
                    Spacer(Modifier.height(2.dp))
                }
                if (m.kind == "photo" && m.localPath != null) {
                    val bmp = remember(m.localPath) { BitmapFactory.decodeFile(m.localPath) }
                    if (bmp != null) {
                        Image(
                            bitmap = bmp.asImageBitmap(),
                            contentDescription = "صورة",
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)),
                            contentScale = ContentScale.FillWidth,
                        )
                    } else Text(m.text, color = WaslaText)
                } else if (m.kind == "voice") {
                    VoiceRow(m.localPath, m.durSec)
                } else if (m.deleted) {
                    Text("اتمسحت", color = WaslaMuted, fontSize = 14.sp, fontStyle = androidx.compose.ui.text.font.FontStyle.Italic)
                } else {
                    Text(m.text, color = WaslaText, fontSize = 15.sp)
                }
                if (m.reactions.isNotEmpty()) {
                    Spacer(Modifier.height(4.dp))
                    Row {
                        m.reactions.forEach { r ->
                            Box(
                                Modifier.clip(RoundedCornerShape(10.dp))
                                    .background(if (r.mine) Color(0x3325D366) else Color(0x22000000))
                                    .padding(horizontal = 7.dp, vertical = 2.dp),
                            ) {
                                Text(r.emoji + if (r.count > 1) " " + r.count else "", fontSize = 11.5.sp)
                            }
                            Spacer(Modifier.width(4.dp))
                        }
                    }
                }
                Spacer(Modifier.height(2.dp))
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = if (m.mine) Arrangement.Start else Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (m.edited) {
                        Text("اتعدّلت", fontSize = 10.sp, color = WaslaMuted)
                        Spacer(Modifier.width(4.dp))
                    }
                    Text(
                        if (m.ts > 0) java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).format(java.util.Date(m.ts)) else "",
                        fontSize = 10.sp, color = WaslaMuted,
                    )
                    if (m.mine) {
                        Spacer(Modifier.width(4.dp))
                        when {
                            m.failed -> Icon(Icons.Filled.Warning, "مش اتبعتت", tint = Color(0xFFFF7A7A), modifier = Modifier.size(13.dp))
                            m.pending -> Text("\uD83D\uDD53", fontSize = 10.sp)
                            else -> Icon(Icons.Filled.Check, "اتبعتت", tint = WaslaMuted, modifier = Modifier.size(14.dp))
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
private fun GroupChatScreen(vm: AppViewModel, ui: com.mora.wasla.Ui) {
    var draft by remember { mutableStateOf("") }
    var sheet by remember { mutableStateOf<com.mora.wasla.data.GroupMsg?>(null) }
    val state = rememberLazyListState()

    LaunchedEffect(ui.groupMessages.size) {
        if (ui.groupMessages.isNotEmpty()) state.animateScrollToItem(ui.groupMessages.lastIndex)
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(ui.groupName, fontWeight = FontWeight.SemiBold) },
                navigationIcon = { TextButton(onClick = { vm.backFromGroup() }) { Text("رجوع") } },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = WaslaSurface, titleContentColor = WaslaText),
            )
        },
        bottomBar = {
            Row(
                Modifier.fillMaxWidth().background(WaslaSurface).padding(8.dp).imePadding(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = draft, onValueChange = { draft = it },
                    placeholder = { Text("اكتب في الجروب") },
                    modifier = Modifier.weight(1f),
                    maxLines = 4,
                )
                Spacer(Modifier.width(8.dp))
                AttachButtons(
                    onPhoto = { bytes -> vm.sendGroupPhoto(bytes, "image/jpeg") },
                    onVoice = { bytes, dur -> vm.sendGroupVoice(bytes, "audio/mp4", dur) },
                )
                Button(
                    onClick = { val t = draft; draft = ""; vm.sendGroup(t) },
                    enabled = draft.isNotBlank(),
                ) { Text("ابعت") }
            }
        },
    ) { pad ->
        Box(Modifier.fillMaxSize().padding(pad)) {
            if (ui.loadingGroup) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = WaslaAccent) }
            } else {
                LazyColumn(state = state, modifier = Modifier.fillMaxSize().padding(horizontal = 10.dp)) {
                    items(ui.groupMessages, key = { it.id.toString() + "-" + (it.cid ?: "") }) { m ->
                        GroupBubble(m, onLong = { sheet = m })
                    }
                }
            }
        }
    }

    val target = sheet
    if (target != null) {
        ModalBottomSheet(onDismissRequest = { sheet = null }, containerColor = WaslaSurface) {
            Column(Modifier.fillMaxWidth().padding(16.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                    listOf("\uD83D\uDC4D", "\u2764\uFE0F", "\uD83D\uDE02", "\uD83D\uDE2E", "\uD83D\uDE22", "\uD83D\uDE4F").forEach { e ->
                        TextButton(onClick = { vm.reactGroup(target, e); sheet = null }) { Text(e, fontSize = 20.sp) }
                    }
                }
                HorizontalDivider(color = WaslaBubbleOther)
                if (!target.deleted) SheetAction("حذف عندي") { vm.deleteGroupForMe(target); sheet = null }
                if (target.mine && !target.deleted) SheetAction("حذف للجميع") { vm.deleteGroupForAll(target); sheet = null }
                Spacer(Modifier.height(12.dp))
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun GroupBubble(m: com.mora.wasla.data.GroupMsg, onLong: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 3.dp),
        horizontalArrangement = if (m.mine) Arrangement.Start else Arrangement.End,
    ) {
        Box(
            Modifier
                .fillMaxWidth(0.78f)
                .clip(RoundedCornerShape(14.dp))
                .background(if (m.mine) WaslaBubbleMine else WaslaBubbleOther)
                .combinedClickable(onClick = {}, onLongClick = onLong)
                .padding(horizontal = 12.dp, vertical = 8.dp)
        ) {
            Column {
                if (!m.mine) Text(m.from, fontSize = 11.sp, color = WaslaAccent, fontWeight = FontWeight.SemiBold)
                if (m.kind == "photo" && m.localPath != null) {
                    val bmp = remember(m.localPath) { BitmapFactory.decodeFile(m.localPath) }
                    if (bmp != null) {
                        Image(
                            bitmap = bmp.asImageBitmap(),
                            contentDescription = "صورة",
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)),
                            contentScale = ContentScale.FillWidth,
                        )
                    } else Text(m.text, color = WaslaText)
                } else if (m.kind == "voice" && m.localPath != null) {
                    VoiceRow(m.localPath, 0.0)
                } else {
                    Text(m.text, color = WaslaText)
                }
                if (m.reactions.isNotEmpty()) {
                    Spacer(Modifier.height(3.dp))
                    Text(
                        m.reactions.joinToString("  ") { r -> r.emoji + (if (r.count > 1) " " + r.count else "") },
                        fontSize = 12.sp,
                    )
                }
                Text(
                    when {
                        m.failed -> "مش اتبعتت"
                        m.pending -> "بيتبعت…"
                        else -> ""
                    },
                    fontSize = 10.sp,
                    color = if (m.failed) Color(0xFFFF7A7A) else WaslaMuted,
                )
            }
        }
    }
}

/** A voice note: plays the decrypted local file, shows its length, and releases the player on leave. */
@Composable
private fun VoiceRow(path: String?, durSec: Double) {
    var playing by remember { mutableStateOf(false) }
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    DisposableEffect(path) {
        onDispose { player?.release(); player = null }
    }
    Row(verticalAlignment = Alignment.CenterVertically) {
        TextButton(onClick = {
            if (playing) {
                player?.release()
                player = null
                playing = false
            } else {
                val p = path ?: return@TextButton
                try {
                    player = MediaPlayer().apply {
                        setDataSource(p)
                        prepare()
                        start()
                        setOnCompletionListener { playing = false }
                    }
                    playing = true
                } catch (e: Exception) {
                    playing = false
                }
            }
        }) { Text(if (playing) "\u23F8" else "\u25B6", fontSize = 18.sp) }
        Text(
            "رسالة صوتية" + if (durSec > 0) " · " + durSec.toInt() + " ث" else "",
            color = WaslaText,
        )
    }
}

/** Reads a picked photo, caps it at 1600 px and re-encodes as JPEG so the upload stays small. */
private fun readScaledJpeg(ctx: android.content.Context, uri: Uri): ByteArray? = try {
    val input = ctx.contentResolver.openInputStream(uri)
    val bmp = input?.use { BitmapFactory.decodeStream(it) }
    if (bmp == null) null else {
        val max = 1600
        val scale = minOf(1f, max.toFloat() / maxOf(bmp.width, bmp.height))
        val out = if (scale < 1f) Bitmap.createScaledBitmap(
            bmp, (bmp.width * scale).toInt().coerceAtLeast(1), (bmp.height * scale).toInt().coerceAtLeast(1), true,
        ) else bmp
        val baos = java.io.ByteArrayOutputStream()
        out.compress(Bitmap.CompressFormat.JPEG, 85, baos)
        baos.toByteArray()
    }
} catch (e: Exception) {
    null
}

@Composable
private fun CallScreen(vm: AppViewModel, ui: com.mora.wasla.Ui) {
    Box(
        Modifier.fillMaxSize()
            .background(androidx.compose.ui.graphics.Brush.verticalGradient(listOf(Color(0xFF14110D), WaslaBg)))
    ) {
        Column(
            Modifier.fillMaxSize().padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Box(
                Modifier.size(120.dp).clip(CircleShape)
                    .background(Color(0x22E3B341))
                    .padding(6.dp)
                    .clip(CircleShape)
                    .background(Color(0x33E3B341)),
                contentAlignment = Alignment.Center,
            ) { Avatar(ui.callPeer.ifEmpty { "؟" }, ui.callPeer, size = 100.dp) }
            Spacer(Modifier.height(20.dp))
            Text(ui.callPeer, color = WaslaText, fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(8.dp))
            Text(
                if (ui.callStatus.isBlank()) "مكالمة صوتية" else ui.callStatus,
                color = WaslaMuted, fontSize = 14.sp,
            )
            Spacer(Modifier.height(56.dp))
            when (ui.callPhase) {
                CallPhase.Incoming -> Row(verticalAlignment = Alignment.CenterVertically) {
                    CallButton("رفض", Color(0xFFB3261E), rotate = true) { vm.declineCall() }
                    Spacer(Modifier.width(48.dp))
                    CallButton("قبول", WaslaAccent, tint = WaslaOnAccent) { vm.acceptCall() }
                }
                CallPhase.Outgoing -> CallButton("إلغاء", Color(0xFFB3261E), rotate = true) { vm.hangup() }
                CallPhase.Active -> Row(verticalAlignment = Alignment.CenterVertically) {
                    CallButton(
                        if (ui.callMuted) "شغّل المايك" else "اكتم",
                        if (ui.callMuted) WaslaAccent else WaslaBubbleOther,
                        tint = if (ui.callMuted) WaslaOnAccent else WaslaText,
                    ) { vm.toggleMute() }
                    Spacer(Modifier.width(48.dp))
                    CallButton("اقفل", Color(0xFFB3261E), rotate = true) { vm.hangup() }
                }
                CallPhase.None -> {}
            }
        }
    }
}

/** One round call button with its label underneath, the way a phone app draws them. */
@Composable
private fun CallButton(
    label: String,
    color: Color,
    tint: Color = Color.White,
    rotate: Boolean = false,
    onClick: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            Modifier.size(68.dp).clip(CircleShape).background(color).clickable(onClick = onClick),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Filled.Call,
                label,
                tint = tint,
                modifier = Modifier.size(28.dp).graphicsLayer(rotationZ = if (rotate) 135f else 0f),
            )
        }
        Spacer(Modifier.height(8.dp))
        Text(label, color = WaslaMuted, fontSize = 12.sp)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AdminScreen(vm: AppViewModel, ui: com.mora.wasla.Ui) {
    var confirm by remember { mutableStateOf<Pair<String, () -> Unit>?>(null) }
    var search by remember { mutableStateOf(ui.adminQuery) }
    val tabs = listOf("نظرة", "مستخدمين", "جروبات", "محتوى", "بلاغات")
    val ask: (String, () -> Unit) -> Unit = { msg, act -> confirm = msg to act }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("الإدارة", fontWeight = FontWeight.SemiBold) },
                navigationIcon = { TextButton(onClick = { vm.closeAdmin() }) { Text("رجوع") } },
                actions = {
                    TextButton(onClick = { vm.adminRefresh() }) { Text("تحديث") }
                    TextButton(onClick = { vm.adminBackup() }) { Text("نسخة") }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = WaslaSurface, titleContentColor = WaslaText),
            )
        },
    ) { pad ->
        Column(Modifier.fillMaxSize().padding(pad)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp)) {
                tabs.forEachIndexed { i, label ->
                    TextButton(onClick = { vm.adminTab(i) }) {
                        Text(
                            label,
                            fontSize = 13.sp,
                            color = if (ui.adminTab == i) WaslaText else WaslaMuted,
                            fontWeight = if (ui.adminTab == i) FontWeight.Bold else FontWeight.Normal,
                        )
                    }
                }
            }
            HorizontalDivider(color = WaslaBubbleOther)
            if (ui.adminBusy) {
                Box(Modifier.fillMaxWidth().padding(6.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = WaslaAccent, modifier = Modifier.size(20.dp))
                }
            }
            ui.adminError?.let { Text(it, color = Color(0xFFFF7A7A), fontSize = 13.sp, modifier = Modifier.padding(12.dp)) }
            if (ui.adminNotice.isNotEmpty()) {
                Text(ui.adminNotice, color = WaslaAccent, fontSize = 13.sp, modifier = Modifier.padding(12.dp))
            }

            when (ui.adminTab) {
                0 -> {
                    val st = ui.adminStats
                    LazyColumn(Modifier.fillMaxSize()) {
                        if (st != null) {
                            item { AdminLine("مستخدمين", st.users.toString()) }
                            item { AdminLine("رسايل", st.messages.toString()) }
                            item { AdminLine("بوستات", st.posts.toString()) }
                            item { AdminLine("ستوريز", st.stories.toString()) }
                            item { AdminLine("جروبات", st.groups.toString()) }
                            item { AdminLine("كومنتات", st.comments.toString()) }
                            item { AdminLine("شغال من", (st.uptime / 3600).toString() + " ساعة") }
                        }
                    }
                }
                1 -> {
                    Column(Modifier.fillMaxSize()) {
                        Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = search, onValueChange = { search = it },
                                placeholder = { Text("اسم المستخدم") }, singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                            Spacer(Modifier.width(6.dp))
                            TextButton(onClick = { vm.adminSearch(search) }) { Text("بحث") }
                        }
                        LazyColumn(Modifier.fillMaxSize()) {
                            items(ui.adminUsers, key = { "u" + it.id }) { u ->
                                AdminRow(
                                    title = "@" + u.username + (if (u.admin) " · أدمن" else ""),
                                    subtitle = u.name + (u.title?.let { " · " + it } ?: ""),
                                    onDelete = if (u.admin) null else ({ ask("هيتمسح حساب @" + u.username + " وكل حاجته.") { vm.adminDeleteUser(u.id) } }),
                                )
                            }
                        }
                    }
                }
                2 -> LazyColumn(Modifier.fillMaxSize()) {
                    items(ui.adminGroups, key = { "g" + it.id }) { g ->
                        AdminRow(
                            title = g.name,
                            subtitle = g.members.toString() + " عضو" + (if (g.secret) " · سري" else ""),
                            onDelete = { ask("هيتمسح جروب " + g.name + " للأبد.") { vm.adminDeleteGroup(g.id) } },
                        )
                    }
                }
                3 -> LazyColumn(Modifier.fillMaxSize()) {
                    items(ui.adminPosts, key = { "p" + it.id }) { p ->
                        AdminRow(
                            title = "@" + p.username + " · " + p.kind,
                            subtitle = p.body.take(90),
                            onDelete = { ask("هيتمسح البوست ده.") { vm.adminDeletePost(p.id) } },
                        )
                    }
                    items(ui.adminStories, key = { "s" + it.id }) { st ->
                        AdminRow(
                            title = "ستوري · @" + st.username,
                            subtitle = st.text.take(90),
                            onDelete = { ask("هتتمسح الستوري دي.") { vm.adminDeleteStory(st.id) } },
                        )
                    }
                    items(ui.adminReels, key = { "r" + it.handle }) { r ->
                        AdminRow(
                            title = "ريلز من @" + r.handle,
                            subtitle = r.count.toString() + " فيديو",
                            onDelete = { ask("هتتمسح كل ريلز @" + r.handle + " (" + r.count + ").") { vm.adminDeleteReelSource(r.handle) } },
                        )
                    }
                }
                else -> LazyColumn(Modifier.fillMaxSize()) {
                    items(ui.adminReports, key = { "rep" + it.id }) { r ->
                        AdminRow(
                            title = "@" + r.reporter + " بلّغ عن @" + r.target,
                            subtitle = r.reason + (if (r.handled) " · اتعالج" else ""),
                            onDelete = if (r.handled) null else ({ vm.adminHandleReport(r.id) }),
                            deleteLabel = "خلاص",
                        )
                    }
                }
            }
        }
    }

    confirm?.let { (msg, act) ->
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text("متأكد؟") },
            text = { Text(msg) },
            confirmButton = {
                TextButton(onClick = { act(); confirm = null }) { Text("امسح", color = Color(0xFFFF7A7A)) }
            },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("إلغاء") } },
        )
    }
}

@Composable
private fun AdminLine(label: String, value: String) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = WaslaMuted, modifier = Modifier.weight(1f))
        Text(value, color = WaslaText, fontWeight = FontWeight.SemiBold)
    }
    HorizontalDivider(color = Color(0xFF16232B))
}

@Composable
private fun AdminRow(title: String, subtitle: String, onDelete: (() -> Unit)?, deleteLabel: String = "حذف") {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, color = WaslaText, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (subtitle.isNotEmpty()) {
                Text(subtitle, color = WaslaMuted, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        if (onDelete != null) {
            TextButton(onClick = onDelete) { Text(deleteLabel, color = Color(0xFFFF7A7A), fontSize = 13.sp) }
        }
    }
    HorizontalDivider(color = Color(0xFF16232B))
}
