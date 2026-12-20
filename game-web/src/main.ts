// Entry point: wires input -> simulation -> renderer + HUD, in a game loop.

import { FixedStepper, createInitialState, isFinished, step, toResult } from './sim';
import type { FlightResult } from './sim';
import { Keyboard } from './input';
import { World } from './render/world';
import { Hud } from './hud';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const world = new World(canvas);
const hud = new Hud();
const keys = new Keyboard();
const stepper = new FixedStepper(); // physics at a fixed 60 Hz

let state = createInitialState();
let reported = false; // make sure each flight is reported once

/** Called once when a flight ends. The scores-api call plugs in here later. */
function onFlightFinished(result: FlightResult): void {
  console.info('flight finished', result);
}

// R restarts after the flight has ended.
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyR' && isFinished(state)) {
    state = createInitialState();
    reported = false;
    hud.showHint('Hold SPACE to start the take-off roll.<br>At 140 km/h pull DOWN (stick back) to lift off.');
  }
});

let last = performance.now();
function frame(now: number): void {
  const frameDt = (now - last) / 1000;
  last = now;

  // Run as many fixed physics steps as the elapsed time requires.
  stepper.advance(frameDt, (dt) => {
    state = step(state, keys.read(), dt);
  });

  if (isFinished(state) && !reported) {
    reported = true;
    const result = toResult(state);
    if (result) {
      hud.showResult(result);
      onFlightFinished(result);
    }
  }

  world.update(state);
  world.render();
  hud.update(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
