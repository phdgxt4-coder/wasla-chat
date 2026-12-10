package com.mora.wasla.game

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * The football match: the pitch you play on, one player you control, a teammate, two defenders and
 * a keeper, the ball, and the rules for goals and kick-offs.
 *
 * Deliberately plain Kotlin with a fixed timestep and no randomness, so the whole match can be run
 * on the JVM in a unit test: kick a ball at the goal and assert it went in, without a phone.
 * The GLES side only draws what this produces.
 */

/** Screen stick in, pitch direction out. Up on the screen is forward, because the camera looks down +z. */
object Controls {

    /** Below this the stick is treated as centred, so a resting thumb does not drag the player. */
    const val DEAD_ZONE = 0.18f

    /**
     * Turns a joystick reading into a pitch direction. `stickY` is positive when the thumb is pushed
     * up, which must move the player away from the camera: that is the bug he hit on the web, where
     * up moved him backwards.
     */
    fun worldDir(stickX: Float, stickY: Float, camYawDeg: Float = 0f): FloatArray {
        val len = hypot(stickX, stickY)
        if (len < DEAD_ZONE) return floatArrayOf(0f, 0f)
        // Full speed only at the rim; short pushes walk.
        val mag = min(1f, (len - DEAD_ZONE) / (1f - DEAD_ZONE) + 0.25f)
        val ux = stickX / len
        val uy = stickY / len
        val r = Math.toRadians(camYawDeg.toDouble())
        val c = cos(r).toFloat()
        val s = sin(r).toFloat()
        // Rotate the screen direction by the camera's yaw so "up" stays "away from the camera".
        return floatArrayOf((ux * c + uy * s) * mag, (-ux * s + uy * c) * mag)
    }
}

enum class Role { OUTFIELD, KEEPER }

class FcPlayer(
    val id: Int,
    val team: Int,           // 0 = the player's side, 1 = the opposition
    var x: Float,
    var z: Float,
    val role: Role = Role.OUTFIELD,
    val user: Boolean = false,
) {
    var vx: Float = 0f
    var vz: Float = 0f

    /** Facing in degrees around Y; the renderer turns the body with it. */
    var facing: Float = if (team == 0) 0f else 180f
}

class FcBall(var x: Float = 0f, var y: Float = Pitch.BALL_R, var z: Float = 0f) {
    var vx: Float = 0f
    var vy: Float = 0f
    var vz: Float = 0f

    fun speed(): Float = sqrt(vx * vx + vy * vy + vz * vz)
}

data class FcInput(
    val stickX: Float = 0f,
    val stickY: Float = 0f,
    val sprint: Boolean = false,
    val pass: Boolean = false,
    val shoot: Boolean = false,
)

/** What happened on the last tick, so the UI can play a sound or flash the score. */
enum class FcEvent { NONE, KICK, PASS, SHOT, GOAL_YOU, GOAL_THEM, OUT_OF_PLAY }

class FcMatch {

    companion object {
        const val WALK = 6.2f          // m/s
        const val SPRINT = 9.2f
        const val ACCEL = 22f
        const val KEEPER_SPEED = 5.4f
        const val AI_SPEED = 5.6f
        const val CONTROL_DIST = 0.95f // how close a player must be to take the ball
        const val DRIBBLE_AHEAD = 0.62f
        const val GRAVITY = -9.81f
        const val RESTITUTION = 0.55f
        const val ROLL_FRICTION = 0.72f // per second, on the ground
        const val AIR_DRAG = 0.06f
        const val MATCH_SECONDS = 180f
        const val GOAL_HALF_W = Pitch.GOAL_HALF_W
        const val GOAL_H = Pitch.GOAL_H
    }

    val ball = FcBall()
    val players = ArrayList<FcPlayer>()
    var scoreYou = 0
        private set
    var scoreThem = 0
        private set
    var clock = 0f
        private set
    var event = FcEvent.NONE
        private set
    var eventAge = 0f
        private set

    /** The player in control of the ball, or null when it is loose. */
    var owner: FcPlayer? = null
        private set

    /** Set for a few tenths of a second after a kick so the ball leaves the foot cleanly. */
    private var kickLock = 0f
    private var resetLock = 0f

    init { kickoff(0) }

    fun kickoff(towards: Int) {
        players.clear()
        val dir = if (towards == 0) 1f else -1f
        players.add(FcPlayer(0, 0, 0f, -2.5f * dir, Role.OUTFIELD, user = true))
        players.add(FcPlayer(1, 0, -9f, -7f * dir, Role.OUTFIELD))
        players.add(FcPlayer(2, 1, 6f, 8f * dir, Role.OUTFIELD))
        players.add(FcPlayer(3, 1, -7f, 11f * dir, Role.OUTFIELD))
        players.add(FcPlayer(4, 1, 0f, -Pitch.HALF_L + 1.6f, Role.KEEPER))
        // The ball starts at the feet of whoever kicks off, not at the centre spot: the centre spot is
        // two and a half metres away and the possession check would read it as a loose ball.
        val starter = players.firstOrNull { it.user }
        ball.x = starter?.x ?: 0f
        ball.y = Pitch.BALL_R
        ball.z = (starter?.z ?: 0f) + DRIBBLE_AHEAD * dir
        ball.vx = 0f; ball.vy = 0f; ball.vz = 0f
        owner = players.firstOrNull { it.user }
        kickLock = 0f
    }

    private fun setEvent(e: FcEvent) {
        event = e
        eventAge = 0f
    }

    fun step(dtRaw: Float, input: FcInput) {
        val dt = dtRaw.coerceIn(0f, 0.05f)
        clock += dt
        eventAge += dt
        if (eventAge > 0.6f) event = FcEvent.NONE
        kickLock = max(0f, kickLock - dt)
        resetLock = max(0f, resetLock - dt)

        val you = players.firstOrNull { it.user }
        if (you != null) {
            val d = Controls.worldDir(input.stickX, input.stickY)
            val speed = if (input.sprint) SPRINT else WALK
            drive(you, d[0] * speed, d[1] * speed, dt)
            if (d[0] != 0f || d[1] != 0f) you.facing = Math.toDegrees(atan2(d[0], d[1]).toDouble()).toFloat()
        }

        for (p in players) {
            if (p.user) continue
            when {
                p.role == Role.KEEPER -> {
                    // Stay on the line, follow the ball across the goal mouth, come out a little when it is close.
                    val homeZ = if (p.team == 0) -Pitch.HALF_L + 1.4f else Pitch.HALF_L - 1.4f
                    val chase = abs(ball.z - homeZ) < 9f
                    val tx = ball.x.coerceIn(-GOAL_HALF_W - 0.6f, GOAL_HALF_W + 0.6f)
                    val tz = if (chase) ball.z.coerceIn(homeZ - 2.5f, homeZ + 2.5f) else homeZ
                    driveTo(p, tx, tz, KEEPER_SPEED, dt)
                }
                p.team == 0 -> {
                    // The teammate pushes up the pitch and stays wide of the ball.
                    val tx = (ball.x - 12f).coerceIn(-Pitch.HALF_W + 4f, Pitch.HALF_W - 4f)
                    val tz = (ball.z + 9f).coerceIn(-Pitch.HALF_L + 6f, Pitch.HALF_L - 6f)
                    driveTo(p, tx, tz, AI_SPEED, dt)
                }
                else -> {
                    // Defenders go for the ball, the nearer one first; the other covers the middle.
                    val near = players.filter { it.team == 1 && it.role == Role.OUTFIELD }
                        .minByOrNull { (it.x - ball.x) * (it.x - ball.x) + (it.z - ball.z) * (it.z - ball.z) }
                    if (near === p) driveTo(p, ball.x, ball.z, AI_SPEED, dt)
                    else driveTo(p, ball.x * 0.5f, ball.z * 0.7f, AI_SPEED * 0.9f, dt)
                }
            }
        }

        // Taking the ball: the closest player within reach, once the kick has cleared the foot.
        if (kickLock <= 0f) {
            // Let go of a ball that has run away first, then look for whoever is on it now.
            val held = owner
            if (held != null && hypot(held.x - ball.x, held.z - ball.z) > 2.2f) owner = null
            if (owner == null) {
                val near = players
                    .minByOrNull { (it.x - ball.x) * (it.x - ball.x) + (it.z - ball.z) * (it.z - ball.z) }
                if (near != null) {
                    val d = hypot(near.x - ball.x, near.z - ball.z)
                    if (d < CONTROL_DIST && ball.y < 1.1f) owner = near
                }
            }
        }

        if (owner != null && kickLock <= 0f) {
            val o = owner!!
            val fx = sin(Math.toRadians(o.facing.toDouble())).toFloat()
            val fz = cos(Math.toRadians(o.facing.toDouble())).toFloat()
            ball.x = o.x + fx * DRIBBLE_AHEAD
            ball.z = o.z + fz * DRIBBLE_AHEAD
            ball.y = Pitch.BALL_R
            ball.vx = 0f; ball.vy = 0f; ball.vz = 0f

            if (o.user) {
                if (input.shoot) {
                    // Aim at the far goal mouth, a touch of lift so it is not a pass.
                    val gx = ball.x * 0.25f
                    kickAt(gx, 1.0f, Pitch.HALF_L, 24f, 3.0f)
                    setEvent(FcEvent.SHOT)
                } else if (input.pass) {
                    val mate = players.filter { it.team == 0 && !it.user }.minByOrNull { (it.x - o.x) * (it.x - o.x) + (it.z - o.z) * (it.z - o.z) }
                    if (mate != null) {
                        val dx = mate.x - o.x
                        val dz = mate.z - o.z
                        val dist = hypot(dx, dz).coerceAtLeast(1f)
                        kickAt(mate.x, 0.4f, mate.z, (7f + dist * 0.55f).coerceAtMost(18f), 0.6f)
                        setEvent(FcEvent.PASS)
                    } else {
                        kickAt(o.x, 0.6f, o.z + 12f, 12f, 1.0f)
                        setEvent(FcEvent.PASS)
                    }
                }
            }
        }

        integrateBall(dt)
        checkGoal()
    }

    private fun drive(p: FcPlayer, wishX: Float, wishZ: Float, dt: Float) {
        p.vx += (wishX - p.vx) * min(1f, ACCEL * dt / 6f)
        p.vz += (wishZ - p.vz) * min(1f, ACCEL * dt / 6f)
        p.x = (p.x + p.vx * dt).coerceIn(-Pitch.HALF_W + 1f, Pitch.HALF_W - 1f)
        p.z = (p.z + p.vz * dt).coerceIn(-Pitch.HALF_L + 1f, Pitch.HALF_L - 1f)
    }

    private fun driveTo(p: FcPlayer, tx: Float, tz: Float, speed: Float, dt: Float) {
        val dx = tx - p.x
        val dz = tz - p.z
        val d = hypot(dx, dz)
        if (d < 0.4f) {
            drive(p, 0f, 0f, dt)
            return
        }
        drive(p, dx / d * speed, dz / d * speed, dt)
        p.facing = Math.toDegrees(atan2(dx, dz).toDouble()).toFloat()
    }

    private fun kickAt(x: Float, y: Float, z: Float, power: Float, lift: Float) {
        val dx = x - ball.x
        val dz = z - ball.z
        val d = hypot(dx, dz).coerceAtLeast(0.2f)
        ball.vx = dx / d * power
        ball.vz = dz / d * power
        ball.vy = lift
        owner = null
        kickLock = 0.22f
    }

    private fun integrateBall(dt: Float) {
        if (owner != null && kickLock <= 0f) return

        ball.x += ball.vx * dt
        ball.y += ball.vy * dt
        ball.z += ball.vz * dt

        if (ball.y <= Pitch.BALL_R) {
            ball.y = Pitch.BALL_R
            if (ball.vy < 0f) ball.vy = -ball.vy * RESTITUTION
            if (abs(ball.vy) < 0.35f) ball.vy = 0f
            // Rolling friction only once it is on the grass.
            val f = Math.pow(ROLL_FRICTION.toDouble(), dt.toDouble()).toFloat()
            ball.vx *= f
            ball.vz *= f
            if (hypot(ball.vx, ball.vz) < 0.12f) { ball.vx = 0f; ball.vz = 0f }
        } else {
            ball.vy += GRAVITY * dt
            val f = Math.pow((1f - AIR_DRAG).toDouble(), dt.toDouble()).toFloat()
            ball.vx *= f
            ball.vz *= f
        }

        if (abs(ball.x) > Pitch.HALF_W + 1.5f || abs(ball.z) > Pitch.HALF_L + 1.5f) {
            if (resetLock <= 0f) {
                setEvent(FcEvent.OUT_OF_PLAY)
                kickoff(0)
                resetLock = 1f
            }
        }
    }

    private fun checkGoal() {
        if (abs(ball.z) <= Pitch.HALF_L) return
        if (abs(ball.x) > GOAL_HALF_W || ball.y > GOAL_H) return
        if (ball.z > 0f) { scoreYou++; setEvent(FcEvent.GOAL_YOU) } else { scoreThem++; setEvent(FcEvent.GOAL_THEM) }
        kickoff(if (ball.z > 0f) 1 else 0)
        resetLock = 1f
    }

    fun finished(): Boolean = clock >= MATCH_SECONDS

    /** The ball's height off the ground, for the renderer and the shadow. */
    fun ballHeight(): Float = ball.y
}
