package com.mora.wasla.feed

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/** Everything the feed, stories and reels screens draw. Owned by FeedStore, nothing else writes it. */
data class FeedState(
    val following: Boolean = false,
    val posts: List<FeedPost> = emptyList(),
    val postsLoading: Boolean = false,
    val loadingMore: Boolean = false,
    val postsMore: Boolean = true,
    val postsError: String? = null,

    val storyGroups: List<FeedStoryGroup> = emptyList(),
    val storiesLoading: Boolean = false,
    val storiesError: String? = null,

    // Post detail. openPostId is set while the detail screen is on top.
    val openPostId: Long? = null,
    val detail: FeedPost? = null,
    val detailLoading: Boolean = false,
    val detailError: String? = null,
    val comments: List<FeedComment> = emptyList(),
    val commentsLoading: Boolean = false,
    val commentsError: String? = null,
    val commentSending: Boolean = false,
    val commentNotice: String? = null,

    val reels: List<FeedPost> = emptyList(),
    val reelsLoading: Boolean = false,
    val reelsDone: Boolean = false,
    val reelsError: String? = null,

    // A short line for a failed action that does not replace the screen (for example a failed like).
    val notice: String? = null,
)

/**
 * Loads and changes the feed, stories, reels and post detail. The screens only read [state] and call these methods.
 * Pages are cursor-based: the feed asks for posts older than the last one on screen.
 * Likes, saves and comments update the screen first and then settle to what the server says.
 */
class FeedStore(private val api: FeedApi, private val scope: CoroutineScope) {

    private val _state = MutableStateFlow(FeedState())
    val state: StateFlow<FeedState> = _state

    // Bumped when the feed is reset (switching between everyone and following), so late replies are dropped.
    private var feedGen = 0

    private fun edit(f: FeedState.() -> FeedState) {
        _state.value = _state.value.f()
    }

    private fun applyToPost(id: Long, f: (FeedPost) -> FeedPost) {
        edit {
            copy(
                posts = posts.map { if (it.id == id) f(it) else it },
                reels = reels.map { if (it.id == id) f(it) else it },
                detail = detail?.let { if (it.id == id) f(it) else it },
            )
        }
    }

    private fun findPost(id: Long): FeedPost? {
        val s = _state.value
        return s.posts.firstOrNull { it.id == id }
            ?: s.reels.firstOrNull { it.id == id }
            ?: s.detail?.takeIf { it.id == id }
    }

    fun clearNotice() = edit { copy(notice = null, commentNotice = null) }

    // ---------- timeline ----------

    fun setFollowing(following: Boolean) {
        if (_state.value.following == following) return
        feedGen++
        edit { copy(following = following, posts = emptyList(), postsMore = true, postsError = null, postsLoading = false, loadingMore = false) }
        loadFeed()
    }

    fun loadFeed() {
        if (_state.value.postsLoading) return
        val gen = feedGen
        val following = _state.value.following
        edit { copy(postsLoading = true, postsError = null) }
        scope.launch {
            try {
                val page = FeedParse.feedPage(api.feed(null, following))
                if (gen != feedGen) return@launch
                edit { copy(posts = page, postsLoading = false, postsMore = page.size >= PAGE) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (gen == feedGen) edit { copy(postsLoading = false, postsError = FeedText.errorAr(e)) }
            }
        }
    }

    fun loadMore() {
        val s = _state.value
        if (s.postsLoading || s.loadingMore || !s.postsMore || s.posts.isEmpty()) return
        val gen = feedGen
        val before = s.posts.last().id
        val following = s.following
        edit { copy(loadingMore = true) }
        scope.launch {
            try {
                val page = FeedParse.feedPage(api.feed(before, following))
                if (gen != feedGen) return@launch
                edit {
                    copy(
                        posts = FeedLists.appendUnique(posts, page),
                        loadingMore = false,
                        postsMore = page.size >= PAGE,
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (gen == feedGen) edit { copy(loadingMore = false, notice = FeedText.errorAr(e)) }
            }
        }
    }

    fun likePost(id: Long) {
        val cur = findPost(id) ?: return
        val liked = !cur.liked
        val likes = (cur.likes + if (liked) 1 else -1).coerceAtLeast(0)
        applyToPost(id) { FeedLists.withLike(it, liked, likes) }
        scope.launch {
            try {
                val r = api.likePost(id)
                applyToPost(id) { FeedLists.withLike(it, r.optBoolean("liked", liked), r.optInt("likes", likes)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                applyToPost(id) { FeedLists.withLike(it, cur.liked, cur.likes) }
                edit { copy(notice = FeedText.errorAr(e)) }
            }
        }
    }

    fun savePost(id: Long) {
        val cur = findPost(id) ?: return
        val saved = !cur.saved
        val saves = (cur.saves + if (saved) 1 else -1).coerceAtLeast(0)
        applyToPost(id) { FeedLists.withSaved(it, saved, saves) }
        scope.launch {
            try {
                val r = api.savePost(id)
                applyToPost(id) { FeedLists.withSaved(it, r.optBoolean("saved", saved), r.optInt("saves", saves)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                applyToPost(id) { FeedLists.withSaved(it, cur.saved, cur.saves) }
                edit { copy(notice = FeedText.errorAr(e)) }
            }
        }
    }

    // ---------- post detail and comments ----------

    fun openPost(id: Long) {
        val known = _state.value.let { s -> s.posts.firstOrNull { it.id == id } ?: s.reels.firstOrNull { it.id == id } }
        edit {
            copy(
                openPostId = id,
                detail = known,
                detailLoading = true,
                detailError = null,
                comments = emptyList(),
                commentsLoading = true,
                commentsError = null,
                commentNotice = null,
            )
        }
        scope.launch {
            try {
                val p = FeedParse.singlePost(api.post(id))
                if (_state.value.openPostId != id) return@launch
                edit {
                    copy(detail = p ?: detail, detailLoading = false,
                        detailError = if (p == null && detail == null) FeedText.errorAr(
                            com.mora.wasla.net.ApiException(404, "not_found")) else null)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (_state.value.openPostId == id) edit { copy(detailLoading = false, detailError = FeedText.errorAr(e)) }
            }
        }
        loadComments(id)
    }

    fun loadComments(id: Long) {
        scope.launch {
            try {
                val list = FeedParse.comments(api.comments(id))
                if (_state.value.openPostId != id) return@launch
                edit { copy(comments = list, commentsLoading = false, commentsError = null) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (_state.value.openPostId == id) edit { copy(commentsLoading = false, commentsError = FeedText.errorAr(e)) }
            }
        }
    }

    fun closePost() {
        edit {
            copy(openPostId = null, detail = null, detailLoading = false, detailError = null,
                comments = emptyList(), commentsLoading = false, commentsError = null,
                commentSending = false, commentNotice = null)
        }
    }

    fun addComment(text: String) {
        val id = _state.value.openPostId ?: return
        val body = text.trim()
        if (body.isEmpty() || _state.value.commentSending) return
        edit { copy(commentSending = true, commentNotice = null) }
        scope.launch {
            try {
                val c = FeedParse.newComment(api.addComment(id, body))
                if (_state.value.openPostId != id) return@launch
                edit {
                    copy(commentSending = false, comments = if (c != null) comments + c else comments)
                }
                applyToPost(id) { FeedLists.withComments(it, 1) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                edit { copy(commentSending = false, commentNotice = FeedText.errorAr(e)) }
            }
        }
    }

    fun likeComment(commentId: Long) {
        val cur = _state.value.comments.firstOrNull { it.id == commentId } ?: return
        val liked = !cur.liked
        val likes = (cur.likes + if (liked) 1 else -1).coerceAtLeast(0)
        fun patch(liked: Boolean, likes: Int) = edit {
            copy(comments = comments.map { if (it.id == commentId) it.copy(liked = liked, likes = likes) else it })
        }
        patch(liked, likes)
        scope.launch {
            try {
                val r = api.likeComment(commentId)
                patch(r.optBoolean("liked", liked), r.optInt("likes", likes))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                patch(cur.liked, cur.likes)
                edit { copy(commentNotice = FeedText.errorAr(e)) }
            }
        }
    }

    // ---------- stories ----------

    fun loadStories() {
        if (_state.value.storiesLoading) return
        edit { copy(storiesLoading = true, storiesError = null) }
        scope.launch {
            try {
                val groups = FeedParse.storyGroups(api.stories())
                edit { copy(storyGroups = groups, storiesLoading = false) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                edit { copy(storiesLoading = false, storiesError = FeedText.errorAr(e)) }
            }
        }
    }

    fun markStoryViewed(storyId: Long) {
        edit {
            copy(storyGroups = storyGroups.map { g ->
                g.copy(stories = g.stories.map { if (it.id == storyId) it.copy(viewed = true) else it })
            })
        }
        scope.launch {
            try {
                api.viewStory(storyId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                // Not worth a message: the viewer still shows the story as seen on this device.
            }
        }
    }

    // ---------- reels ----------

    fun loadReels() {
        if (_state.value.reelsLoading) return
        edit { copy(reelsLoading = true, reelsError = null) }
        scope.launch {
            try {
                val page = FeedParse.reelPage(api.reels())
                edit { copy(reels = page, reelsLoading = false, reelsDone = page.isEmpty()) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                edit { copy(reelsLoading = false, reelsError = FeedText.errorAr(e)) }
            }
        }
    }

    /** The server reshuffles unwatched reels per session, so a second page only adds what we do not have. */
    fun loadMoreReels() {
        val s = _state.value
        if (s.reelsLoading || s.reelsDone || s.reels.isEmpty()) return
        edit { copy(reelsLoading = true) }
        scope.launch {
            try {
                val page = FeedParse.reelPage(api.reels())
                val merged = FeedLists.appendUnique(_state.value.reels, page)
                edit { copy(reels = merged, reelsLoading = false, reelsDone = merged.size == s.reels.size) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                edit { copy(reelsLoading = false, notice = FeedText.errorAr(e)) }
            }
        }
    }

    fun markWatched(postId: Long) {
        scope.launch {
            try {
                api.watched(postId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                // Best effort: the reel plays either way.
            }
        }
    }

    fun close() {
        scope.cancel()
    }

    companion object {
        const val PAGE = 15
    }
}
