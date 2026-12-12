// حركة الطيارة ٣D (منطق صافي): الجويستيك x = ميل يمين/شمال، y = طلوع/نزول. عرض بس، السيرفر هو مرجع حالة الرحلة.
export const LIMITS = { minY: 6, maxY: 420, maxPitch: 0.62, maxRoll: 0.95 };
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export function createFlight(opts) {
  const cfg = Object.assign({ minSpeed: 55, maxSpeed: 150, agility: 1 }, opts || {});
  return { x: 0, y: 90, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 100, throttle: 0.5, cfg };
}

export function stepFlight(f, input, dt) {
  const c = f.cfg;
  const jx = Math.max(-1, Math.min(1, input.x || 0));
  const jy = Math.max(-1, Math.min(1, input.y || 0));
  f.throttle = Math.max(0, Math.min(1, input.throttle == null ? f.throttle : input.throttle));
  f.speed = damp(f.speed, c.minSpeed + (c.maxSpeed - c.minSpeed) * f.throttle, 1.2, dt);
  // الميل بيتبع الجويستيك وبيرجع لوحده لما تسيبه
  f.roll = damp(f.roll, jx * LIMITS.maxRoll, 4.2 * c.agility, dt);
  f.pitch = damp(f.pitch, jy * LIMITS.maxPitch, 3.4 * c.agility, dt);
  f.yaw -= Math.sin(f.roll) * 1.05 * dt * c.agility;
  // سرعة قليلة قوي = الطيارة تنزل بالراحة
  const lowLimit = c.minSpeed * 1.08;
  const sink = f.speed < lowLimit ? (lowLimit - f.speed) * 0.9 : 0;
  const cp = Math.cos(f.pitch);
  f.x += -Math.sin(f.yaw) * cp * f.speed * dt;
  f.z += -Math.cos(f.yaw) * cp * f.speed * dt;
  f.y += Math.sin(f.pitch) * f.speed * dt - sink * dt;
  if (f.y < LIMITS.minY) { f.y = LIMITS.minY; if (f.pitch < 0) f.pitch *= 0.5; }
  if (f.y > LIMITS.maxY) { f.y = LIMITS.maxY; if (f.pitch > 0) f.pitch *= 0.5; }
  return f;
}
