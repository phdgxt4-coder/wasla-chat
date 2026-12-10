package com.mora.wasla.feed

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.LruCache
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.mora.wasla.data.WaslaRepo
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** Decoded feed photos and story images, kept in memory for the life of the process. */
object FeedImages {
    private val cache = object : LruCache<String, Bitmap>(cacheKb()) {
        override fun sizeOf(key: String, value: Bitmap): Int = (value.byteCount / 1024).coerceAtLeast(1)
    }

    private fun cacheKb(): Int = (Runtime.getRuntime().maxMemory() / 1024L / 8L).toInt()

    fun cached(path: String): Bitmap? = cache.get(path)

    /** Only server paths (/uploads/...) are fetched through the session; anything else gives no image. */
    suspend fun load(api: FeedApi, path: String): Bitmap? {
        cache.get(path)?.let { return it }
        if (!path.startsWith("/")) return null
        return try {
            val bytes = withContext(Dispatchers.IO) { api.imageBytes(path) }
            val bmp = withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size) }
            if (bmp != null) cache.put(path, bmp)
            bmp
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }
    }
}

private val StoryColors = listOf(
    Color(0xFF7C3AED),
    Color(0xFFDB2777),
    Color(0xFF0EA5E9),
    Color(0xFF16A34A),
    Color(0xFFF59E0B),
    Color(0xFF334155),
)

private fun storyColor(bg: Int): Color = StoryColors[bg.coerceIn(0, StoryColors.size - 1)]

/** The feed root: timeline, stories bar, reels and post detail. Back leaves the detail, then the reels, then this screen. */
@Composable
fun FeedRoot(repo: WaslaRepo, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    val api = remember(repo) { FeedApi(repo.http) }
    val store = remember(repo) { FeedStore(api, scope) }
    val state by store.state.collectAsState()
    var tab by rememberSaveable { mutableStateOf(0) }
    var viewer by remember { mutableStateOf<Int?>(null) }

    LaunchedEffect(store) {
        store.loadFeed()
        store.loadStories()
    }
    LaunchedEffect(tab) {
        if (tab == 1) store.loadReels()
    }

    BackHandler {
        when {
            state.openPostId != null -> store.closePost()
            viewer != null -> viewer = null
            tab != 0 -> tab = 0
            else -> onBack()
        }
    }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        val openId = state.openPostId
        if (openId != null) {
            PostDetail(
                store = store,
                state = state,
                api = api,
                openId = openId,
                modifier = Modifier.weight(1f),
            )
        } else {
            TopRow(
                title = "الفيد",
                onBack = {
                    if (tab != 0) {
                        tab = 0
                    } else {
                        onBack()
                    }
                },
            )
            TabRow(selectedTabIndex = tab) {
                Tab(selected = tab == 0, onClick = { tab = 0 }, text = { Text("الفيد") })
                Tab(selected = tab == 1, onClick = { tab = 1 }, text = { Text("الريلز") })
            }
            val notice = state.notice
            if (notice != null) {
                Text(
                    notice,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.fillMaxWidth().clickable { store.clearNotice() }.padding(12.dp),
                )
            }
            if (tab == 0) {
                FeedTab(
                    store = store,
                    state = state,
                    api = api,
                    modifier = Modifier.weight(1f),
                    onOpenStory = { viewer = it },
                )
            } else {
                ReelsTab(store = store, state = state, modifier = Modifier.weight(1f))
            }
        }
    }

    val v = viewer
    if (v != null && state.storyGroups.isNotEmpty()) {
        StoryViewer(
            store = store,
            api = api,
            groups = state.storyGroups,
            start = v.coerceIn(0, state.storyGroups.size - 1),
            onClose = { viewer = null },
        )
    }
}

@Composable
private fun TopRow(title: String, onBack: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TextButton(onClick = onBack) { Text("رجوع") }
        Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun LoadingBlock(modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        CircularProgressIndicator()
        Text("جاري التحميل", modifier = Modifier.padding(top = 8.dp))
    }
}

@Composable
private fun EmptyBlock(text: String, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
        Text(text, textAlign = TextAlign.Center)
    }
}

@Composable
private fun ErrorBlock(text: String, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(text, textAlign = TextAlign.Center)
        TextButton(onClick = onRetry) { Text("جرب تاني") }
    }
}

@Composable
private fun ActionButton(label: String, dark: Boolean, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        colors = ButtonDefaults.textButtonColors(
            contentColor = if (dark) Color.White else MaterialTheme.colorScheme.primary,
        ),
    ) { Text(label) }
}

/** A photo that loads through the session. Shows a grey box until the bytes arrive, and stays grey when there is nothing to load. */
@Composable
private fun FeedImage(
    api: FeedApi,
    path: String?,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
) {
    val bitmap by produceState<Bitmap?>(
        initialValue = path?.let { FeedImages.cached(it) },
        key1 = path,
        key2 = api,
    ) {
        value = if (path.isNullOrBlank()) null else FeedImages.load(api, path)
    }
    Box(modifier.background(MaterialTheme.colorScheme.surfaceVariant), contentAlignment = Alignment.Center) {
        val bmp = bitmap
        if (bmp != null) {
            Image(
                bitmap = bmp.asImageBitmap(),
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = contentScale,
            )
        }
    }
}

/**
 * Plays a video URL in the platform player. Stories and reels run without controls; the post detail shows them.
 * [playing] starts or pauses it; [onEnded] runs when it finishes, [loop] repeats it instead.
 */
@Composable
private fun FeedVideo(
    url: String?,
    playing: Boolean,
    modifier: Modifier,
    controls: Boolean = false,
    loop: Boolean = false,
    onEnded: (() -> Unit)? = null,
) {
    if (url.isNullOrBlank()) {
        Box(modifier.background(Color.Black), contentAlignment = Alignment.Center) {
            Text("الفيديو مش متاح", color = Color.White)
        }
        return
    }
    val wantPlay by rememberUpdatedState(playing)
    val endAction by rememberUpdatedState(onEnded)
    key(url) {
        AndroidView(
            modifier = modifier,
            factory = { ctx ->
                VideoView(ctx).apply {
                    if (controls) {
                        val mc = MediaController(ctx)
                        mc.setAnchorView(this)
                        setMediaController(mc)
                    }
                    setOnPreparedListener { mp ->
                        mp.isLooping = loop
                        if (wantPlay) start()
                    }
                    setOnCompletionListener { endAction?.invoke() }
                    setVideoURI(Uri.parse(url))
                }
            },
            update = { v -> if (playing) v.start() else v.pause() },
            onRelease = { v -> v.stopPlayback() },
        )
    }
}

@Composable
private fun AuthorLine(a: FeedAuthor, ts: Long) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier.size(36.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary),
            contentAlignment = Alignment.Center,
        ) {
            Text(a.label.take(1), color = MaterialTheme.colorScheme.onPrimary)
        }
        Spacer(Modifier.width(8.dp))
        Column {
            Text(a.label, fontWeight = FontWeight.Bold)
            val time = FeedText.agoAr(ts, System.currentTimeMillis())
            val sub = listOfNotNull(a.title?.takeIf { it.isNotBlank() }, time.takeIf { it.isNotBlank() })
                .joinToString(" · ")
            if (sub.isNotEmpty()) Text(sub, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun StoryBubble(g: FeedStoryGroup, onClick: () -> Unit) {
    val ring = if (g.hasUnseen) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
    Column(
        Modifier.width(72.dp).clickable(onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(Modifier.size(64.dp).clip(CircleShape).background(ring), contentAlignment = Alignment.Center) {
            Box(
                Modifier.size(58.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                Text(g.user.label.take(1))
            }
        }
        Text(
            if (g.mine) "قصتك" else g.user.label,
            maxLines = 1,
            style = MaterialTheme.typography.labelSmall,
        )
    }
}

@Composable
private fun StoriesBar(state: FeedState, onOpen: (Int) -> Unit, onRetry: () -> Unit) {
    val groups = state.storyGroups
    val storiesErr = state.storiesError
    if (groups.isEmpty()) {
        when {
            state.storiesLoading -> Text(
                "جاري تحميل الستوريز",
                modifier = Modifier.padding(12.dp),
                style = MaterialTheme.typography.bodySmall,
            )
            storiesErr != null -> Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(storiesErr, style = MaterialTheme.typography.bodySmall)
                TextButton(onClick = onRetry) { Text("جرب تاني") }
            }
            else -> Text(
                FeedText.EMPTY_STORIES,
                modifier = Modifier.padding(12.dp),
                style = MaterialTheme.typography.bodySmall,
            )
        }
        return
    }
    LazyRow(
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        itemsIndexed(groups) { i, g -> StoryBubble(g, onClick = { onOpen(i) }) }
    }
}

@Composable
private fun PostMedia(p: FeedPost, api: FeedApi, inDetail: Boolean) {
    val img = p.photo ?: p.photos.firstOrNull()
    when {
        p.video != null && inDetail -> FeedVideo(
            url = FeedApi.absolute(p.video),
            playing = true,
            modifier = Modifier.padding(top = 8.dp).fillMaxWidth().height(240.dp),
            controls = true,
        )
        p.video != null -> Box(
            Modifier.padding(top = 8.dp).fillMaxWidth().height(200.dp).background(Color.Black),
            contentAlignment = Alignment.Center,
        ) {
            Text("اضغط عشان تشوف الفيديو", color = Color.White)
        }
        p.audioUrl != null -> Text(
            "بوست صوتي، افتحه عشان تسمعه",
            modifier = Modifier.padding(top = 8.dp),
        )
        img != null -> FeedImage(
            api = api,
            path = img,
            modifier = Modifier.padding(top = 8.dp).fillMaxWidth().height(240.dp).clip(RoundedCornerShape(8.dp)),
        )
    }
}

@Composable
private fun PostCard(p: FeedPost, api: FeedApi, store: FeedStore) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp)) {
        Column(Modifier.fillMaxWidth().clickable { store.openPost(p.id) }) {
            AuthorLine(p.author, p.ts)
            if (p.body.isNotBlank()) Text(p.body, modifier = Modifier.padding(top = 8.dp))
            PostMedia(p, api, inDetail = false)
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            ActionButton(if (p.liked) "معجبني (${p.likes})" else "لايك (${p.likes})", false) { store.likePost(p.id) }
            ActionButton("كومنتات (${p.comments})", false) { store.openPost(p.id) }
            ActionButton(if (p.saved) "محفوظ" else "احفظ", false) { store.savePost(p.id) }
        }
        HorizontalDivider(modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
private fun FeedTab(
    store: FeedStore,
    state: FeedState,
    api: FeedApi,
    modifier: Modifier,
    onOpenStory: (Int) -> Unit,
) {
    val list = rememberLazyListState()
    LaunchedEffect(list) {
        snapshotFlow { list.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1 }
            .collect { last ->
                if (last >= 0 && last >= list.layoutInfo.totalItemsCount - 4) store.loadMore()
            }
    }
    Column(modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            FilterChip(
                selected = !state.following,
                onClick = { store.setFollowing(false) },
                label = { Text("الكل") },
            )
            FilterChip(
                selected = state.following,
                onClick = { store.setFollowing(true) },
                label = { Text("المتابعين") },
            )
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { store.loadFeed() }) { Text("حدّث") }
        }
        LazyColumn(
            state = list,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(bottom = 24.dp),
        ) {
            item {
                StoriesBar(state, onOpen = onOpenStory, onRetry = { store.loadStories() })
            }
            val posts = state.posts
            if (posts.isEmpty()) {
                item {
                    val err = state.postsError
                    when {
                        state.postsLoading -> LoadingBlock()
                        err != null -> ErrorBlock(err, onRetry = { store.loadFeed() })
                        else -> EmptyBlock(FeedText.EMPTY_FEED)
                    }
                }
            } else {
                items(posts, key = { it.id }) { p -> PostCard(p, api, store) }
                item {
                    if (state.loadingMore) LoadingBlock(Modifier.padding(vertical = 8.dp))
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ReelsTab(store: FeedStore, state: FeedState, modifier: Modifier) {
    val reels = state.reels
    if (reels.isEmpty()) {
        val reelsErr = state.reelsError
        Box(modifier.fillMaxWidth()) {
            when {
                state.reelsLoading -> LoadingBlock()
                reelsErr != null -> ErrorBlock(reelsErr, onRetry = { store.loadReels() })
                else -> EmptyBlock(FeedText.EMPTY_REELS)
            }
        }
        return
    }
    val pager = rememberPagerState(pageCount = { reels.size })
    LaunchedEffect(pager.currentPage, reels.size) {
        if (pager.currentPage >= reels.size - 3) store.loadMoreReels()
    }
    VerticalPager(
        state = pager,
        modifier = modifier.fillMaxWidth(),
        key = { reels[it].id },
    ) { page ->
        ReelPage(
            p = reels[page],
            isCurrent = pager.currentPage == page,
            store = store,
        )
    }
}

@Composable
private fun ReelPage(p: FeedPost, isCurrent: Boolean, store: FeedStore) {
    LaunchedEffect(p.id, isCurrent) {
        if (isCurrent) store.markWatched(p.id)
    }
    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (p.video != null) {
            FeedVideo(
                url = FeedApi.absolute(p.video),
                playing = isCurrent,
                modifier = Modifier.fillMaxSize(),
                loop = true,
            )
        } else {
            Column(
                Modifier.fillMaxSize().padding(24.dp),
                verticalArrangement = Arrangement.Center,
            ) {
                Text(p.body, color = Color.White, fontSize = 20.sp)
            }
        }
        Column(
            Modifier.align(Alignment.BottomStart).fillMaxWidth(0.72f).padding(16.dp),
        ) {
            Text(p.author.label, color = Color.White, fontWeight = FontWeight.Bold)
            if (p.body.isNotBlank() && p.video != null) {
                Text(p.body, color = Color.White, maxLines = 3)
            }
        }
        Column(Modifier.align(Alignment.CenterEnd).padding(end = 8.dp)) {
            ActionButton(if (p.liked) "معجبني (${p.likes})" else "لايك (${p.likes})", true) { store.likePost(p.id) }
            ActionButton("كومنتات (${p.comments})", true) { store.openPost(p.id) }
            ActionButton(if (p.saved) "محفوظ" else "احفظ", true) { store.savePost(p.id) }
        }
    }
}

@Composable
private fun PostDetail(
    store: FeedStore,
    state: FeedState,
    api: FeedApi,
    openId: Long,
    modifier: Modifier,
) {
    val d = state.detail
    Column(modifier.fillMaxWidth()) {
        TopRow(title = "البوست", onBack = { store.closePost() })
        if (d == null) {
            val err = state.detailError
            if (state.detailLoading) {
                LoadingBlock(Modifier.weight(1f))
            } else {
                ErrorBlock(err ?: FeedText.GENERIC, onRetry = { store.openPost(openId) }, modifier = Modifier.weight(1f))
            }
        } else {
            LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(bottom = 12.dp)) {
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp)) {
                        AuthorLine(d.author, d.ts)
                        if (d.body.isNotBlank()) Text(d.body, modifier = Modifier.padding(top = 8.dp))
                        PostMedia(d, api, inDetail = true)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            ActionButton(if (d.liked) "معجبني (${d.likes})" else "لايك (${d.likes})", false) {
                                store.likePost(d.id)
                            }
                            ActionButton(if (d.saved) "محفوظ" else "احفظ", false) { store.savePost(d.id) }
                        }
                        HorizontalDivider(modifier = Modifier.padding(top = 4.dp))
                        Text(
                            "الكومنتات",
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                }
                val cs = state.comments
                val ce = state.commentsError
                if (cs.isEmpty()) {
                    item {
                        when {
                            state.commentsLoading -> LoadingBlock()
                            ce != null -> ErrorBlock(ce, onRetry = { store.loadComments(openId) })
                            else -> EmptyBlock(FeedText.EMPTY_COMMENTS)
                        }
                    }
                } else {
                    items(cs, key = { it.id }) { c -> CommentRow(c, store) }
                }
            }
        }
        CommentInput(state = state, store = store)
    }
}

@Composable
private fun CommentRow(c: FeedComment, store: FeedStore) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)) {
        AuthorLine(c.author, c.ts)
        Text(c.body, modifier = Modifier.padding(top = 4.dp))
        ActionButton(if (c.liked) "معجبني (${c.likes})" else "لايك (${c.likes})", false) {
            store.likeComment(c.id)
        }
    }
}

@Composable
private fun CommentInput(state: FeedState, store: FeedStore) {
    var text by rememberSaveable { mutableStateOf("") }
    var pending by remember { mutableStateOf(false) }
    // Clear the box only once the server took the comment; a failed send keeps the text so it can be sent again.
    LaunchedEffect(state.commentSending) {
        if (pending && !state.commentSending) {
            pending = false
            if (state.commentNotice == null) text = ""
        }
    }
    Column(Modifier.fillMaxWidth().padding(8.dp)) {
        val notice = state.commentNotice
        if (notice != null) {
            Text(notice, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(bottom = 4.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = text,
                onValueChange = { text = it },
                modifier = Modifier.weight(1f),
                placeholder = { Text("اكتب كومنت") },
                maxLines = 3,
            )
            Spacer(Modifier.width(8.dp))
            Button(
                onClick = {
                    pending = true
                    store.addComment(text)
                },
                enabled = text.isNotBlank() && !state.commentSending,
            ) {
                Text("ابعت")
            }
        }
    }
}

@Composable
private fun StoryViewer(
    store: FeedStore,
    api: FeedApi,
    groups: List<FeedStoryGroup>,
    start: Int,
    onClose: () -> Unit,
) {
    var gi by remember { mutableStateOf(start) }
    var si by remember { mutableStateOf(0) }
    val group = groups.getOrNull(gi)
    val story = group?.stories?.getOrNull(si)

    fun next() {
        val g = groups.getOrNull(gi)
        if (g == null) {
            onClose()
            return
        }
        when {
            si + 1 < g.stories.size -> si++
            gi + 1 < groups.size -> {
                gi++
                si = 0
            }
            else -> onClose()
        }
    }

    fun prev() {
        if (si > 0) {
            si--
        } else if (gi > 0) {
            gi--
            si = (groups[gi].stories.size - 1).coerceAtLeast(0)
        }
    }

    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            if (story == null) {
                Text("مفيش ستوري تتعرض", color = Color.White, modifier = Modifier.align(Alignment.Center))
            } else {
                StoryBody(story = story, api = api, onEnded = { next() })
                var progress by remember(story.id) { mutableStateOf(0f) }
                LaunchedEffect(story.id) {
                    store.markStoryViewed(story.id)
                    // Photos and text run for about five seconds; video moves on when it finishes.
                    if (story.kind != "video") {
                        for (i in 1..50) {
                            progress = i / 50f
                            delay(100)
                        }
                        next()
                    }
                }
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier.align(Alignment.TopCenter).fillMaxWidth().padding(top = 36.dp, start = 8.dp, end = 8.dp),
                    color = Color.White,
                    trackColor = Color.Gray,
                )
                val caption = story.caption
                if (!caption.isNullOrBlank()) {
                    Text(
                        caption,
                        color = Color.White,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(16.dp),
                    )
                }
                Row(Modifier.fillMaxSize()) {
                    Box(Modifier.weight(1f).fillMaxSize().clickable { prev() })
                    Box(Modifier.weight(1f).fillMaxSize().clickable { next() })
                }
            }
            TextButton(
                onClick = onClose,
                modifier = Modifier.align(Alignment.TopStart).padding(top = 28.dp),
            ) {
                Text("رجوع", color = Color.White)
            }
        }
    }
}

@Composable
private fun StoryBody(story: FeedStory, api: FeedApi, onEnded: () -> Unit) {
    when (story.kind) {
        "video" -> FeedVideo(
            url = FeedApi.absolute(story.media),
            playing = true,
            modifier = Modifier.fillMaxSize(),
            onEnded = onEnded,
        )
        "text" -> Box(
            Modifier.fillMaxSize().background(storyColor(story.bg)),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                story.text.orEmpty(),
                color = Color.White,
                fontSize = 26.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(28.dp),
            )
        }
        else -> FeedImage(
            api = api,
            path = story.media,
            modifier = Modifier.fillMaxSize(),
            contentScale = ContentScale.Fit,
        )
    }
}
