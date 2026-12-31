const G = 9.80665;

/** High-pass cutoff. Low enough to keep long swell (14 s waves are 0.071 Hz). */
const CUTOFF_HZ = 0.02;
/** A longer gap than this (app in the background) restarts the integration. */
const MAX_GAP_SEC = 1;
/** Time constants to wait for the start-up transient to die away. */
const SETTLE_TIME_CONSTANTS = 5;
const MIN_RECORD_SEC = 20;
const RECORD_SEC = 120;
const MAX_GAIN_CORRECTION = 1.5;

/**
 * Vertical acceleration (up positive) whatever way the phone is held: the size of
 * the accelerometer vector less gravity. The sign convention of the device does
 * not matter. Sideways motion only has a second-order effect.
 */
export function verticalAccelMs2(ax: number, ay: number, az: number): number {
  return Math.hypot(ax, ay, az) - G;
}

export interface HeaveOutput {
  displacementM: number;
  velocityMs: number;
  filteredAccelMs2: number;
}

/**
 * Double integration with a first-order high-pass at each stage, which stops
 * accelerometer bias and drift from building up.
 */
export class ImuHeaveIntegrator {
  private readonly rcSec: number;
  private startMs: number | null = null;
  private prevTimeMs = 0;
  private prevRawAccel = 0;
  private accel = 0;
  private velocityMs = 0;
  private displacementM = 0;
  private readonly windowM: number[] = [];
  private readonly windowMs: number[] = [];

  constructor(cutoffHz = CUTOFF_HZ) {
    this.rcSec = 1 / (2 * Math.PI * Math.max(0.005, cutoffHz));
  }

  reset(): void {
    this.startMs = null;
    this.prevTimeMs = 0;
    this.prevRawAccel = 0;
    this.accel = 0;
    this.velocityMs = 0;
    this.displacementM = 0;
    this.windowM.length = 0;
    this.windowMs.length = 0;
  }

  update(verticalMs2: number, tMs: number): HeaveOutput {
    if (this.startMs === null || tMs - this.prevTimeMs > MAX_GAP_SEC * 1000) {
      this.reset();
      this.startMs = tMs;
      this.prevTimeMs = tMs;
      this.prevRawAccel = verticalMs2;
      return { displacementM: 0, velocityMs: 0, filteredAccelMs2: 0 };
    }

    const dtSec = Math.max(0.001, (tMs - this.prevTimeMs) / 1000);
    const alpha = this.rcSec / (this.rcSec + dtSec);

    const accel = alpha * (this.accel + verticalMs2 - this.prevRawAccel);
    const velocity = alpha * (this.velocityMs + 0.5 * (this.accel + accel) * dtSec);
    this.displacementM = alpha * (this.displacementM + 0.5 * (this.velocityMs + velocity) * dtSec);
    this.accel = accel;
    this.velocityMs = velocity;
    this.prevRawAccel = verticalMs2;
    this.prevTimeMs = tMs;

    if (tMs - this.startMs >= SETTLE_TIME_CONSTANTS * this.rcSec * 1000) {
      this.windowM.push(this.displacementM);
      this.windowMs.push(tMs);
      while (tMs - (this.windowMs[0] ?? tMs) > RECORD_SEC * 1000) {
        this.windowM.shift();
        this.windowMs.shift();
      }
    }

    return { displacementM: this.displacementM, velocityMs: velocity, filteredAccelMs2: accel };
  }

  /** Four standard deviations of heave, or null until there is enough settled record. */
  significantWaveHeightFromHeaveM(): number | null {
    const n = this.windowM.length;
    const spanMs = n ? (this.windowMs[n - 1] ?? 0) - (this.windowMs[0] ?? 0) : 0;
    if (spanMs < MIN_RECORD_SEC * 1000) return null;
    const mean = this.windowM.reduce((a, b) => a + b, 0) / n;
    const variance = this.windowM.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
    return 4 * Math.sqrt(variance) * this.filterCorrection(mean);
  }

  /** Puts back what the three filters took off at the measured wave period. */
  private filterCorrection(mean: number): number {
    const crossings: number[] = [];
    for (let i = 1; i < this.windowM.length; i++) {
      if ((this.windowM[i - 1] ?? 0) < mean && (this.windowM[i] ?? 0) >= mean) {
        crossings.push(this.windowMs[i] ?? 0);
      }
    }
    if (crossings.length < 2) return 1;
    const periodSec =
      ((crossings[crossings.length - 1] ?? 0) - (crossings[0] ?? 0)) / 1000 / (crossings.length - 1);
    const wRc = ((2 * Math.PI) / periodSec) * this.rcSec;
    const gain = (wRc / Math.sqrt(1 + wRc * wRc)) ** 3;
    return Math.min(MAX_GAIN_CORRECTION, 1 / gain);
  }

  getDisplacementWindow(): readonly number[] {
    return this.windowM;
  }
}
