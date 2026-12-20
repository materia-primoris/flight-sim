// Shared types for the flight simulation core.
// This module is PURE: no DOM, no Three.js. That keeps it unit-testable in CI.
//
// Coordinate system (world units are metres):
//   x = east, y = up, z = north. Heading (yaw) 0 = north (+z), increasing
//   clockwise seen from above, so a RIGHT turn increases yaw.
//   The runway runs along +z. The renderer maps this to Three.js with
//   three.z = -sim.z (north is "into the screen"), x and y unchanged.
//   Angles are radians. Roll > 0 = right wing down. Pitch > 0 = nose up.

/** Game phases. TOUCHDOWN is not a phase: it is an event judged inside one step. */
export type Phase =
  | 'PARKED'        // on the runway, not moving, waiting for throttle
  | 'TAKEOFF_ROLL'  // on the ground, accelerating (or hopped back down)
  | 'AIRBORNE'      // free flight
  | 'APPROACH'      // airborne, low and descending (HUD hint only)
  | 'LANDED'        // good touchdown, rolling out / braking
  | 'CRASHED';      // terminal: failed touchdown, overrun, etc.

/** One frame of player input, already reduced to simple numbers. */
export interface FlightInput {
  /** Space bar held. */
  throttle: boolean;
  /** +1 = Up arrow (nose up), -1 = Down arrow (nose down), 0 = none. */
  pitch: -1 | 0 | 1;
  /** +1 = Right arrow (bank + turn right), -1 = Left arrow, 0 = none. */
  roll: -1 | 0 | 1;
}

/** Snapshot of the plane at the moment it touched the ground. */
export interface TouchdownReport {
  /** Vertical speed in m/s; negative = descending. */
  vy: number;
  pitch: number;
  roll: number;
  /** Airspeed in m/s. */
  speed: number;
  /** Distance from runway centreline in metres (signed). */
  offsetX: number;
  /** Position along the runway in metres. */
  z: number;
  /** Empty when the touchdown was acceptable. */
  failures: string[];
}

/** Complete simulation state. step() never mutates it; it returns a new one. */
export interface FlightState {
  phase: Phase;
  x: number;
  y: number;
  z: number;
  /** Airspeed along the nose, m/s (never negative). */
  speed: number;
  pitch: number;
  roll: number;
  yaw: number;
  /** Vertical velocity, m/s. */
  vy: number;
  /** Total simulated seconds since start. */
  time: number;
  /** Seconds spent in the air (liftoff to touchdown). */
  flightTime: number;
  /** Highest altitude reached, used to tell a real flight from a hop. */
  maxAltitude: number;
  /** True once a LANDED plane has come to a complete stop. */
  stopped: boolean;
  crashReason: string | null;
  touchdown: TouchdownReport | null;
  /** 0..1000 once landed, 0 when crashed, null while still in progress. */
  score: number | null;
}

/** What gets posted to scores-api when a flight ends. */
export interface FlightResult {
  outcome: 'landed' | 'crashed';
  flightTime: number;
  verticalSpeed: number;
  landingScore: number;
  crashReason: string | null;
}
