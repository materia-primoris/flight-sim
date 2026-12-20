// DOM heads-up display: numbers, phase label, stall warning and end-of-flight
// message. Contains no game logic, it only formats what the sim reports.

import { DEFAULT_CONFIG, type FlightConfig, type FlightResult, type FlightState } from './sim';

const byId = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id} in index.html`);
  return el;
};

const PHASE_LABEL: Record<FlightState['phase'], string> = {
  PARKED: 'READY',
  TAKEOFF_ROLL: 'TAKEOFF ROLL',
  AIRBORNE: 'AIRBORNE',
  APPROACH: 'APPROACH',
  LANDED: 'LANDED',
  CRASHED: 'CRASHED',
};

export class Hud {
  private speed = byId('hud-speed');
  private alt = byId('hud-alt');
  private vs = byId('hud-vs');
  private pitch = byId('hud-pitch');
  private phase = byId('hud-phase');
  private warn = byId('hud-warn');
  private msg = byId('hud-msg');

  constructor(private cfg: FlightConfig = DEFAULT_CONFIG) {
    this.showHint('Hold SPACE to start the take-off roll.<br>At 140 km/h pull DOWN (stick back) to lift off.');
  }

  update(s: FlightState): void {
    this.speed.textContent = String(Math.round(s.speed * 3.6)); // m/s -> km/h
    this.alt.textContent = String(Math.max(0, Math.round(s.y)));
    this.vs.textContent = s.vy.toFixed(1);
    this.pitch.textContent = String(Math.round((s.pitch * 180) / Math.PI));
    this.phase.textContent = PHASE_LABEL[s.phase];

    const airborne = s.phase === 'AIRBORNE' || s.phase === 'APPROACH';
    this.warn.textContent = airborne && s.speed < this.cfg.stallSpeed ? 'STALL' : '';
    if (s.phase !== 'PARKED' && this.msg.dataset.kind === 'hint') this.hide();
  }

  /** Shown when the sim reports a finished flight. */
  showResult(r: FlightResult): void {
    this.msg.dataset.kind = 'result';
    this.msg.style.display = 'block';
    this.msg.innerHTML =
      r.outcome === 'landed'
        ? `LANDED<br>Score ${r.landingScore} / 1000<br>Flight time ${r.flightTime.toFixed(0)} s<br><small>Press R to fly again</small>`
        : `CRASHED: ${r.crashReason ?? 'unknown'}<br><small>Press R to try again</small>`;
  }

  hide(): void {
    this.msg.style.display = 'none';
    this.msg.dataset.kind = '';
  }

  showHint(html: string): void {
    this.msg.dataset.kind = 'hint';
    this.msg.style.display = 'block';
    this.msg.innerHTML = html;
  }
}
