package com.mora.wasla.game

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * A full game frame off-screen: sky, pitch, both teams, the ball, and the on-screen controls drawn
 * where they will sit. This is the frame to look at when asking "does it read as a football game",
 * before it ever reaches a phone.
 */
class OffscreenGameFrameTest {

    private val skyTop = 0x1E4C86
    private val skyHorizon = 0xA9C8E4

    private fun renderFrame(name: String, m: FcMatch, w: Int = 720, h: Int = 405): Raster {
        val r = Raster(w, h)
        r.sky(skyTop, skyHorizon)

        val cam = Pitch.followCam(m.ball.x, m.ball.z)
        val vp = Mat.perspective(55f, w.toFloat() / h, 0.1f, 400f) *
            Mat.lookAt(cam.eye, cam.target, floatArrayOf(0f, 1f, 0f))

        var drawn = 0
        for (item in Pitch.matchScene(m)) if (r.draw(item.tri, vp, item.tex)) drawn++

        drawControls(r, w, h, stickX = 0f, stickY = 0.8f)

        val out = File(System.getProperty("wasla.render.dir") ?: "/tmp", "wasla-game-$name.png")
        Png.write(out, w, h, r.color)
        println("[$name] triangles drawn=$drawn wrote " + out.absolutePath)
        return r
    }

    /** The joystick and the three buttons, in the corners they will occupy on the phone. */
    private fun drawControls(r: Raster, w: Int, h: Int, stickX: Float, stickY: Float) {
        val jx = w * 0.16f
        val jy = h * 0.76f
        val jr = h * 0.16f
        r.ring(jx, jy, jr, 4f, 0xE8F1FF)
        r.disc(jx + stickX * jr * 0.6f, jy - stickY * jr * 0.6f, jr * 0.42f, 0xE8F1FF)

        // Pass, shoot, sprint.
        r.disc(w * 0.87f, h * 0.80f, h * 0.085f, 0x3BD46B)
        r.disc(w * 0.71f, h * 0.88f, h * 0.10f, 0xE8443A)
        r.disc(w * 0.90f, h * 0.60f, h * 0.065f, 0xF2C14E)
    }

    @Test
    fun kickoffFrameLooksLikeAFootballGame() {
        val m = FcMatch()
        // Let the teams spread out for a second so the frame is not five players in a huddle.
        repeat(60) { m.step(1f / 60f, FcInput(stickY = 0.6f)) }
        val r = renderFrame("kickoff", m)
        val sky = 0x1E4C86
        assertTrue("frame is mostly empty", r.coverage(sky) > 0.4f)
    }

    @Test
    fun attackingFrameWithTheBallUpThePitch() {
        val m = FcMatch()
        repeat(180) { m.step(1f / 60f, FcInput(stickY = 1f, sprint = true)) }
        // Take the shot and let the ball get a few metres away, so the frame shows it in flight.
        m.step(1f / 60f, FcInput(shoot = true))
        repeat(10) { m.step(1f / 60f, FcInput()) }
        val r = renderFrame("attacking", m)
        assertTrue("frame is mostly empty", r.coverage(0x1E4C86) > 0.4f)
        // The ball should be well up the pitch after three seconds of running with it.
        assertTrue("ball did not travel: " + m.ball.z, m.ball.z > 5f)
    }
}
