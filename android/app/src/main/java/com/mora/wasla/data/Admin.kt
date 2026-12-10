package com.mora.wasla.data

import org.json.JSONObject

/**
 * The rows the admin panel shows, and the parsing that turns the server's JSON into them.
 * Kept free of Android so the shapes can be checked against the server in the JVM tests.
 */

data class AdminStats(
    val users: Int,
    val posts: Int,
    val stories: Int,
    val groups: Int,
    val messages: Int,
    val comments: Int,
    val uptime: Long,
)

data class AdminUser(
    val id: Long,
    val username: String,
    val name: String,
    val created: Long,
    val title: String?,
    val admin: Boolean,
)

data class AdminGroup(
    val id: Long,
    val name: String,
    val members: Int,
    val secret: Boolean,
    val created: Long,
)

data class AdminPost(
    val id: Long,
    val kind: String,
    val body: String,
    val username: String,
    val created: Long,
    val handle: String?,
)

data class AdminStory(
    val id: Long,
    val kind: String,
    val text: String,
    val username: String,
    val created: Long,
)

data class AdminReelSource(val handle: String, val count: Int)

data class AdminReport(
    val id: Long,
    val reporter: String,
    val target: String,
    val reason: String,
    val handled: Boolean,
    val created: Long,
)

object AdminParse {

    fun stats(o: JSONObject) = AdminStats(
        users = o.optInt("users"),
        posts = o.optInt("posts"),
        stories = o.optInt("stories"),
        groups = o.optInt("groups"),
        messages = o.optInt("messages"),
        comments = o.optInt("comments"),
        uptime = o.optLong("uptime"),
    )

    fun users(o: JSONObject): List<AdminUser> {
        val arr = o.optJSONArray("users") ?: return emptyList()
        val out = ArrayList<AdminUser>(arr.length())
        for (i in 0 until arr.length()) {
            val u = arr.optJSONObject(i) ?: continue
            out.add(
                AdminUser(
                    id = u.optLong("id"),
                    username = u.optString("username"),
                    name = u.optString("name"),
                    created = u.optLong("created_at"),
                    title = u.optString("title").ifEmpty { null },
                    admin = u.optBoolean("admin"),
                )
            )
        }
        return out
    }

    fun groups(o: JSONObject): List<AdminGroup> {
        val arr = o.optJSONArray("groups") ?: return emptyList()
        val out = ArrayList<AdminGroup>(arr.length())
        for (i in 0 until arr.length()) {
            val g = arr.optJSONObject(i) ?: continue
            out.add(
                AdminGroup(
                    id = g.optLong("id"),
                    name = g.optString("name"),
                    members = g.optInt("members"),
                    secret = g.optInt("is_secret") == 1,
                    created = g.optLong("created_at"),
                )
            )
        }
        return out
    }

    fun posts(o: JSONObject): List<AdminPost> {
        val arr = o.optJSONArray("posts") ?: return emptyList()
        val out = ArrayList<AdminPost>(arr.length())
        for (i in 0 until arr.length()) {
            val p = arr.optJSONObject(i) ?: continue
            out.add(
                AdminPost(
                    id = p.optLong("id"),
                    kind = p.optString("kind"),
                    body = p.optString("body"),
                    username = p.optString("username"),
                    created = p.optLong("created_at"),
                    handle = p.optString("source_handle").ifEmpty { null },
                )
            )
        }
        return out
    }

    fun stories(o: JSONObject): List<AdminStory> {
        val arr = o.optJSONArray("stories") ?: return emptyList()
        val out = ArrayList<AdminStory>(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.optJSONObject(i) ?: continue
            out.add(
                AdminStory(
                    id = s.optLong("id"),
                    kind = s.optString("kind"),
                    text = s.optString("text").ifEmpty { s.optString("caption") },
                    username = s.optString("username"),
                    created = s.optLong("created_at"),
                )
            )
        }
        return out
    }

    /** Reels arrive grouped by the account they were pulled from, so the panel can wipe one source at a time. */
    fun reels(o: JSONObject): List<AdminReelSource> {
        val r = o.optJSONObject("reels") ?: return emptyList()
        val arr = r.optJSONArray("sources") ?: return emptyList()
        val out = ArrayList<AdminReelSource>(arr.length())
        for (i in 0 until arr.length()) {
            val s = arr.optJSONObject(i) ?: continue
            out.add(AdminReelSource(s.optString("handle"), s.optInt("count")))
        }
        return out
    }

    fun reports(o: JSONObject): List<AdminReport> {
        val arr = o.optJSONArray("reports") ?: return emptyList()
        val out = ArrayList<AdminReport>(arr.length())
        for (i in 0 until arr.length()) {
            val r = arr.optJSONObject(i) ?: continue
            out.add(
                AdminReport(
                    id = r.optString("id").toLongOrNull() ?: r.optLong("id"),
                    reporter = r.optString("reporter"),
                    target = r.optString("target"),
                    reason = r.optString("reason"),
                    handled = r.optBoolean("handled"),
                    created = r.optLong("created_at"),
                )
            )
        }
        return out
    }
}
