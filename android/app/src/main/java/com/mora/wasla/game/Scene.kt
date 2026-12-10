package com.mora.wasla.game

import kotlin.math.cos
import kotlin.math.sin

/**
 * The pitch as geometry, built from numbers rather than loaded from a file, plus the follow camera
 * the football game will use. Kept free of Android so the same triangles can be drawn off-screen in
 * a JVM test: that picture is how a wrong camera gets caught before it reaches a phone.
 */

/** One drawable: a triangle and the texture it samples, if any. */
data class Item(val tri: Tri, val tex: Tex?)

object Pitch {

    const val HALF_W = 34f      // across the pitch, x
    const val HALF_L = 52.5f    // goal to goal, z
    const val GOAL_HALF_W = 3.66f
    const val GOAL_H = 2.44f
    const val BALL_R = 0.11f

    /** Grass with mowing stripes, generated so the test needs no asset file. */
    val grass: Tex = object : Tex {
        override fun sample(u: Float, v: Float): Int {
            val x = wrap((u * 256f).toInt(), 256)
            val y = wrap((v * 256f).toInt(), 256)
            val stripe = if (((v * 8f).toInt()) % 2 == 0) 1.0f else 0.9f
            // A little fixed-pattern variation so the plane does not read as flat paint.
            val n = (((x * 37 + y * 91) % 23) - 11) / 100f
            val g = ((96 * stripe) * (1f + n)).toInt().coerceIn(40, 150)
            val r = (g * 0.42f).toInt().coerceIn(0, 120)
            val b = (g * 0.40f).toInt().coerceIn(0, 120)
            return (r shl 16) or (g shl 8) or b
        }
    }

    val white = SolidTex(0xF3F5F3)
    val postWhite = SolidTex(0xFFFFFF)
    val ballWhite = SolidTex(0xF2F2F2)
    val ballDark = SolidTex(0x22262A)

    private fun wrap(v: Int, n: Int): Int = ((v % n) + n) % n

    private fun normal(a: FloatArray, b: FloatArray, c: FloatArray): FloatArray {
        val ux = b[0] - a[0]; val uy = b[1] - a[1]; val uz = b[2] - a[2]
        val vx = c[0] - a[0]; val vy = c[1] - a[1]; val vz = c[2] - a[2]
        var nx = uy * vz - uz * vy
        var ny = uz * vx - ux * vz
        var nz = ux * vy - uy * vx
        val l = kotlin.math.sqrt(nx * nx + ny * ny + nz * nz).coerceAtLeast(1e-6f)
        nx /= l; ny /= l; nz /= l
        return floatArrayOf(nx, ny, nz)
    }

    /** One directional light; brightness is what the GLES path's lambert term will use too. */
    private fun shade(a: FloatArray, b: FloatArray, c: FloatArray): Float {
        val n = normal(a, b, c)
        val l = floatArrayOf(0.35f, 0.90f, 0.25f)
        val ll = kotlin.math.sqrt(l[0] * l[0] + l[1] * l[1] + l[2] * l[2])
        val d = (n[0] * l[0] + n[1] * l[1] + n[2] * l[2]) / ll
        return 0.62f + 0.38f * kotlin.math.abs(d)
    }

    private fun tri(a: FloatArray, b: FloatArray, c: FloatArray, ua: FloatArray, ub: FloatArray, uc: FloatArray, tex: Tex?): Item =
        Item(Tri(a, b, c, ua, ub, uc, shade(a, b, c)), tex)

    /** A flat quad on the ground, `y` lifted slightly so lines sit above the grass. */
    fun quad(p0: FloatArray, p1: FloatArray, p2: FloatArray, p3: FloatArray, uvScale: Float, tex: Tex?, out: MutableList<Item>) {
        out.add(tri(p0, p1, p2, floatArrayOf(p0[0] * uvScale, p0[2] * uvScale), floatArrayOf(p1[0] * uvScale, p1[2] * uvScale), floatArrayOf(p2[0] * uvScale, p2[2] * uvScale), tex))
        out.add(tri(p0, p2, p3, floatArrayOf(p0[0] * uvScale, p0[2] * uvScale), floatArrayOf(p2[0] * uvScale, p2[2] * uvScale), floatArrayOf(p3[0] * uvScale, p3[2] * uvScale), tex))
    }

    private fun strip(cx: Float, cz: Float, halfX: Float, halfZ: Float, y: Float, tex: Tex?, out: MutableList<Item>) {
        val a = floatArrayOf(cx - halfX, y, cz - halfZ)
        val b = floatArrayOf(cx + halfX, y, cz - halfZ)
        val c = floatArrayOf(cx + halfX, y, cz + halfZ)
        val d = floatArrayOf(cx - halfX, y, cz + halfZ)
        out.add(tri(a, b, c, floatArrayOf(0f, 0f), floatArrayOf(1f, 0f), floatArrayOf(1f, 1f), tex))
        out.add(tri(a, c, d, floatArrayOf(0f, 0f), floatArrayOf(1f, 1f), floatArrayOf(0f, 1f), tex))
    }

    /** A solid box, used for goal posts and the crossbar. */
    private fun box(cx: Float, cy: Float, cz: Float, sx: Float, sy: Float, sz: Float, tex: Tex?, out: MutableList<Item>) {
        val x0 = cx - sx / 2; val x1 = cx + sx / 2
        val y0 = cy - sy / 2; val y1 = cy + sy / 2
        val z0 = cz - sz / 2; val z1 = cz + sz / 2
        fun v(x: Float, y: Float, z: Float) = floatArrayOf(x, y, z)
        // top and bottom
        quad(v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1), 0f, tex, out)
        quad(v(x0, y0, z1), v(x1, y0, z1), v(x1, y0, z0), v(x0, y0, z0), 0f, tex, out)
        // the four sides
        quad(v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0), 0f, tex, out)
        quad(v(x1, y0, z1), v(x0, y0, z1), v(x0, y1, z1), v(x1, y1, z1), 0f, tex, out)
        quad(v(x0, y0, z1), v(x0, y0, z0), v(x0, y1, z0), v(x0, y1, z1), 0f, tex, out)
        quad(v(x1, y0, z0), v(x1, y0, z1), v(x1, y1, z1), v(x1, y1, z0), 0f, tex, out)
    }

    /** A ring of quads on the ground: the centre circle and the penalty arcs. */
    private fun ring(cx: Float, cz: Float, radius: Float, width: Float, y: Float, from: Float, to: Float, tex: Tex?, out: MutableList<Item>) {
        val steps = 40
        val r0 = radius - width / 2
        val r1 = radius + width / 2
        for (i in 0 until steps) {
            val a0 = Math.toRadians((from + (to - from) * i / steps).toDouble()).toFloat()
            val a1 = Math.toRadians((from + (to - from) * (i + 1) / steps).toDouble()).toFloat()
            val p0 = floatArrayOf(cx + r0 * cos(a0), y, cz + r0 * sin(a0))
            val p1 = floatArrayOf(cx + r1 * cos(a0), y, cz + r1 * sin(a0))
            val p2 = floatArrayOf(cx + r1 * cos(a1), y, cz + r1 * sin(a1))
            val p3 = floatArrayOf(cx + r0 * cos(a1), y, cz + r0 * sin(a1))
            quad(p0, p1, p2, p3, 0f, tex, out)
        }
    }

    /** A ball: latitude/longitude sphere, a fifth of the faces darkened so it reads as a football. */
    private fun ball(cx: Float, cy: Float, cz: Float, r: Float, out: MutableList<Item>) {
        val rings = 10
        val segs = 16
        fun p(ri: Int, si: Int): FloatArray {
            val phi = Math.PI * ri / rings
            val theta = 2.0 * Math.PI * si / segs
            return floatArrayOf(
                cx + (r * sin(phi) * cos(theta)).toFloat(),
                cy + (r * cos(phi)).toFloat(),
                cz + (r * sin(phi) * sin(theta)).toFloat(),
            )
        }
        for (ri in 0 until rings) {
            for (si in 0 until segs) {
                val tex = if ((ri + si) % 5 == 0) ballDark else ballWhite
                val a = p(ri, si)
                val b = p(ri + 1, si)
                val c = p(ri + 1, si + 1)
                val d = p(ri, si + 1)
                out.add(tri(a, b, c, floatArrayOf(0f, 0f), floatArrayOf(0f, 0f), floatArrayOf(0f, 0f), tex))
                out.add(tri(a, c, d, floatArrayOf(0f, 0f), floatArrayOf(0f, 0f), floatArrayOf(0f, 0f), tex))
            }
        }
    }

    /** The whole scene, ball parked where a kick-off would put it. */
    fun build(ballX: Float = 0f, ballZ: Float = 0f): List<Item> {
        val out = ArrayList<Item>(700)
        val lineY = 0.012f
        val lw = 0.06f

        // Grass: one quad, uv in metres so the texture tiles at 5 m.
        quad(
            floatArrayOf(-HALF_W, 0f, -HALF_L), floatArrayOf(HALF_W, 0f, -HALF_L),
            floatArrayOf(HALF_W, 0f, HALF_L), floatArrayOf(-HALF_W, 0f, HALF_L),
            0.2f, grass, out,
        )

        // Touchlines and goal lines.
        strip(0f, -HALF_L, HALF_W, lw, lineY, white, out)
        strip(0f, HALF_L, HALF_W, lw, lineY, white, out)
        strip(-HALF_W, 0f, lw, HALF_L, lineY, white, out)
        strip(HALF_W, 0f, lw, HALF_L, lineY, white, out)
        // Halfway line and centre circle.
        strip(0f, 0f, HALF_W, lw, lineY, white, out)
        ring(0f, 0f, 9.15f, lw * 2, lineY, 0f, 360f, white, out)
        // Penalty areas and goal areas at both ends.
        for (sign in intArrayOf(-1, 1)) {
            val gz = sign * HALF_L
            val pz = gz - sign * 16.5f
            strip(0f, pz, 20.16f, lw, lineY, white, out)
            strip(-20.16f, gz - sign * 8.25f, lw, 8.25f, lineY, white, out)
            strip(20.16f, gz - sign * 8.25f, lw, 8.25f, lineY, white, out)
            val az = gz - sign * 5.5f
            strip(0f, az, 9.16f, lw, lineY, white, out)
            strip(-9.16f, gz - sign * 2.75f, lw, 2.75f, lineY, white, out)
            strip(9.16f, gz - sign * 2.75f, lw, 2.75f, lineY, white, out)

            // Goal frame: two posts and a crossbar, a bit thicker than real so it reads at distance.
            box(-GOAL_HALF_W, GOAL_H / 2, gz, 0.12f, GOAL_H, 0.12f, postWhite, out)
            box(GOAL_HALF_W, GOAL_H / 2, gz, 0.12f, GOAL_H, 0.12f, postWhite, out)
            box(0f, GOAL_H, gz, GOAL_HALF_W * 2 + 0.12f, 0.12f, 0.12f, postWhite, out)
        }

        ball(ballX, BALL_R, ballZ, BALL_R, out)
        return out
    }

    /** The follow camera: behind the ball, above head height, looking down the pitch. */
    class Cam(val eye: FloatArray, val target: FloatArray)

    fun followCam(ballX: Float, ballZ: Float, back: Float = 9f, height: Float = 4.2f, ahead: Float = 14f): Cam =
        Cam(
            eye = floatArrayOf(ballX * 0.6f, height, ballZ - back),
            target = floatArrayOf(ballX * 0.4f, 0.6f, ballZ + ahead),
        )
}
