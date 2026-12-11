package com.mora.wasla.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.view.SurfaceHolder
import android.view.SurfaceView
import com.mora.wasla.game.FcInput
import com.mora.wasla.game.FcMatch
import com.mora.wasla.game.Mat
import com.mora.wasla.game.Pitch
import com.mora.wasla.game.Raster
import kotlin.concurrent.thread

/**
 * The football screen. It runs the match and draws each frame with the same rasterizer the build
 * machine uses for its preview frames, then blits the result to the surface.
 *
 * Software first on purpose: the maths and the geometry are already proven by the off-screen tests,
 * so this puts a playable game on the phone with no shader or GLES state to get wrong. If it turns
 * out too slow on a real phone, the same scene and camera feed an OpenGL ES path instead.
 */
class FcView(ctx: Context) : SurfaceView(ctx), SurfaceHolder.Callback {

    val match = FcMatch()

    /** Written from the UI thread, read by the game thread. */
    @Volatile var input: FcInput = FcInput()

    @Volatile private var running = false
    private var worker: Thread? = null

    private val w = 480
    private val h = 270
    private val raster = Raster(w, h)
    private val frame = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val dst = Rect()

    private val skyTop = 0x1E4C86
    private val skyHorizon = 0xA9C8E4

    init {
        holder.addCallback(this)
        keepScreenOn = true
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        running = true
        worker = thread(name = "wasla-fc") { loop() }
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        dst.set(0, 0, width, height)
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        running = false
        worker?.join(500)
        worker = null
    }

    private fun loop() {
        var last = System.nanoTime()
        while (running) {
            val now = System.nanoTime()
            val dt = ((now - last) / 1_000_000_000.0).toFloat().coerceIn(0.001f, 0.05f)
            last = now

            match.step(dt, input)
            drawFrame()

            val canvas: Canvas = try { holder.lockCanvas() } catch (e: Exception) { null } ?: continue
            try {
                if (dst.isEmpty) dst.set(0, 0, canvas.width, canvas.height)
                canvas.drawBitmap(frame, null, dst, paint)
            } finally {
                holder.unlockCanvasAndPost(canvas)
            }

            // Cap at roughly 40 frames a second so a fast phone does not spin the CPU for nothing.
            val spent = (System.nanoTime() - now) / 1_000_000
            val wait = 25 - spent
            if (wait > 0) Thread.sleep(wait)
        }
    }

    private fun drawFrame() {
        raster.sky(skyTop, skyHorizon)
        val cam = Pitch.followCam(match.ball.x, match.ball.z)
        val vp = Mat.perspective(55f, w.toFloat() / h, 0.1f, 400f) *
            Mat.lookAt(cam.eye, cam.target, floatArrayOf(0f, 1f, 0f))
        for (item in Pitch.matchScene(match)) raster.draw(item.tri, vp, item.tex)
        frame.setPixels(raster.color, 0, w, 0, 0, w, h)
    }
}
