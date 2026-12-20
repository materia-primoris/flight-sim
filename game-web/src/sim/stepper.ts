// Fixed-timestep accumulator. Rendering runs at whatever frame rate the browser
// gives us, but physics always advances in equal slices, so results do not
// depend on frame rate.

export class FixedStepper {
  private acc = 0;

  constructor(
    /** Physics step in seconds (default 60 Hz). */
    readonly stepSize = 1 / 60,
    /** Longest frame we will honour; stops a "spiral of death" after a tab stall. */
    readonly maxFrame = 0.25,
  ) {}

  /**
   * Feed one rendered frame's elapsed time. Calls `run(stepSize)` zero or more
   * times. Returns the leftover fraction (0..1) of a step, for render interpolation.
   */
  advance(frameDt: number, run: (dt: number) => void): number {
    this.acc += Math.min(Math.max(frameDt, 0), this.maxFrame);
    // Small epsilon avoids losing a step to floating-point error.
    while (this.acc + 1e-9 >= this.stepSize) {
      run(this.stepSize);
      this.acc -= this.stepSize;
    }
    return Math.max(0, this.acc) / this.stepSize;
  }
}
