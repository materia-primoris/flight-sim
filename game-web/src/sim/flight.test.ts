// Unit tests for the pure flight model. No rendering involved.
import { describe, expect, it } from 'vitest';
import {
  DEG,
  DEFAULT_CONFIG as C,
  createInitialState,
  isFinished,
  step,
  toResult,
  type FlightInput,
  type FlightState,
} from './index';

const DT = 1 / 60;
const NONE: FlightInput = { throttle: false, pitch: 0, roll: 0 };

/** Run `seconds` of simulation with a constant input; stop early if finished. */
function run(s: FlightState, input: FlightInput, seconds: number): FlightState {
  let cur = s;
  for (let i = 0; i < Math.round(seconds / DT) && !isFinished(cur); i++) {
    cur = step(cur, input, DT);
  }
  return cur;
}

/** Build an airborne state quickly for landing / stall scenarios. */
function airborne(over: Partial<FlightState> = {}): FlightState {
  return {
    ...createInitialState(),
    phase: 'AIRBORNE',
    z: 500,
    y: 3,
    speed: 45,
    pitch: 2 * DEG,
    vy: -1.5,
    maxAltitude: 100, // pretend a real flight happened
    flightTime: 60,
    ...over,
  };
}

describe('ground / takeoff', () => {
  it('starts parked on the runway', () => {
    const s = createInitialState();
    expect(s.phase).toBe('PARKED');
    expect(s.z).toBe(C.runway.startZ);
    expect(s.speed).toBe(0);
  });

  it('stays parked without throttle', () => {
    const s = run(createInitialState(), NONE, 5);
    expect(s.phase).toBe('PARKED');
    expect(s.speed).toBe(0);
  });

  it('accelerates on throttle, then slows when released', () => {
    const fast = run(createInitialState(), { ...NONE, throttle: true }, 3);
    expect(fast.phase).toBe('TAKEOFF_ROLL');
    expect(fast.speed).toBeGreaterThan(15);
    const slow = run(fast, NONE, 3);
    expect(slow.speed).toBeLessThan(fast.speed);
  });

  it('does not lift off without pulling the nose up', () => {
    const s = run(createInitialState(), { ...NONE, throttle: true }, 12);
    expect(s.speed).toBeGreaterThan(C.rotateSpeed);
    expect(s.phase).toBe('TAKEOFF_ROLL');
    expect(s.y).toBe(0);
  });

  it('ignores pitch input below rotation speed', () => {
    const s = run(createInitialState(), { throttle: true, pitch: 1, roll: 0 }, 1);
    expect(s.speed).toBeLessThan(C.rotateSpeed);
    expect(s.pitch).toBe(0);
  });

  it('takes off and climbs with a simple pilot: full throttle, rotate to 12 degrees', () => {
    let s = createInitialState();
    for (let i = 0; i < 40 / DT; i++) {
      // Pull the nose up until it reaches 12 degrees, then hold it there.
      const pitch = s.speed >= C.rotateSpeed && s.pitch < 12 * DEG ? 1 : 0;
      s = step(s, { throttle: true, pitch, roll: 0 }, DT);
    }
    expect(['AIRBORNE', 'APPROACH']).toContain(s.phase);
    expect(s.y).toBeGreaterThan(100);
  });

  it('crashes if it runs off the end of the runway', () => {
    const start: FlightState = { ...createInitialState(), phase: 'TAKEOFF_ROLL', z: C.runway.length - 5, speed: 20 };
    const s = run(start, { ...NONE, throttle: true }, 2);
    expect(s.phase).toBe('CRASHED');
    expect(s.crashReason).toBe('runway overrun');
  });
});

describe('in-flight maneuvers', () => {
  it('right key banks right and increases heading', () => {
    const s = run(airborne({ y: 500, vy: 0, pitch: 0 }), { throttle: true, pitch: 0, roll: 1 }, 3);
    expect(s.roll).toBeGreaterThan(20 * DEG);
    expect(s.yaw).toBeGreaterThan(0);
    expect(s.yaw).toBeLessThan(Math.PI); // turned right, did not wrap around
  });

  it('left key banks left and decreases heading (wraps below 2*PI)', () => {
    const s = run(airborne({ y: 500, vy: 0, pitch: 0 }), { throttle: true, pitch: 0, roll: -1 }, 3);
    expect(s.roll).toBeLessThan(-20 * DEG);
    expect(s.yaw).toBeGreaterThan(Math.PI);
  });

  it('levels the wings when the key is released', () => {
    const banked = run(airborne({ y: 500, vy: 0, pitch: 0 }), { throttle: true, pitch: 0, roll: 1 }, 2);
    const level = run(banked, { throttle: true, pitch: 0, roll: 0 }, 2);
    expect(Math.abs(level.roll)).toBeLessThan(0.001);
  });

  it('pitch up climbs and pitch down descends', () => {
    const base = airborne({ y: 500, vy: 0, pitch: 0, speed: 60 });
    const up = run(base, { throttle: true, pitch: 1, roll: 0 }, 2);
    const down = run(base, { throttle: true, pitch: -1, roll: 0 }, 2);
    expect(up.y).toBeGreaterThan(base.y);
    expect(down.y).toBeLessThan(base.y);
  });

  it('stalls when too slow: nose drops and the plane sinks', () => {
    const s = run(airborne({ y: 800, speed: 15, pitch: 10 * DEG, vy: 0 }), NONE, 2);
    expect(s.pitch).toBeLessThan(10 * DEG);
    expect(s.vy).toBeLessThan(-10);
  });

  it('is deterministic: same inputs give the same state', () => {
    const a = run(createInitialState(), { throttle: true, pitch: 1, roll: 0 }, 10);
    const b = run(createInitialState(), { throttle: true, pitch: 1, roll: 0 }, 10);
    expect(a).toEqual(b);
  });

  it('does not mutate the previous state', () => {
    const before = createInitialState();
    const frozen = JSON.stringify(before);
    step(before, { ...NONE, throttle: true }, DT);
    expect(JSON.stringify(before)).toBe(frozen);
  });
});

describe('landing', () => {
  it('a gentle centred touchdown lands, brakes to a stop, and scores well', () => {
    let s = run(airborne(), NONE, 5);
    expect(s.phase).toBe('LANDED');
    expect(s.touchdown?.failures).toEqual([]);
    expect(s.score).toBeGreaterThan(500);
    s = run(s, NONE, 20);
    expect(s.stopped).toBe(true);
    const r = toResult(s);
    expect(r?.outcome).toBe('landed');
    expect(r?.landingScore).toBe(s.score);
  });

  it('a hard touchdown crashes', () => {
    const s = run(airborne({ vy: -9, y: 1 }), NONE, 2);
    expect(s.phase).toBe('CRASHED');
    expect(s.crashReason).toContain('hard landing');
    expect(toResult(s)?.landingScore).toBe(0);
  });

  it('touching down off the runway crashes', () => {
    const s = run(airborne({ x: 200 }), NONE, 5);
    expect(s.phase).toBe('CRASHED');
    expect(s.crashReason).toContain('missed the runway');
  });

  it('touching down banked crashes', () => {
    const s = run(airborne({ roll: 20 * DEG }), { ...NONE, roll: 1 }, 5);
    expect(s.phase).toBe('CRASHED');
  });

  it('a good bump right after liftoff is a hop, not a landing', () => {
    const s = run(airborne({ maxAltitude: 5 }), NONE, 5);
    expect(s.phase).toBe('TAKEOFF_ROLL');
    expect(s.touchdown).toBeNull();
  });

  it('a centred, gentle landing outscores an off-centre, harder one', () => {
    const good = run(airborne({ x: 0, vy: -1 }), NONE, 5);
    const worse = run(airborne({ x: 15, vy: -2.5 }), NONE, 5);
    expect(good.score!).toBeGreaterThan(worse.score!);
  });

  it('finished states are frozen', () => {
    const crashed = run(airborne({ vy: -9, y: 1 }), NONE, 2);
    expect(step(crashed, { ...NONE, throttle: true }, DT)).toBe(crashed);
  });

  it('reports no result while the flight is in progress', () => {
    expect(toResult(createInitialState())).toBeNull();
  });
});
