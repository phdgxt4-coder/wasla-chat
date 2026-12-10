package com.mora.wasla

import com.mora.wasla.data.AdminParse
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The admin panel reads the shapes src/admin.js sends. These fixtures are copied from that file's
 * SQL selects, so a change on the server side shows up here instead of as a blank screen on the phone.
 */
class AdminParseTest {

    @Test
    fun stats() {
        val s = AdminParse.stats(JSONObject("""{"users":12,"posts":40,"stories":3,"groups":5,"messages":900,"comments":7,"sessions":2,"uptime":7200}"""))
        assertEquals(12, s.users)
        assertEquals(40, s.posts)
        assertEquals(3, s.stories)
        assertEquals(5, s.groups)
        assertEquals(900, s.messages)
        assertEquals(7, s.comments)
        assertEquals(7200L, s.uptime)
    }

    @Test
    fun users() {
        val o = JSONObject(
            """{"users":[{"id":3,"username":"amr","name":"عمرو","email":null,"created_at":1700000000000,"title":"gold","admin":true},
                        {"id":4,"username":"sara","name":"سارة","email":null,"created_at":1700000001000,"title":null,"admin":false}],
                "titles":[]}"""
        )
        val list = AdminParse.users(o)
        assertEquals(2, list.size)
        assertEquals("amr", list[0].username)
        assertEquals("gold", list[0].title)
        assertTrue(list[0].admin)
        assertNull(list[1].title)
        assertFalse(list[1].admin)
    }

    @Test
    fun groups() {
        val o = JSONObject(
            """{"groups":[{"id":9,"name":"الشلة","username":null,"is_public":0,"is_secret":1,"created_at":1700000002000,"members":4}]}"""
        )
        val list = AdminParse.groups(o)
        assertEquals(1, list.size)
        assertEquals("الشلة", list[0].name)
        assertEquals(4, list[0].members)
        assertTrue(list[0].secret)
    }

    @Test
    fun content() {
        val o = JSONObject(
            """{"posts":[{"id":11,"kind":"image","body":"اول بوست","created_at":1700000003000,"surface":"feed","source_handle":null,"username":"amr"}],
                "stories":[{"id":2,"kind":"text","text":"صباح الخير","caption":null,"created_at":1700000004000,"username":"amr"}],
                "reels":{"total":2,"sources":[{"handle":"tiktokuser","count":2,"posts":[]}]}}"""
        )
        val posts = AdminParse.posts(o)
        assertEquals(1, posts.size)
        assertEquals("اول بوست", posts[0].body)
        assertNull(posts[0].handle)
        val stories = AdminParse.stories(o)
        assertEquals("صباح الخير", stories[0].text)
        val reels = AdminParse.reels(o)
        assertEquals(1, reels.size)
        assertEquals("tiktokuser", reels[0].handle)
        assertEquals(2, reels[0].count)
    }

    @Test
    fun reportsUseStringIds() {
        val o = JSONObject(
            """{"reports":[{"id":"17","reporter":"amr","target":"sara","reason":"سبام","handled":false,"created_at":1700000005000}]}"""
        )
        val list = AdminParse.reports(o)
        assertEquals(17L, list[0].id)
        assertEquals("سبام", list[0].reason)
        assertFalse(list[0].handled)
    }

    @Test
    fun emptyBodiesDoNotThrow() {
        assertEquals(0, AdminParse.users(JSONObject()).size)
        assertEquals(0, AdminParse.groups(JSONObject()).size)
        assertEquals(0, AdminParse.posts(JSONObject()).size)
        assertEquals(0, AdminParse.reels(JSONObject()).size)
        assertEquals(0, AdminParse.reports(JSONObject()).size)
    }
}
