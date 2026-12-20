import { describe, expect, it } from 'vitest';
import { FixedStepper } from './stepper';

describe('FixedStepper', () => {
  it('runs one step per 1/60 s', () => {
    const st = new FixedStepper();
    let n = 0;
    st.advance(1 / 60, () => n++);
    expect(n).toBe(1);
  });

  it('accumulates small frames until a full step is available', () => {
    const st = new FixedStepper();
    let n = 0;
    st.advance(0.005, () => n++);
    st.advance(0.005, () => n++);
    expect(n).toBe(0);
    st.advance(0.01, () => n++);
    expect(n).toBe(1);
  });

  it('runs several steps for a long frame', () => {
    const st = new FixedStepper();
    let n = 0;
    st.advance(0.1, () => n++);
    expect(n).toBe(6);
  });

  it('caps huge frames (tab was in background)', () => {
    const st = new FixedStepper();
    let n = 0;
    st.advance(10, () => n++);
    expect(n).toBe(15); // 0.25 s / (1/60)
  });

  it('returns the leftover fraction for interpolation', () => {
    const st = new FixedStepper();
    const alpha = st.advance(1.5 / 60, () => {});
    expect(alpha).toBeCloseTo(0.5, 5);
  });
});
