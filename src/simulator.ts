import { encounterPeriodSec } from './physics.js';

export interface Scenario {
  id: string;
  name: string;
  hsM: number;
  /** Period of the wave itself, as a moored observer would time it. */
  wavePeriodSec: number;
  speedKt: number;
  headingDeg: number;
  waveFromDeg: number;
}

export const SCENARIOS: readonly Scenario[] = [
  { id: 'calm', name: 'Calm, beam sea', hsM: 0.3, wavePeriodSec: 5, speedKt: 6, headingDeg: 90, waveFromDeg: 0 },
  { id: 'beam', name: 'Moderate beam sea', hsM: 2, wavePeriodSec: 6, speedKt: 7, headingDeg: 90, waveFromDeg: 0 },
  { id: 'head', name: 'Rough head sea', hsM: 3, wavePeriodSec: 9, speedKt: 7, headingDeg: 0, waveFromDeg: 0 },
  { id: 'following', name: 'Steep following sea', hsM: 4.5, wavePeriodSec: 8, speedKt: 12, headingDeg: 180, waveFromDeg: 0 },
  { id: 'quarter', name: 'Heavy quartering sea', hsM: 5.5, wavePeriodSec: 9, speedKt: 10, headingDeg: 145, waveFromDeg: 0 },
];

/** Period the boat, and so the phone, rises and falls with in this scenario. */
export function feltPeriodSec(s: Scenario): number {
  return encounterPeriodSec(s.wavePeriodSec, s.speedKt, s.headingDeg, s.waveFromDeg).teSec;
}

/** Accelerometer reading (gravity included) of a phone lying flat, riding one regular wave. */
export function simulatedReading(s: Scenario, tSec: number): { ax: number; ay: number; az: number } {
  const omega = (2 * Math.PI) / feltPeriodSec(s);
  const amplitudeM = s.hsM / (2 * Math.SQRT2);
  return { ax: 0, ay: 0, az: 9.80665 - omega * omega * amplitudeM * Math.sin(omega * tSec) };
}
