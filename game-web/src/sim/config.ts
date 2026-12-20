// All tunable flight constants live here so the feel of the game can be
// adjusted without touching the physics code. Units: metres, seconds, radians.

export const DEG = Math.PI / 180;

export interface FlightConfig {
  gravity: number;
  /** Forward acceleration while Space is held (m/s^2). */
  thrustAccel: number;
  /** Quadratic drag: decel = dragCoeff * speed^2. Sets the top speed. */
  dragCoeff: number;
  /** Constant rolling resistance on the ground (m/s^2). */
  groundFriction: number;
  /** Deceleration applied automatically after a good landing (m/s^2). */
  brakeDecel: number;
  /** Below this airspeed lift fades and the plane stalls (m/s). */
  stallSpeed: number;
  /** Minimum ground speed at which the nose may be raised (m/s). */
  rotateSpeed: number;
  /**
   * Pitch at which the plane flies level (zero vertical speed). Pitch above
   * this climbs, pitch below it descends. Like a real wing's angle of attack,
   * it means a slightly nose-up attitude still gives a gentle sink for landing.
   */
  trimPitch: number;
  /** Nose-up pitch needed (at rotateSpeed) to leave the ground. Must exceed trimPitch. */
  liftoffPitch: number;
  /** Sink rate with zero lift, i.e. a full stall (m/s). */
  maxSink: number;
  /** How quickly vertical speed follows its target (1/s). */
  vertResponse: number;
  /** Nose-drop rate at full stall (rad/s). */
  stallNoseDrop: number;
  /** Fraction of gravity's pull that slows a climb (and speeds a dive). */
  climbSpeedLoss: number;
  pitchRate: number;
  maxPitch: number;
  maxRoll: number;
  rollRate: number;
  maxYawRate: number;
  /** Speed floor used in the turn-rate formula to avoid huge yaw rates. */
  minTurnSpeed: number;
  /** Hard altitude ceiling (m). */
  ceiling: number;
  runway: { length: number; halfWidth: number; startZ: number };
  /** Altitude below which a descending plane is in APPROACH, and where it exits. */
  approachEnter: number;
  approachExit: number;
  landing: {
    /** Max descent rate at touchdown (m/s, positive number). */
    maxSink: number;
    minPitch: number;
    maxPitch: number;
    /** Pitch that scores best. */
    idealPitch: number;
    maxRoll: number;
    maxSpeed: number;
    /** Must have climbed at least this high, otherwise touchdown is just a hop. */
    minAltitudeForLanding: number;
  };
}

export const DEFAULT_CONFIG: FlightConfig = {
  gravity: 9.81,
  thrustAccel: 8,
  dragCoeff: 8 / (90 * 90), // top speed about 90 m/s at full throttle, level flight
  groundFriction: 1.5,
  brakeDecel: 8,
  stallSpeed: 30,
  rotateSpeed: 38,
  trimPitch: 4 * DEG,
  liftoffPitch: 6 * DEG,
  maxSink: 40,
  vertResponse: 2,
  stallNoseDrop: 40 * DEG,
  climbSpeedLoss: 0.5,
  pitchRate: 30 * DEG,
  maxPitch: 60 * DEG,
  maxRoll: 45 * DEG,
  rollRate: 90 * DEG,
  maxYawRate: 40 * DEG,
  minTurnSpeed: 30,
  ceiling: 1500,
  runway: { length: 2000, halfWidth: 20, startZ: 50 },
  approachEnter: 150,
  approachExit: 200,
  landing: {
    maxSink: 3,
    minPitch: -2 * DEG,
    maxPitch: 12 * DEG,
    idealPitch: 2 * DEG,
    maxRoll: 5 * DEG,
    maxSpeed: 55,
    minAltitudeForLanding: 30,
  },
};
