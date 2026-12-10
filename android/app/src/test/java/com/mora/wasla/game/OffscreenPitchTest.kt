package com.mora.wasla.game

import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Renders the pitch off-screen on the build machine and writes a PNG, so the camera, the projection
 * and the geometry can be looked at without a phone. A black or empty frame here means the renderer
 * is wrong; on a phone the same bug is a black screen with no other symptom.
 */
class OffscreenPitchTest {

    private fun render(name: String, ballX: Float, ballZ: Float, w: Int = 480, h: Int = 270): Raster {
        val clear = 0xFF0B141A.toInt()
        val r = Raster(w, h)
        r.clear(clear)

        val scene = Pitch.build(ballX, ballZ)
        val cam = Pitch.followCam(ballX, ballZ)
        val vp = Mat.perspective(55f, w.toFloat() / h, 0.1f, 400f) *
            Mat.lookAt(cam.eye, cam.target, floatArrayOf(0f, 1f, 0f))

        var drawn = 0
        for (item in scene) if (r.draw(item.tri, vp, item.tex)) drawn++

        val cov = r.coverage(clear)
        println("[$name] triangles=${scene.size} drawn=$drawn coverage=" + String.format("%.3f", cov))

        val out = File(System.getProperty("wasla.render.dir") ?: "/tmp", "wasla-pitch-$name.png")
        Png.write(out, w, h, r.color)
        println("[$name] wrote " + out.absolutePath)
        return r
    }

    @Test
    fun pitchIsVisibleFromTheFollowCamera() {
        val r = render("kickoff", 0f, 0f)
        val cov = r.coverage(0xFF0B141A.toInt())
        // The pitch fills most of the frame from this camera; anything much lower means the view is wrong.
        assertTrue("pitch coverage too low: $cov", cov > 0.25f)
        assertTrue("nothing was rasterised", r.trianglesDrawn > 50)
    }

    @Test
    fun cameraFollowsTheBallUpThePitch() {
        val r = render("attacking", 6f, 24f)
        val cov = r.coverage(0xFF0B141A.toInt())
        assertTrue("pitch coverage too low while following: $cov", cov > 0.25f)
    }

    /** A sanity check on the projection itself: a point dead ahead must land in the middle of the frame. */
    @Test
    fun projectionPutsTheLookAtPointInTheCentre() {
        val w = 100
        val h = 100
        val cam = Pitch.followCam(0f, 0f)
        val vp = Mat.perspective(55f, 1f, 0.1f, 400f) * Mat.lookAt(cam.eye, cam.target, floatArrayOf(0f, 1f, 0f))
        val p = vp.apply(cam.target[0], cam.target[1], cam.target[2], 1f)
        val sx = (p[0] / p[3] * 0.5f + 0.5f) * w
        val sy = (1f - (p[1] / p[3] * 0.5f + 0.5f)) * h
        assertTrue("target x off centre: $sx", kotlin.math.abs(sx - w / 2f) < 1f)
        assertTrue("target y off centre: $sy", kotlin.math.abs(sy - h / 2f) < 1f)
    }
}
