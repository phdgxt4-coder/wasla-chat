package com.mora.wasla.feed

import com.mora.wasla.net.ApiException
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.time.Instant

class FeedParsersTest {

    // ---------- scalar fields ----------

    @Test
    fun idReadsNumbersAndNumericStrings() {
        assertEquals(42L, FeedParse.id(JSONObject("""{"id":42}""")))
        assertEquals(42L, FeedParse.id(JSONObject("""{"id":"42"}""")))
        assertEquals(0L, FeedParse.id(JSONObject("""{}""")))
    }

    @Test
    fun strTreatsJsonNullAndMissingAsNull() {
        val o = JSONObject("""{"a":null,"b":"","c":"hi"}""")
        assertNull(FeedParse.str(o, "a"))
        assertNull(FeedParse.str(o, "b"))
        assertNull(FeedParse.str(o, "missing"))
        assertEquals("hi", FeedParse.str(o, "c"))
    }

    @Test
    fun tsReadsNumbersIsoTextAndFallsBackToZero() {
        assertEquals(1234L, FeedParse.ts(JSONObject("""{"ts":1234}"""), "ts"))
        val iso = Instant.parse("2026-12-10T10:00:00Z").toEpochMilli()
        assertEquals(iso, FeedParse.ts(JSONObject("""{"ts":"2026-12-10T10:00:00Z"}"""), "ts"))
        assertEquals(0L, FeedParse.ts(JSONObject("""{"ts":"abc"}"""), "ts"))
        assertEquals(0L, FeedParse.ts(JSONObject("""{}"""), "ts"))
    }

    // ---------- posts ----------

    @Test
    fun postHandlesNullFieldsAndSkipsBrokenPhotos() {
        val p = FeedParse.post(
            JSONObject(
                """
                {"id":5,"kind":"photo","body":null,"photo":null,
                 "photos":[{"url":"/uploads/a.jpg"},{"nourl":1},{"url":"/uploads/b.jpg"}],
                 "video":null,"audio":null,"ts":1234,"author":null,
                 "likes":2,"liked":true,"comments":0,"saves":0,"saved":false,"mine":false}
                """.trimIndent(),
            ),
        )
        assertEquals(5L, p.id)
        assertEquals("", p.body)
        assertNull(p.photo)
        assertEquals(listOf("/uploads/a.jpg", "/uploads/b.jpg"), p.photos)
        assertNull(p.video)
        assertNull(p.audioUrl)
        assertEquals(1234L, p.ts)
        assertEquals("", p.author.label)
        assertEquals(2, p.likes)
        assertTrue(p.liked)
    }

    @Test
    fun postDefaultsKindToTextAndCountsToZero() {
        val p = FeedParse.post(JSONObject("""{"id":1}"""))
        assertEquals("text", p.kind)
        assertEquals(0, p.likes)
        assertEquals(0, p.comments)
        assertEquals(0, p.saves)
        assertFalse(p.saved)
        assertFalse(p.mine)
    }

    @Test
    fun authorLabelUsesNameThenUsername() {
        val named = FeedParse.author(JSONObject("""{"username":"sara","name":"سارة","following":true}"""))
        assertEquals("سارة", named.label)
        assertTrue(named.following)
        val noName = FeedParse.author(JSONObject("""{"username":"sara","name":""}"""))
        assertEquals("sara", noName.label)
    }

    @Test
    fun feedPageAndReelPageReadTheirOwnKeys() {
        val feed = JSONObject("""{"posts":[{"id":3},{"id":2},"junk",{"id":1}]}""")
        assertEquals(listOf(3L, 2L, 1L), FeedParse.feedPage(feed).map { it.id })
        val reels = JSONObject("""{"videos":[{"id":9,"kind":"video","video":"https://x.test/a.mp4"}]}""")
        val list = FeedParse.reelPage(reels)
        assertEquals(1, list.size)
        assertEquals("https://x.test/a.mp4", list[0].video)
        assertTrue(FeedParse.feedPage(JSONObject("""{}""")).isEmpty())
    }

    @Test
    fun singlePostReadsPostKey() {
        assertEquals(7L, FeedParse.singlePost(JSONObject("""{"post":{"id":7}}"""))?.id)
        assertNull(FeedParse.singlePost(JSONObject("""{}""")))
    }

    // ---------- comments ----------

    @Test
    fun commentsAndNewCommentParse() {
        val list = FeedParse.comments(
            JSONObject("""{"comments":[{"id":10,"body":"حلو","mine":true,"likes":1,"liked":false}]}"""),
        )
        assertEquals(1, list.size)
        assertEquals("حلو", list[0].body)
        assertTrue(list[0].mine)
        assertTrue(FeedParse.comments(JSONObject("""{}""")).isEmpty())

        assertEquals(11L, FeedParse.newComment(JSONObject("""{"comment":{"id":11,"body":"x"}}"""))?.id)
        assertNull(FeedParse.newComment(JSONObject("""{}""")))
    }

    // ---------- stories ----------

    @Test
    fun storyGroupsMarksOwnGroupDropsEmptyAndClampsBg() {
        val root = JSONObject(
            """
            {"me":"7","groups":[
              {"user":{"id":"3","username":"a","name":"Ali"},
               "stories":[{"id":"11","kind":"text","text":"hi","bg":9,"created_at":1000,"viewed":false,"expires_at":2000}]},
              {"user":{"id":"7","username":"me","name":"Me"},
               "stories":[{"id":"12","kind":"photo","media":"/uploads/x.jpg","created_at":"2026-12-10T10:00:00Z","expires_at":0,"viewed":true}]},
              {"user":{"id":"9","username":"e","name":"E"},"stories":[]}
            ]}
            """.trimIndent(),
        )
        val groups = FeedParse.storyGroups(root)
        assertEquals(2, groups.size)

        assertEquals("Ali", groups[0].user.label)
        assertFalse(groups[0].mine)
        assertTrue(groups[0].hasUnseen)
        assertEquals(11L, groups[0].stories[0].id)
        assertEquals(5, groups[0].stories[0].bg)
        assertEquals(1000L, groups[0].stories[0].ts)

        assertTrue(groups[1].mine)
        assertFalse(groups[1].hasUnseen)
        assertEquals(12L, groups[1].stories[0].id)
        assertEquals(Instant.parse("2026-12-10T10:00:00Z").toEpochMilli(), groups[1].stories[0].ts)
        assertEquals("/uploads/x.jpg", groups[1].stories[0].media)
    }

    @Test
    fun storyGroupsEmptyWhenNoGroupsKey() {
        assertTrue(FeedParse.storyGroups(JSONObject("""{"me":"1"}""")).isEmpty())
    }

    // ---------- list helpers ----------

    private fun post(id: Long, likes: Int = 0, saved: Boolean = false, saves: Int = 0, comments: Int = 0) = FeedPost(
        id = id,
        kind = "text",
        body = "",
        photo = null,
        photos = emptyList(),
        video = null,
        audioUrl = null,
        ts = 0L,
        author = FeedAuthor(username = "u", name = "", avatar = null, title = null),
        likes = likes,
        liked = false,
        comments = comments,
        saves = saves,
        saved = saved,
        mine = false,
    )

    @Test
    fun appendUniqueKeepsOrderAndSkipsKnownIds() {
        val current = listOf(post(3), post(2))
        val merged = FeedLists.appendUnique(current, listOf(post(2), post(1), post(0)))
        assertEquals(listOf(3L, 2L, 1L, 0L), merged.map { it.id })
        assertEquals(current, FeedLists.appendUnique(current, emptyList()))
    }

    @Test
    fun withLikeAndWithSavedSetValues() {
        val p = FeedLists.withLike(post(1), liked = true, likes = 4)
        assertTrue(p.liked)
        assertEquals(4, p.likes)
        val s = FeedLists.withSaved(post(1), saved = true, saves = 2)
        assertTrue(s.saved)
        assertEquals(2, s.saves)
    }

    @Test
    fun withCommentsAddsAndNeverGoesBelowZero() {
        assertEquals(3, FeedLists.withComments(post(1, comments = 2), 1).comments)
        assertEquals(0, FeedLists.withComments(post(1, comments = 0), -1).comments)
    }

    // ---------- Arabic text ----------

    private val now = 1_000_000_000_000L
    private val minute = 60_000L
    private val hour = 60L * minute

    @Test
    fun agoArUnknownTimeGivesEmptyLabel() {
        assertEquals("", FeedText.agoAr(0L, now))
        assertEquals("", FeedText.agoAr(-5L, now))
    }

    @Test
    fun agoArBuckets() {
        assertEquals("دلوقتي", FeedText.agoAr(now - 30_000L, now))
        assertEquals("من 10 دقايق", FeedText.agoAr(now - 10 * minute, now))
        assertEquals("من 3 ساعات", FeedText.agoAr(now - 3 * hour, now))
        assertEquals("امبارح", FeedText.agoAr(now - 30 * hour, now))
        assertEquals("من 3 يوم", FeedText.agoAr(now - 72 * hour, now))
    }

    @Test
    fun errorArMapsKnownCodesAndHidesRawText() {
        assertEquals("محتاج تدخل تاني", FeedText.errorAr(ApiException(401, "unauthorized")))
        assertEquals("محتاج تدخل تاني", FeedText.errorAr(ApiException(403, "forbidden")))
        assertEquals("المحتوى ده مش موجود أو مش متاح ليك", FeedText.errorAr(ApiException(404, "not_found")))
        assertEquals("استنى شوية وجرب تاني", FeedText.errorAr(ApiException(429, "too_many")))
        assertEquals("الكومنت فاضي أو طويل أوي", FeedText.errorAr(ApiException(400, "bad_text")))
        assertEquals("مفيش اتصال بالنت، جرب تاني", FeedText.errorAr(IOException("socket closed")))
        assertEquals(FeedText.GENERIC, FeedText.errorAr(ApiException(500, "internal")))
        assertEquals(FeedText.GENERIC, FeedText.errorAr(IllegalStateException("boom")))
    }

    @Test
    fun errorArNeverLeaksExceptionText() {
        val label = FeedText.errorAr(IllegalStateException("raw-marker-123"))
        assertFalse(label.contains("raw-marker"))
        assertFalse(label.contains("IllegalState"))
    }
}
