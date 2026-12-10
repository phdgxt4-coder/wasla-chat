package com.mora.wasla.game

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs
import kotlin.math.hypot

/**
 * The match runs on the JVM, so the rules and the controls are proven without a phone: the stick
 * direction he complained about, a shot that actually leaves the foot, a ball that stops, a goal that
 * counts, and a match that stays finite for minutes of play.
 */
class FcSimTest {

    private val dt = 1f / 60f

    @Test
    fun upOnTheStickIsForward() {
        val up = Controls.worldDir(0f, 1f)
        assertEquals(0f, up[0], 0.001f)
        assertTrue("up must move away from the camera, got " + up[1], up[1] > 0.9f)

        val down = Controls.worldDir(0f, -1f)
        assertTrue("down must come back towards the camera", down[1] < -0.9f)

        val right = Controls.worldDir(1f, 0f)
        assertTrue("right must go right on screen", right[0] > 0.9f)
        assertTrue(abs(right[1]) < 0.001f)

        val left = Controls.worldDir(-1f, 0f)
        assertTrue(left[0] < -0.9f)
    }

    @Test
    fun aRestingThumbDoesNotMoveThePlayer() {
        val still = Controls.worldDir(0.1f, 0.1f)
        assertEquals(0f, still[0], 0f)
        assertEquals(0f, still[1], 0f)
    }

    @Test
    fun stickDirectionFollowsTheCameraYaw() {
        // With the camera turned a quarter turn, pushing up must move the player to +x, not +z.
        val d = Controls.worldDir(0f, 1f, camYawDeg = 90f)
        assertTrue(d[0] > 0.9f)
        assertTrue(abs(d[1]) < 0.05f)
    }

    @Test
    fun pushingUpRunsAwayFromTheCamera() {
        val m = FcMatch()
        val you = m.players.first { it.user }
        val z0 = you.z
        repeat(30) { m.step(dt, FcInput(stickY = 1f)) }
        assertTrue("player should have moved up the pitch: " + z0 + " -> " + you.z, you.z > z0 + 1.5f)
        // And the other way round.
        val z1 = you.z
        repeat(30) { m.step(dt, FcInput(stickY = -1f)) }
        assertTrue(you.z < z1)
    }

    @Test
    fun thePlayerStartsWithTheBall() {
        val m = FcMatch()
        assertTrue(m.owner != null && m.owner!!.user)
        assertTrue(hypot(m.ball.x - m.players[0].x, m.ball.z - m.players[0].z) < 1f)
    }

    @Test
    fun aShotLeavesTheFootTowardsTheGoal() {
        val m = FcMatch()
        m.step(dt, FcInput(shoot = true))
        assertNull("the ball must not still be glued to the player", m.owner)
        assertTrue("shot should travel up the pitch, vz=" + m.ball.vz, m.ball.vz > 12f)
        assertEquals(FcEvent.SHOT, m.event)
        val z0 = m.ball.z
        repeat(20) { m.step(dt, FcInput()) }
        assertTrue("ball should have moved on: " + z0 + " -> " + m.ball.z, m.ball.z > z0 + 3f)
    }

    @Test
    fun aRollingBallComesToRest() {
        val m = FcMatch()
        m.players.clear()
        m.ball.x = 0f; m.ball.z = 0f; m.ball.y = Pitch.BALL_R
        m.ball.vx = 6f; m.ball.vz = 0f; m.ball.vy = 0f
        // The match loop owns possession, so clear it by starting the ball far from anyone.
        repeat(1200) { m.step(dt, FcInput()) }
        assertTrue("ball should have slowed down, speed=" + m.ball.speed(), m.ball.speed() < 0.2f)
    }

    @Test
    fun aBallAcrossTheLineIsAGoal() {
        val m = FcMatch()
        m.players.clear()
        m.ball.x = 0f; m.ball.y = 0.3f; m.ball.z = Pitch.HALF_L - 0.2f
        m.ball.vz = 8f
        // Eight metres a second covers the last twenty centimetres in two ticks.
        repeat(3) { m.step(dt, FcInput()) }
        assertEquals(1, m.scoreYou)
        assertEquals(FcEvent.GOAL_YOU, m.event)
    }

    @Test
    fun aBallWideOfThePostIsNotAGoal() {
        val m = FcMatch()
        m.players.clear()
        m.ball.x = Pitch.GOAL_HALF_W + 1.5f; m.ball.y = 0.3f; m.ball.z = Pitch.HALF_L - 0.2f
        m.ball.vz = 8f
        repeat(3) { m.step(dt, FcInput()) }
        assertEquals(0, m.scoreYou)
    }

    @Test
    fun aBallOverTheBarIsNotAGoal() {
        val m = FcMatch()
        m.players.clear()
        m.ball.x = 0f; m.ball.y = Pitch.GOAL_H + 0.5f; m.ball.z = Pitch.HALF_L - 0.2f
        m.ball.vz = 8f
        repeat(3) { m.step(dt, FcInput()) }
        assertEquals(0, m.scoreYou)
    }

    @Test
    fun theClosestPlayerTakesALooseBall() {
        val m = FcMatch()
        val defender = m.players.first { it.team == 1 && it.role == Role.OUTFIELD }
        m.ball.x = defender.x; m.ball.z = defender.z; m.ball.y = Pitch.BALL_R
        m.ball.vx = 0f; m.ball.vz = 0f
        m.step(dt, FcInput())
        assertSame("the defender standing on the ball should have it", defender, m.owner)
    }

    @Test
    fun threeMinutesOfPlayStayFiniteAndInBounds() {
        val m = FcMatch()
        var ticks = 0
        while (!m.finished() && ticks < 60 * 200) {
            val t = ticks.toFloat() / 60f
            val input = FcInput(
                stickX = kotlin.math.sin(t * 1.7f),
                stickY = kotlin.math.cos(t * 1.1f),
                sprint = (ticks / 40) % 2 == 0,
                shoot = ticks % 97 == 0,
                pass = ticks % 61 == 0,
            )
            m.step(dt, input)
            for (p in m.players) {
                assertFalse("player x went NaN", p.x.isNaN() || p.z.isNaN())
                assertTrue("player left the pitch", abs(p.x) <= Pitch.HALF_W && abs(p.z) <= Pitch.HALF_L)
            }
            assertFalse("ball went NaN", m.ball.x.isNaN() || m.ball.y.isNaN() || m.ball.z.isNaN())
            ticks++
        }
        assertTrue("match should end by three minutes", m.finished())
        assertTrue("clock should have run", m.clock >= FcMatch.MATCH_SECONDS)
    }

    @Test
    fun aGoalRestartsFromTheMiddle() {
        val m = FcMatch()
        m.players.clear()
        m.ball.x = 0f; m.ball.y = 0.3f; m.ball.z = Pitch.HALF_L - 0.2f
        m.ball.vz = 8f
        repeat(3) { m.step(dt, FcInput()) }
        assertEquals(1, m.scoreYou)
        // Back near the middle, with both sides lined up again; a tick or two of play may nudge the ball.
        assertTrue("ball should be back near the centre, z=" + m.ball.z, abs(m.ball.z) < 10f)
        assertEquals("five players should be on for the kick-off", 5, m.players.size)
        assertTrue("someone should have the ball at the restart", m.owner != null)
    }
}
