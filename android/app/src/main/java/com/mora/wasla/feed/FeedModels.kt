package com.mora.wasla.feed

import com.mora.wasla.net.ApiException
import org.json.JSONArray
import org.json.JSONObject

// Plain data for the feed, stories and reels screens, and the parsers that read the server's JSON.
// No android.* imports here: everything in this file is unit-tested on the JVM.

data class FeedAuthor(
    val username: String,
    val name: String,
    val avatar: String?,
    val title: String?,
    val following: Boolean = false,
) {
    val label: String get() = name.ifBlank { username }
}

data class FeedPost(
    val id: Long,
    // text | photo | photos | video | audio
    val kind: String,
    val body: String,
    // Server paths such as /uploads/<name>; absolute video URLs for video and audio posts.
    val photo: String?,
    val photos: List<String>,
    val video: String?,
    val audioUrl: String?,
    val ts: Long,
    val author: FeedAuthor,
    val likes: Int,
    val liked: Boolean,
    val comments: Int,
    val saves: Int,
    val saved: Boolean,
    val mine: Boolean,
)

data class FeedComment(
    val id: Long,
    val body: String,
    val ts: Long,
    val author: FeedAuthor,
    val mine: Boolean,
    val likes: Int,
    val liked: Boolean,
)

data class FeedStory(
    val id: Long,
    // photo | text | video
    val kind: String,
    val text: String?,
    val caption: String?,
    val media: String?,
    val bg: Int,
    val ts: Long,
    val viewed: Boolean,
    val expiresAt: Long,
)

data class FeedStoryGroup(
    val user: FeedAuthor,
    val mine: Boolean,
    val stories: List<FeedStory>,
) {
    val hasUnseen: Boolean get() = stories.any { !it.viewed }
}

object FeedParse {

    /** Ids come as numbers for posts and comments, and as strings for stories. Both are read the same way. */
    fun id(o: JSONObject, name: String = "id"): Long =
        o.opt(name)?.toString()?.toLongOrNull() ?: 0L

    /** Times are epoch milliseconds from the database; ISO text is accepted too, anything else is 0. */
    fun ts(o: JSONObject, name: String): Long {
        val v = o.opt(name) ?: return 0L
        return when (v) {
            is Number -> v.toLong()
            is String -> v.toLongOrNull()
                ?: runCatching { java.time.Instant.parse(v).toEpochMilli() }.getOrNull()
                ?: 0L
            else -> 0L
        }
    }

    /** A string field, or null when it is missing or JSON null (optString would give the text "null"). */
    fun str(o: JSONObject, name: String): String? {
        if (o.isNull(name) || !o.has(name)) return null
        return o.optString(name).ifEmpty { null }
    }

    fun author(o: JSONObject?): FeedAuthor = FeedAuthor(
        username = o?.let { str(it, "username") }.orEmpty(),
        name = o?.let { str(it, "name") }.orEmpty(),
        avatar = o?.let { str(it, "avatar") },
        title = o?.let { str(it, "title") },
        following = o?.optBoolean("following", false) ?: false,
    )

    fun post(o: JSONObject): FeedPost {
        val photos = o.optJSONArray("photos")?.let { arr ->
            (0 until arr.length()).mapNotNull { i -> arr.optJSONObject(i)?.let { str(it, "url") } }
        }.orEmpty()
        return FeedPost(
            id = id(o),
            kind = str(o, "kind") ?: "text",
            body = str(o, "body").orEmpty(),
            photo = str(o, "photo"),
            photos = photos,
            video = str(o, "video"),
            audioUrl = o.optJSONObject("audio")?.let { str(it, "url") },
            ts = ts(o, "ts"),
            author = author(o.optJSONObject("author")),
            likes = o.optInt("likes", 0),
            liked = o.optBoolean("liked", false),
            comments = o.optInt("comments", 0),
            saves = o.optInt("saves", 0),
            saved = o.optBoolean("saved", false),
            mine = o.optBoolean("mine", false),
        )
    }

    fun posts(arr: JSONArray?): List<FeedPost> {
        if (arr == null) return emptyList()
        return (0 until arr.length()).mapNotNull { i -> arr.optJSONObject(i)?.let { post(it) } }
    }

    /** GET /api/feed */
    fun feedPage(root: JSONObject): List<FeedPost> = posts(root.optJSONArray("posts"))

    /** GET /api/videos (the reels list) */
    fun reelPage(root: JSONObject): List<FeedPost> = posts(root.optJSONArray("videos"))

    /** GET /api/posts/:id returns { post } */
    fun singlePost(root: JSONObject): FeedPost? = root.optJSONObject("post")?.let { post(it) }

    fun comment(o: JSONObject): FeedComment = FeedComment(
        id = id(o),
        body = str(o, "body").orEmpty(),
        ts = ts(o, "ts"),
        author = author(o.optJSONObject("author")),
        mine = o.optBoolean("mine", false),
        likes = o.optInt("likes", 0),
        liked = o.optBoolean("liked", false),
    )

    /** GET /api/posts/:id/comments */
    fun comments(root: JSONObject): List<FeedComment> {
        val arr = root.optJSONArray("comments") ?: return emptyList()
        return (0 until arr.length()).mapNotNull { i -> arr.optJSONObject(i)?.let { comment(it) } }
    }

    /** POST /api/posts/:id/comments returns { comment } */
    fun newComment(root: JSONObject): FeedComment? = root.optJSONObject("comment")?.let { comment(it) }

    fun story(o: JSONObject): FeedStory = FeedStory(
        id = id(o),
        kind = str(o, "kind") ?: "photo",
        text = str(o, "text"),
        caption = str(o, "caption"),
        media = str(o, "media"),
        bg = o.optInt("bg", 0).coerceIn(0, 5),
        ts = ts(o, "created_at"),
        viewed = o.optBoolean("viewed", false),
        expiresAt = ts(o, "expires_at"),
    )

    /**
     * GET /api/stories. The `groups` list is the one the new screens use; each group is one person
     * with their live stories. `me` is the viewer's own user id, so the viewer's own group sorts first.
     */
    fun storyGroups(root: JSONObject): List<FeedStoryGroup> {
        val arr = root.optJSONArray("groups") ?: return emptyList()
        val me = root.optString("me", "")
        val out = ArrayList<FeedStoryGroup>()
        for (i in 0 until arr.length()) {
            val g = arr.optJSONObject(i) ?: continue
            val userObj = g.optJSONObject("user")
            val uid = userObj?.let { str(it, "id") }.orEmpty()
            val stories = g.optJSONArray("stories")?.let { s ->
                (0 until s.length()).mapNotNull { j -> s.optJSONObject(j)?.let { story(it) } }
            }.orEmpty()
            if (stories.isEmpty()) continue
            out.add(FeedStoryGroup(user = author(userObj), mine = uid.isNotEmpty() && uid == me, stories = stories))
        }
        return out
    }
}

/** Pure list and state helpers used by the store, kept here so they can be tested. */
object FeedLists {

    /** Adds the posts we do not have yet, keeping the order we already show. */
    fun appendUnique(current: List<FeedPost>, more: List<FeedPost>): List<FeedPost> {
        if (more.isEmpty()) return current
        val seen = current.mapTo(HashSet()) { it.id }
        return current + more.filter { seen.add(it.id) }
    }

    fun withLike(p: FeedPost, liked: Boolean, likes: Int): FeedPost =
        p.copy(liked = liked, likes = likes)

    fun withSaved(p: FeedPost, saved: Boolean, saves: Int): FeedPost =
        p.copy(saved = saved, saves = saves)

    fun withComments(p: FeedPost, delta: Int): FeedPost =
        p.copy(comments = (p.comments + delta).coerceAtLeast(0))
}

object FeedText {

    /** Egyptian Arabic time label. ts <= 0 means unknown, so no label. */
    fun agoAr(ts: Long, now: Long): String {
        if (ts <= 0L) return ""
        val minutes = ((now - ts) / 60_000L).coerceAtLeast(0L)
        return when {
            minutes < 1L -> "دلوقتي"
            minutes < 60L -> "من $minutes دقايق"
            minutes < 60L * 24L -> "من ${minutes / 60L} ساعات"
            minutes < 60L * 48L -> "امبارح"
            else -> "من ${minutes / (60L * 24L)} يوم"
        }
    }

    /** Arabic message for a failed call. Raw codes and exception text never reach the screen. */
    fun errorAr(e: Throwable): String {
        if (e is ApiException) {
            return when (e.code) {
                "not_found" -> "المحتوى ده مش موجود أو مش متاح ليك"
                "too_many" -> "استنى شوية وجرب تاني"
                "bad_text" -> "الكومنت فاضي أو طويل أوي"
                "blocked" -> "مش هتقدر تتفاعل مع الحساب ده"
                else -> if (e.status == 401 || e.status == 403) "محتاج تدخل تاني" else GENERIC
            }
        }
        if (e is java.io.IOException) return "مفيش اتصال بالنت، جرب تاني"
        return GENERIC
    }

    const val GENERIC = "حصلت مشكلة، جرب تاني"
    const val EMPTY_FEED = "مفيش بوستات لسه"
    const val EMPTY_STORIES = "مفيش ستوريز دلوقتي"
    const val EMPTY_REELS = "مفيش ريلز دلوقتي"
    const val EMPTY_COMMENTS = "لسه مفيش كومنتات، كون أول واحد يكتب"
}
