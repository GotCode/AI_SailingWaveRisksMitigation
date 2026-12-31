import type { RiskLevel, RiskReport, SeaStateEstimate, VesselConfig } from './types.js';

const G = 9.80665;
const MS_TO_KT = 1.943844;
const KT_TO_MS = 1 / MS_TO_KT;

export function deepWaterWavelengthM(periodSec: number): number {
  return (G * periodSec * periodSec) / (2 * Math.PI);
}

export function deepWaterCelerityKt(periodSec: number): number {
  return ((G * periodSec) / (2 * Math.PI)) * MS_TO_KT;
}

export function encounterPeriodSec(
  truePeriodSec: number,
  speedKt: number,
  headingDeg: number,
  waveFromDeg: number
): { teSec: number; chiDeg: number } {
  const waveTravelDeg = (waveFromDeg + 180) % 360;
  const diff = Math.abs(((headingDeg - waveTravelDeg + 540) % 360) - 180);
  const rad = (diff * Math.PI) / 180;

  const L = deepWaterWavelengthM(truePeriodSec);
  const speedMs = speedKt * KT_TO_MS;
  const fTrue = 1 / truePeriodSec;
  const doppler = (speedMs * Math.cos(rad)) / L;
  const feHz = Math.max(0.01, Math.abs(fTrue - doppler));

  return { teSec: 1 / feHz, chiDeg: diff };
}

const MIN_WAVE_PERIOD_SEC = 3;
const MAX_WAVE_PERIOD_SEC = 20;
/** A wave steeper than this (height over length) has broken. */
const MAX_STEEPNESS = 1 / 7;
/** Allowance for measurement error around the longest period a following wave can give. */
const PEAK_TOLERANCE = 1.15;

/**
 * The reverse of encounterPeriodSec: every true wave period that would be felt as
 * feltSec at this speed and angle. With frequency f, felt frequency is |f - k f²|,
 * where k = 2π × speed towards down-wave / g. Following seas (k > 0) can give
 * up to three answers. Waves too steep to exist are dropped.
 */
export function possibleTruePeriodsSec(
  feltSec: number,
  hsM: number,
  speedKt: number,
  headingDeg: number,
  waveFromDeg: number
): number[] {
  const { chiDeg } = encounterPeriodSec(feltSec, speedKt, headingDeg, waveFromDeg);
  const k = (2 * Math.PI * speedKt * KT_TO_MS * Math.cos((chiDeg * Math.PI) / 180)) / G;
  const fe = 1 / feltSec;

  const freqs: number[] = [];
  if (Math.abs(k) < 1e-6) {
    freqs.push(fe);
  } else if (k < 0) {
    freqs.push((-1 + Math.sqrt(1 - 4 * k * fe)) / (-2 * k));
  } else {
    const d = 1 - 4 * k * fe;
    if (d >= 0) freqs.push((1 - Math.sqrt(d)) / (2 * k), (1 + Math.sqrt(d)) / (2 * k));
    else if (4 * k * fe <= PEAK_TOLERANCE) freqs.push(1 / (2 * k));
    // Boat overtaking the waves
    freqs.push((1 + Math.sqrt(1 + 4 * k * fe)) / (2 * k));
  }

  const periods = freqs.map((f) => 1 / f);
  const inRange = periods.filter((t) => t >= MIN_WAVE_PERIOD_SEC && t <= MAX_WAVE_PERIOD_SEC);
  const unbroken = inRange.filter((t) => hsM / deepWaterWavelengthM(t) <= MAX_STEEPNESS);
  if (unbroken.length) return unbroken;
  if (inRange.length) return inRange;
  return periods.map((t) => Math.max(MIN_WAVE_PERIOD_SEC, Math.min(MAX_WAVE_PERIOD_SEC, t)));
}

export function estimateHeightFromHorizon(
  cameraHeightM: number,
  fovVerticalDeg: number,
  crestOffsetNorm: number,
  distanceToCrestM = 80
): number {
  const halfFovRad = ((fovVerticalDeg * 0.5) * Math.PI) / 180;
  const elevationAngleRad = crestOffsetNorm * halfFovRad;
  const crestHeightAboveCam = distanceToCrestM * Math.tan(elevationAngleRad);
  return Math.max(0.2, cameraHeightM + crestHeightAboveCam);
}

export type WaveHeightSource = 'measured' | 'typed' | 'camera' | 'none';

/**
 * Picks the wave height to assess risk on. A measurement can raise the typed
 * figure but never lower it, so a poor reading cannot hide a big sea. The camera
 * is used only when nothing is typed.
 */
export function chooseWaveHeightM(
  measuredM: number | null,
  typedM: number,
  cameraM: number | null
): { hsM: number; source: WaveHeightSource } {
  let best: { hsM: number; source: WaveHeightSource } =
    typedM > 0
      ? { hsM: typedM, source: 'typed' }
      : cameraM !== null
        ? { hsM: cameraM, source: 'camera' }
        : { hsM: 0, source: 'none' };
  if (measuredM !== null && measuredM > best.hsM) best = { hsM: measuredM, source: 'measured' };
  return best;
}

/** Longest period taken from the motion: a boat nearly keeping pace with the waves feels long ones. */
const MAX_FELT_PERIOD_SEC = 45;

export function estimatePeriodFromSeries(values: readonly number[], sampleHz: number): number {
  return measurePeriodFromSeries(values, sampleHz) ?? 8;
}

/** Mean time between upward zero crossings, or null when there is too little to time. */
export function measurePeriodFromSeries(values: readonly number[], sampleHz: number): number | null {
  if (values.length < sampleHz * 4) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const centered = values.map((v) => v - mean);

  const crossings: number[] = [];
  for (let i = 1; i < centered.length; i++) {
    const prev = centered[i - 1] ?? 0;
    const curr = centered[i] ?? 0;
    if (prev < 0 && curr >= 0) {
      crossings.push(i / sampleHz);
    }
  }
  if (crossings.length < 2) return null;

  const periods: number[] = [];
  for (let i = 1; i < crossings.length; i++) {
    const prevT = crossings[i - 1] ?? 0;
    const currT = crossings[i] ?? 0;
    const dt = currT - prevT;
    if (dt >= 2 && dt <= MAX_FELT_PERIOD_SEC) periods.push(dt);
  }
  if (!periods.length) return null;
  return periods.reduce((a, b) => a + b, 0) / periods.length;
}

export function evaluateCatamaranRisk(
  vessel: VesselConfig,
  speedKt: number,
  sea: SeaStateEstimate
): RiskReport {
  const chiRad = (sea.relativeWaveDirDeg * Math.PI) / 180;
  const speedAlongWaveKt = speedKt * Math.cos(chiRad);
  const cKt = sea.waveCelerityKt;
  const steepness = sea.significantWaveHeightM / Math.max(1, sea.wavelengthM);
  const lenRatio = sea.wavelengthM / Math.max(1, vessel.lengthMeters);

  const followingFactor = Math.max(0, Math.cos(chiRad));
  const speedRatio = speedAlongWaveKt / Math.max(1, cKt);
  const surfSpeedMatch = speedRatio >= 0.65 ? Math.min(1, (speedRatio - 0.5) * 1.6) : 0;
  // Long waves can be surfed too; the steepness term already plays down long, gentle swell
  const surfLenMatch = lenRatio >= 0.6 ? 1 : 0.45;
  const surfRidingScore = Math.min(
    100,
    Math.round(followingFactor * surfSpeedMatch * surfLenMatch * Math.min(1.4, steepness * 26) * 100)
  );

  const pitchpoleScore = Math.min(
    100,
    Math.round(
      Math.min(1, steepness * 22) *
        (lenRatio >= 0.7 && lenRatio <= 2.0 ? 1.15 : 0.6) *
        (0.5 + 0.5 * followingFactor) *
        100
    )
  );

  const beamExposure = Math.sin(chiRad);
  const periodDelta = Math.abs(sea.encounterPeriodSec - vessel.naturalRollPeriodSec);
  const resonance = Math.max(0, 1 - periodDelta / 2.5);
  const slamResonanceScore = Math.min(
    100,
    Math.round(beamExposure * (0.35 + 0.65 * resonance) * Math.min(1.3, sea.significantWaveHeightM / 3.5) * 100)
  );

  const maxScore = Math.max(surfRidingScore, pitchpoleScore, slamResonanceScore);
  const overallLevel: RiskLevel =
    maxScore >= 75 ? 'CRITICAL' : maxScore >= 50 ? 'HIGH' : maxScore >= 25 ? 'MODERATE' : 'LOW';

  let advisory = 'Maintain watch and monitor apparent wind shifts.';
  if (surfRidingScore >= pitchpoleScore && surfRidingScore >= slamResonanceScore && surfRidingScore >= 45) {
    advisory = 'Reduce downwind drive early; consider reefing/drogue before surfing locks in.';
  } else if (pitchpoleScore >= slamResonanceScore && pitchpoleScore >= 45) {
    advisory = 'Trim weight aft, shorten sail, and avoid steep following crest acceleration.';
  } else if (slamResonanceScore >= 45) {
    advisory = 'Alter course 15-30 deg or adjust speed to break encounter-period resonance.';
  }

  return { surfRidingScore, pitchpoleScore, slamResonanceScore, overallLevel, advisory };
}
