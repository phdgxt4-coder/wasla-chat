package com.mora.wasla.game

import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/**
 * 4x4 matrices in the same column-major order OpenGL uses, so the same maths drives the phone's
 * GLES renderer and the off-screen test renderer. Pure Kotlin on purpose: it has to run on the JVM
 * in a unit test, where a wrong camera shows up as a picture instead of a black screen on a phone.
 */
class Mat4(val m: FloatArray = FloatArray(16)) {

    init {
        require(m.size == 16) { "a 4x4 matrix has 16 floats" }
    }

    operator fun times(o: Mat4): Mat4 {
        val r = FloatArray(16)
        for (c in 0..3) {
            for (row in 0..3) {
                var s = 0f
                for (k in 0..3) s += m[k * 4 + row] * o.m[c * 4 + k]
                r[c * 4 + row] = s
            }
        }
        return Mat4(r)
    }

    /** Applies the matrix to a point or direction and returns x, y, z, w. */
    fun apply(x: Float, y: Float, z: Float, w: Float): FloatArray = floatArrayOf(
        m[0] * x + m[4] * y + m[8] * z + m[12] * w,
        m[1] * x + m[5] * y + m[9] * z + m[13] * w,
        m[2] * x + m[6] * y + m[10] * z + m[14] * w,
        m[3] * x + m[7] * y + m[11] * z + m[15] * w,
    )
}

object Mat {

    fun identity(): Mat4 = Mat4(floatArrayOf(
        1f, 0f, 0f, 0f,
        0f, 1f, 0f, 0f,
        0f, 0f, 1f, 0f,
        0f, 0f, 0f, 1f,
    ))

    fun perspective(fovYDeg: Float, aspect: Float, near: Float, far: Float): Mat4 {
        val f = 1f / tan(Math.toRadians(fovYDeg / 2.0).toFloat())
        val m = FloatArray(16)
        m[0] = f / aspect
        m[5] = f
        m[10] = (far + near) / (near - far)
        m[11] = -1f
        m[14] = 2f * far * near / (near - far)
        return Mat4(m)
    }

    fun lookAt(eye: FloatArray, center: FloatArray, up: FloatArray): Mat4 {
        var fx = center[0] - eye[0]
        var fy = center[1] - eye[1]
        var fz = center[2] - eye[2]
        val fl = sqrt(fx * fx + fy * fy + fz * fz).coerceAtLeast(1e-6f)
        fx /= fl; fy /= fl; fz /= fl

        // side = forward x up
        var sx = fy * up[2] - fz * up[1]
        var sy = fz * up[0] - fx * up[2]
        var sz = fx * up[1] - fy * up[0]
        val sl = sqrt(sx * sx + sy * sy + sz * sz).coerceAtLeast(1e-6f)
        sx /= sl; sy /= sl; sz /= sl

        // true up = side x forward
        val ux = sy * fz - sz * fy
        val uy = sz * fx - sx * fz
        val uz = sx * fy - sy * fx

        return Mat4(floatArrayOf(
            sx, ux, -fx, 0f,
            sy, uy, -fy, 0f,
            sz, uz, -fz, 0f,
            -(sx * eye[0] + sy * eye[1] + sz * eye[2]),
            -(ux * eye[0] + uy * eye[1] + uz * eye[2]),
            (fx * eye[0] + fy * eye[1] + fz * eye[2]),
            1f,
        ))
    }

    /** Rotates a point around the Y axis; the camera and the ball both need this. */
    fun rotY(deg: Float): Mat4 {
        val r = Math.toRadians(deg.toDouble())
        val c = cos(r).toFloat()
        val s = sin(r).toFloat()
        return Mat4(floatArrayOf(
            c, 0f, -s, 0f,
            0f, 1f, 0f, 0f,
            s, 0f, c, 0f,
            0f, 0f, 0f, 1f,
        ))
    }
}
