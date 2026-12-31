import {
  deepWaterCelerityKt,
  deepWaterWavelengthM,
  encounterPeriodSec,
  measurePeriodFromSeries,
  possibleTruePeriodsSec,
  evaluateCatamaranRisk,
} from './physics.js';
import type { RiskReport, SeaStateEstimate, VesselConfig } from './types.js';

/** Wave period assumed until one has been measured. */
const DEFAULT_PERIOD_SEC = 8;

/**
 * Wave height, motion and boat data to wave estimates and risk. Used live and in simulation.
 *
 * The motion gives the period felt on board (encounter period). In a following sea
 * more than one kind of wave can give the same felt period, so each is assessed and
 * the one with the highest risk is reported.
 */
export function assessSea(
  vessel: VesselConfig,
  heaveWindowM: readonly number[],
  hsM: number,
  speedKt: number,
  headingDeg: number,
  waveFromDeg: number
): { sea: SeaStateEstimate; risk: RiskReport; periodOptionsSec: number[] } {
  const feltSec = measurePeriodFromSeries(heaveWindowM, 60);
  const periodOptionsSec =
    feltSec === null
      ? [DEFAULT_PERIOD_SEC]
      : possibleTruePeriodsSec(feltSec, hsM, speedKt, headingDeg, waveFromDeg);

  const assessed = periodOptionsSec.map((trueT) => {
    const { teSec, chiDeg } = encounterPeriodSec(trueT, speedKt, headingDeg, waveFromDeg);
    const sea: SeaStateEstimate = {
      significantWaveHeightM: hsM,
      trueWavePeriodSec: trueT,
      encounterPeriodSec: feltSec ?? teSec,
      wavelengthM: deepWaterWavelengthM(trueT),
      waveCelerityKt: deepWaterCelerityKt(trueT),
      relativeWaveDirDeg: chiDeg,
    };
    return { sea, risk: evaluateCatamaranRisk(vessel, speedKt, sea) };
  });

  const worst = (r: RiskReport) => Math.max(r.surfRidingScore, r.pitchpoleScore, r.slamResonanceScore);
  return { ...assessed.reduce((a, b) => (worst(b.risk) > worst(a.risk) ? b : a)), periodOptionsSec };
}
