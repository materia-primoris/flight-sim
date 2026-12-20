// Keyboard -> FlightInput. Keeps track of which keys are currently held and
// turns them into the simple numbers the simulation expects.

import type { FlightInput } from './sim';

// Keys the game owns. We stop the browser from scrolling the page with them.
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class Keyboard {
  private held = new Set<string>();

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      this.held.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    // If the tab loses focus we never see keyup, so release everything.
    target.addEventListener('blur', () => this.held.clear());
  }

  /** Current input snapshot. Opposite keys held together cancel out. */
  read(): FlightInput {
    const axis = (neg: string, pos: string): -1 | 0 | 1 =>
      ((this.held.has(pos) ? 1 : 0) - (this.held.has(neg) ? 1 : 0)) as -1 | 0 | 1;
    return {
      throttle: this.held.has('Space'),
      // Joystick style: Down arrow = pull back = nose UP, Up arrow = push forward = nose DOWN.
      pitch: axis('ArrowUp', 'ArrowDown'),
      roll: axis('ArrowLeft', 'ArrowRight'), // Right arrow = bank/turn right
    };
  }
}
