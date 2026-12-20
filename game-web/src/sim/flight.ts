// Pure flight model + game state machine.
// step() takes the previous state and one input frame and returns the NEXT
// state. It never mutates its argument, which makes it deterministic and easy
// to test: same inputs in, same state out.

import { DEFAULT_CONFIG, type FlightConfig } from './config';
import type {
  FlightInput,
  FlightResult,
  FlightState,
  TouchdownReport,
} from './types';

const TWO_PI = Math.PI * 2;

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

/** Move `cur` toward `target` by at most `maxDelta` (never overshoots). */
const approach = (cur: number, target: number, maxDelta: number): number =>
  cur < target ? Math.min(cur + maxDelta, target) : Math.max(cur - maxDelta, target);

/** Plane parked at the start of the runway, facing down it. */
export function createInitialState(cfg: FlightConfig = DEFAULT_CONFIG): FlightState {
  return {
    phase: 'PARKED',
    x: 0,
    y: 0,
    z: cfg.runway.startZ,
    speed: 0,
    pitch: 0,
    roll: 0,
    yaw: 0,
    vy: 0,
    time: 0,
    flightTime: 0,
    maxAltitude: 0,
    stopped: false,
    crashReason: null,
    touchdown: null,
    score: null,
  };
}

const isAirborne = (s: FlightState): boolean =>
  s.phase === 'AIRBORNE' || s.phase === 'APPROACH';

/** Terminal states: nothing more will change, so step() just returns them. */
export const isFinished = (s: FlightState): boolean =>
  s.phase === 'CRASHED' || (s.phase === 'LANDED' && s.stopped);

/** Final result to submit to the API, or null while the flight is in progress. */
export function toResult(s: FlightState): FlightResult | null {
  if (s.phase === 'CRASHED') {
    return {
      outcome: 'crashed',
      flightTime: s.flightTime,
      verticalSpeed: s.touchdown?.vy ?? s.vy,
      landingScore: 0,
      crashReason: s.crashReason,
    };
  }
  if (s.phase === 'LANDED' && s.stopped) {
    return {
      outcome: 'landed',
      flightTime: s.flightTime,
      verticalSpeed: s.touchdown?.vy ?? 0,
      landingScore: s.score ?? 0,
      crashReason: null,
    };
  }
  return null;
}

/** Advance the simulation by `dt` seconds (use a fixed dt, e.g. 1/60). */
export function step(
  prev: FlightState,
  input: FlightInput,
  dt: number,
  cfg: FlightConfig = DEFAULT_CONFIG,
): FlightState {
  if (isFinished(prev)) return prev;

  const s: FlightState = { ...prev };
  s.time += dt;

  // First press of the throttle starts the takeoff roll.
  if (s.phase === 'PARKED' && input.throttle) s.phase = 'TAKEOFF_ROLL';

  if (isAirborne(s)) stepAirborne(s, input, dt, cfg);
  else stepGround(s, input, dt, cfg);
  return s;
}

/** Forward speed update shared by ground and air. Mutates `s` (a private copy). */
function updateSpeed(
  s: FlightState,
  thrust: boolean,
  extraDecel: number,
  dt: number,
  cfg: FlightConfig,
): void {
  let accel = 0;
  if (thrust) accel += cfg.thrustAccel;
  // Quadratic drag caps the top speed.
  accel -= cfg.dragCoeff * s.speed * s.speed;
  // Climbing trades speed for height; diving gives speed back.
  accel -= cfg.climbSpeedLoss * cfg.gravity * Math.sin(s.pitch);
  accel -= extraDecel;
  s.speed = Math.max(0, s.speed + accel * dt);
}

function stepGround(
  s: FlightState,
  input: FlightInput,
  dt: number,
  cfg: FlightConfig,
): void {
  const braking = s.phase === 'LANDED';

  // After landing the autopilot brakes and throttle is ignored.
  const resist = s.speed > 0 ? (braking ? cfg.brakeDecel : cfg.groundFriction) : 0;
  updateSpeed(s, !braking && input.throttle, resist, dt, cfg);

  // Move along the runway. Yaw is locked on the ground so this is a straight line.
  s.x += s.speed * Math.sin(s.yaw) * dt;
  s.z += s.speed * Math.cos(s.yaw) * dt;

  // The nose can only be raised once we are fast enough to rotate.
  const canRotate = s.phase === 'TAKEOFF_ROLL' && s.speed >= cfg.rotateSpeed;
  if (canRotate) {
    s.pitch = clamp(s.pitch + input.pitch * cfg.pitchRate * dt, 0, cfg.maxPitch);
  } else {
    s.pitch = approach(s.pitch, 0, cfg.pitchRate * dt);
  }
  s.roll = approach(s.roll, 0, cfg.rollRate * dt);
  s.y = 0;
  s.vy = 0;

  // Ran out of runway: crash.
  if (s.z > cfg.runway.length && s.phase !== 'PARKED') {
    s.phase = 'CRASHED';
    s.crashReason = 'runway overrun';
    return;
  }

  if (s.phase === 'LANDED' && s.speed <= 0.01) {
    s.speed = 0;
    s.stopped = true;
    return;
  }

  // Liftoff: fast enough AND nose raised enough.
  if (canRotate && s.pitch >= cfg.liftoffPitch) {
    s.phase = 'AIRBORNE';
    s.y = 0.1;
    // Start with at least a small positive climb so we do not bounce straight back.
    s.vy = Math.max(1, s.speed * Math.sin(s.pitch - cfg.trimPitch));
  }
}

function stepAirborne(
  s: FlightState,
  input: FlightInput,
  dt: number,
  cfg: FlightConfig,
): void {
  // Lift fraction: 1 at/above stall speed, falling off as speed drops.
  const ratio = clamp(s.speed / cfg.stallSpeed, 0, 1);
  const lift = ratio * ratio;

  // Pitch: player input, plus a nose-drop when stalled (lift < 1).
  s.pitch += input.pitch * cfg.pitchRate * dt;
  s.pitch -= cfg.stallNoseDrop * (1 - lift) * dt;
  s.pitch = clamp(s.pitch, -cfg.maxPitch, cfg.maxPitch);

  // Roll follows the key (left/right/level), then banking turns the plane.
  s.roll = approach(s.roll, input.roll * cfg.maxRoll, cfg.rollRate * dt);
  const yawRate = clamp(
    (cfg.gravity * Math.tan(s.roll)) / Math.max(s.speed, cfg.minTurnSpeed),
    -cfg.maxYawRate,
    cfg.maxYawRate,
  );
  s.yaw = (((s.yaw + yawRate * dt) % TWO_PI) + TWO_PI) % TWO_PI;

  updateSpeed(s, input.throttle, 0, dt, cfg);

  // Vertical speed chases a target: climb/descent set by how far the nose is
  // above or below trim when there is lift, a steady sink when there is none.
  const vyTarget =
    lift * s.speed * Math.sin(s.pitch - cfg.trimPitch) - (1 - lift) * cfg.maxSink;
  s.vy += (vyTarget - s.vy) * Math.min(1, cfg.vertResponse * dt);

  // Integrate position (horizontal part of the velocity follows heading).
  const horizontal = s.speed * Math.cos(s.pitch);
  s.x += horizontal * Math.sin(s.yaw) * dt;
  s.z += horizontal * Math.cos(s.yaw) * dt;
  s.y += s.vy * dt;
  s.flightTime += dt;
  s.maxAltitude = Math.max(s.maxAltitude, s.y);

  // Soft ceiling.
  if (s.y > cfg.ceiling) {
    s.y = cfg.ceiling;
    s.vy = Math.min(s.vy, 0);
  }

  // Ground contact: judge the touchdown exactly once, right now.
  if (s.y <= 0) {
    resolveTouchdown(s, cfg);
    return;
  }

  // APPROACH is just a HUD hint, with hysteresis so it does not flicker.
  if (s.phase === 'AIRBORNE' && s.y < cfg.approachEnter && s.vy < -0.5) {
    s.phase = 'APPROACH';
  } else if (s.phase === 'APPROACH' && (s.y > cfg.approachExit || s.vy >= 0)) {
    s.phase = 'AIRBORNE';
  }
}

/** Collect every reason this touchdown is unacceptable (empty list = fine). */
function judgeTouchdown(s: FlightState, cfg: FlightConfig): TouchdownReport {
  const L = cfg.landing;
  const failures: string[] = [];
  if (-s.vy > L.maxSink) failures.push('hard landing');
  if (s.pitch > L.maxPitch) failures.push('nose too high');
  if (s.pitch < L.minPitch) failures.push('nose too low');
  if (Math.abs(s.roll) > L.maxRoll) failures.push('wings not level');
  if (s.speed > L.maxSpeed) failures.push('too fast');
  const onRunway =
    Math.abs(s.x) <= cfg.runway.halfWidth && s.z >= 0 && s.z <= cfg.runway.length;
  if (!onRunway) failures.push('missed the runway');
  return {
    vy: s.vy,
    pitch: s.pitch,
    roll: s.roll,
    speed: s.speed,
    offsetX: s.x,
    z: s.z,
    failures,
  };
}

/** 0..1000. Each factor is 0 (perfect) .. 1 (worst acceptable). */
function scoreTouchdown(t: TouchdownReport, cfg: FlightConfig): number {
  const L = cfg.landing;
  const f = (v: number) => clamp(v, 0, 1);
  const penalty =
    400 * f(-t.vy / L.maxSink) +
    250 * f(Math.abs(t.offsetX) / cfg.runway.halfWidth) +
    150 * f(Math.abs(t.pitch - L.idealPitch) / (L.maxPitch - L.idealPitch)) +
    100 * f(Math.abs(t.roll) / L.maxRoll) +
    100 * f(t.speed / L.maxSpeed);
  return Math.round(clamp(1000 - penalty, 0, 1000));
}

function resolveTouchdown(s: FlightState, cfg: FlightConfig): void {
  const report = judgeTouchdown(s, cfg);
  s.touchdown = report;
  s.y = 0;
  s.vy = 0;

  if (report.failures.length > 0) {
    s.phase = 'CRASHED';
    s.crashReason = report.failures.join(', ');
    s.score = 0;
    return;
  }

  // A gentle bump right after liftoff is a hop, not a landing: back to rolling.
  if (s.maxAltitude < cfg.landing.minAltitudeForLanding) {
    s.phase = 'TAKEOFF_ROLL';
    s.touchdown = null;
    return;
  }

  s.phase = 'LANDED';
  s.score = scoreTouchdown(report, cfg);
}
