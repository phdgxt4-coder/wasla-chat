package com.mora.wasla.game

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/**
 * A tiny software rasterizer used only to see what the renderer would draw, from the build machine.
 * It takes the same triangles, the same camera matrices and the same shading rule the phone's GLES
 * path uses, so a bad camera or a wrong projection shows up here as a picture instead of a black
 * screen on a phone. It is deliberately small: z-buffer, perspective-correct texture lookup, one
 * directional light, no blending.
 */

/** One triangle: three positions, three texture coordinates, and a flat brightness from the light. */
data class Tri(
    val a: FloatArray,
    val b: FloatArray,
    val c: FloatArray,
    val ua: FloatArray,
    val ub: FloatArray,
    val uc: FloatArray,
    val shade: Float,
)

/** Samples a texture: returns 0xRRGGBB. */
interface Tex {
    fun sample(u: Float, v: Float): Int
}

/** A flat colour counts as a one-pixel texture. */
class SolidTex(private val rgb: Int) : Tex {
    override fun sample(u: Float, v: Float): Int = rgb
}

class Raster(val w: Int, val h: Int) {

    private val nearW = 0.05f

    val color = IntArray(w * h)
    val depth = FloatArray(w * h) { Float.MAX_VALUE }
    var trianglesDrawn = 0
        private set

    fun clear(rgb: Int) {
        java.util.Arrays.fill(color, rgb)
        java.util.Arrays.fill(depth, Float.MAX_VALUE)
        trianglesDrawn = 0
    }

    private class V(val x: Float, val y: Float, val z: Float, val invW: Float, val u: Float, val vv: Float)

    /** One vertex in clip space, before the perspective divide. */
    private class CV(val x: Float, val y: Float, val z: Float, val w: Float, val u: Float, val v: Float)

    /**
     * Projects and draws one triangle. Triangles crossing the camera plane are clipped against it
     * first, the way GLES clips; dropping them whole would erase the pitch as the camera turns.
     */
    fun draw(t: Tri, viewProj: Mat4, tex: Tex?): Boolean {
        val ca = clip(viewProj, t.a, t.ua)
        val cb = clip(viewProj, t.b, t.ub)
        val cc = clip(viewProj, t.c, t.uc)

        var drawn = false
        val poly = clipNear(listOf(ca, cb, cc))
        if (poly.size < 3) return false
        val first = project(poly[0])
        for (i in 1 until poly.size - 1) {
            val b = project(poly[i])
            val c = project(poly[i + 1])
            if (fill(first, b, c, t.shade, tex)) drawn = true
        }
        return drawn
    }

    private fun clip(vp: Mat4, p: FloatArray, uv: FloatArray): CV {
        val o = vp.apply(p[0], p[1], p[2], 1f)
        return CV(o[0], o[1], o[2], o[3], uv[0], uv[1])
    }

    /** Sutherland-Hodgman against the camera plane w = nearW. */
    private fun clipNear(poly: List<CV>): List<CV> {
        val out = ArrayList<CV>(5)
        for (i in poly.indices) {
            val cur = poly[i]
            val prev = poly[(i + poly.size - 1) % poly.size]
            val curIn = cur.w >= nearW
            val prevIn = prev.w >= nearW
            if (curIn != prevIn) {
                val t = (nearW - prev.w) / (cur.w - prev.w)
                out.add(
                    CV(
                        prev.x + (cur.x - prev.x) * t,
                        prev.y + (cur.y - prev.y) * t,
                        prev.z + (cur.z - prev.z) * t,
                        nearW,
                        prev.u + (cur.u - prev.u) * t,
                        prev.v + (cur.v - prev.v) * t,
                    )
                )
            }
            if (curIn) out.add(cur)
        }
        return out
    }

    private fun project(p: CV): V {
        val invW = 1f / p.w
        val x = (p.x * invW * 0.5f + 0.5f) * w
        val y = (1f - (p.y * invW * 0.5f + 0.5f)) * h
        return V(x, y, p.z * invW, invW, p.u, p.v)
    }

    private fun fill(a: V, b: V, c: V, shade: Float, tex: Tex?): Boolean {
        val minX = max(0, kotlin.math.floor(min(a.x, min(b.x, c.x))).toInt())
        val maxX = min(w - 1, kotlin.math.ceil(max(a.x, max(b.x, c.x))).toInt())
        val minY = max(0, kotlin.math.floor(min(a.y, min(b.y, c.y))).toInt())
        val maxY = min(h - 1, kotlin.math.ceil(max(a.y, max(b.y, c.y))).toInt())
        if (minX > maxX || minY > maxY) return false

        val area = edge(a.x, a.y, b.x, b.y, c.x, c.y)
        if (abs(area) < 1e-7f) return false
        val invArea = 1f / area

        var drew = false
        for (py in minY..maxY) {
            val cy = py + 0.5f
            for (px in minX..maxX) {
                val cx = px + 0.5f
                val w0 = edge(b.x, b.y, c.x, c.y, cx, cy) * invArea
                val w1 = edge(c.x, c.y, a.x, a.y, cx, cy) * invArea
                val w2 = 1f - w0 - w1
                if (w0 < 0f || w1 < 0f || w2 < 0f) continue

                // Perspective-correct depth and texture coordinates.
                val invW = w0 * a.invW + w1 * b.invW + w2 * c.invW
                if (invW <= 0f) continue
                val z = (w0 * a.z + w1 * b.z + w2 * c.z)
                val idx = py * w + px
                if (z >= depth[idx]) continue
                depth[idx] = z

                var rgb = if (tex == null) 0xFFFFFF else {
                    val u = (w0 * a.u + w1 * b.u + w2 * c.u) / invW
                    val v = (w0 * a.vv + w1 * b.vv + w2 * c.vv) / invW
                    tex.sample(u, v)
                }
                val r = (((rgb shr 16) and 0xFF) * shade).toInt().coerceIn(0, 255)
                val g = (((rgb shr 8) and 0xFF) * shade).toInt().coerceIn(0, 255)
                val bl = ((rgb and 0xFF) * shade).toInt().coerceIn(0, 255)
                rgb = (r shl 16) or (g shl 8) or bl
                color[idx] = 0xFF000000.toInt() or rgb
                drew = true
            }
        }
        if (drew) trianglesDrawn++
        return drew
    }

    private fun edge(ax: Float, ay: Float, bx: Float, by: Float, cx: Float, cy: Float): Float =
        (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

    /** Fraction of pixels that are not the clear colour, used as the "did anything draw" check. */
    fun coverage(clear: Int): Float {
        var n = 0
        for (px in color) if (px != clear) n++
        return n.toFloat() / color.size
    }
    /** A vertical sky gradient, so a frame reads as a football pitch under an evening sky. */
    fun sky(top: Int, bottom: Int) {
        for (y in 0 until h) {
            val t = y.toFloat() / (h - 1).coerceAtLeast(1)
            val c = lerpColor(top, bottom, t)
            val row = y * w
            for (x in 0 until w) color[row + x] = c
        }
    }

    private fun lerpColor(a: Int, b: Int, t: Float): Int {
        val ar = (a shr 16) and 0xFF; val ag = (a shr 8) and 0xFF; val ab = a and 0xFF
        val br = (b shr 16) and 0xFF; val bg = (b shr 8) and 0xFF; val bb = b and 0xFF
        val r = (ar + (br - ar) * t).toInt()
        val g = (ag + (bg - ag) * t).toInt()
        val bl = (ab + (bb - ab) * t).toInt()
        return 0xFF000000.toInt() or (r shl 16) or (g shl 8) or bl
    }

    /** A filled circle in screen space, used for the joystick and the buttons in preview frames. */
    fun disc(cx: Float, cy: Float, r: Float, rgb: Int) {
        val x0 = max(0, (cx - r).toInt()); val x1 = min(w - 1, (cx + r).toInt())
        val y0 = max(0, (cy - r).toInt()); val y1 = min(h - 1, (cy + r).toInt())
        for (y in y0..y1) for (x in x0..x1) {
            val dx = x + 0.5f - cx; val dy = y + 0.5f - cy
            if (dx * dx + dy * dy <= r * r) color[y * w + x] = 0xFF000000.toInt() or (rgb and 0xFFFFFF)
        }
    }

    /** A ring in screen space, for the joystick base and the button outlines. */
    fun ring(cx: Float, cy: Float, r: Float, thickness: Float, rgb: Int) {
        val x0 = max(0, (cx - r - thickness).toInt()); val x1 = min(w - 1, (cx + r + thickness).toInt())
        val y0 = max(0, (cy - r - thickness).toInt()); val y1 = min(h - 1, (cy + r + thickness).toInt())
        val outer = r + thickness / 2; val inner = r - thickness / 2
        for (y in y0..y1) for (x in x0..x1) {
            val dx = x + 0.5f - cx; val dy = y + 0.5f - cy
            val d2 = dx * dx + dy * dy
            if (d2 <= outer * outer && d2 >= inner * inner) color[y * w + x] = 0xFF000000.toInt() or (rgb and 0xFFFFFF)
        }
    }

}
