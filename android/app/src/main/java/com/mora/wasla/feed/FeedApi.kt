package com.mora.wasla.feed

import com.mora.wasla.net.Http
import com.mora.wasla.net.Transport
import org.json.JSONObject

/**
 * The feed, stories and reels endpoints, read and written through the same transport the rest of the app uses.
 * Paths are the ones the server already serves; nothing here adds a server route.
 */
class FeedApi(private val http: Transport) {

    /** One page of the timeline. `before` is the id of the oldest post on screen. */
    suspend fun feed(before: Long?, following: Boolean, limit: Int = 15): JSONObject {
        val q = StringBuilder("/api/feed?limit=").append(limit)
        if (before != null && before > 0) q.append("&before=").append(before)
        if (following) q.append("&scope=following")
        return http.call("GET", q.toString())
    }

    suspend fun post(id: Long): JSONObject = http.call("GET", "/api/posts/$id")

    suspend fun comments(postId: Long): JSONObject = http.call("GET", "/api/posts/$postId/comments")

    suspend fun addComment(postId: Long, body: String): JSONObject =
        http.call("POST", "/api/posts/$postId/comments", JSONObject().put("body", body))

    suspend fun likePost(postId: Long): JSONObject = http.call("POST", "/api/posts/$postId/like")

    suspend fun savePost(postId: Long): JSONObject = http.call("POST", "/api/posts/$postId/save")

    suspend fun likeComment(commentId: Long): JSONObject = http.call("POST", "/api/comments/$commentId/like")

    /** Tells the server a reel was watched, so it sorts to the back next time. */
    suspend fun watched(postId: Long): JSONObject = http.call("POST", "/api/posts/$postId/watched")

    /** The reels list. The server shuffles it per session and puts watched reels last. */
    suspend fun reels(limit: Int = 30): JSONObject = http.call("GET", "/api/videos?limit=$limit")

    suspend fun stories(): JSONObject = http.call("GET", "/api/stories")

    suspend fun viewStory(storyId: Long): JSONObject = http.call("POST", "/api/stories/$storyId/view")

    /** Photo bytes for a feed photo or story, e.g. /uploads/<name>. The session cookie is already attached. */
    suspend fun imageBytes(path: String): ByteArray = http.getBytes(path)

    companion object {
        /** Turns a server path such as /uploads/x into a full URL. Absolute URLs are returned as they are. */
        fun absolute(path: String?): String? {
            if (path.isNullOrBlank()) return null
            return if (path.startsWith("http://") || path.startsWith("https://")) path
            else Http.BASE + (if (path.startsWith("/")) path else "/$path")
        }
    }
}
