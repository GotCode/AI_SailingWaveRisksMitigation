import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSeaStateCsv, buildSeaStateGpx } from '../src/export.js';
import { ImuHeaveIntegrator, verticalAccelMs2 } from '../src/heave.js';
import {
  chooseWaveHeightM,
  deepWaterCelerityKt,
  deepWaterWavelengthM,
  encounterPeriodSec,
  estimateHeightFromHorizon,
  estimatePeriodFromSeries,
  evaluateCatamaranRisk,
  possibleTruePeriodsSec,
} from '../src/physics.js';
import { assessSea } from '../src/pipeline.js';
import { SCENARIOS, simulatedReading, type Scenario } from '../src/simulator.js';
import type { SeaStateLogEntry, VesselConfig } from '../src/types.js';

const CAT_44: VesselConfig = {
  lengthMeters: 13.4,
  beamMeters: 7.7,
  cameraHeightMeters: 3.2,
  fovVerticalDeg: 52,
  naturalRollPeriodSec: 3.4,
};

test('AC-1: Deep-water dispersion wavelength and celerity scale accurately', () => {
  const l10 = deepWaterWavelengthM(10);
  const c10 = deepWaterCelerityKt(10);
  assert.ok(l10 > 150 && l10 < 162);
  assert.ok(c10 > 29.5 && c10 < 31.2);
});

test('AC-2: Encounter period shortens in head seas and lengthens in following seas', () => {
  const head = encounterPeriodSec(10, 10, 180, 180);
  const following = encounterPeriodSec(10, 10, 180, 0);
  assert.ok(head.teSec < 10);
  assert.ok(following.teSec > 10);
  assert.equal(head.chiDeg, 180);
  assert.equal(following.chiDeg, 0);
});

test('AC-3: Horizon-offset height estimate increases when crest is above horizon', () => {
  const below = estimateHeightFromHorizon(3.2, 52, -0.1, 80);
  const above = estimateHeightFromHorizon(3.2, 52, 0.25, 80);
  assert.ok(above > below);
});

test('AC-4: Risk engine escalates surf-riding in fast following steep seas', () => {
  const period = 7;
  const { teSec, chiDeg } = encounterPeriodSec(period, 18, 180, 0);
  const report = evaluateCatamaranRisk(CAT_44, 18, {
    significantWaveHeightM: 4.5,
    trueWavePeriodSec: period,
    encounterPeriodSec: teSec,
    wavelengthM: deepWaterWavelengthM(period),
    waveCelerityKt: deepWaterCelerityKt(period),
    relativeWaveDirDeg: chiDeg,
  });
  assert.ok(report.surfRidingScore >= 50);
  assert.ok(report.overallLevel === 'HIGH' || report.overallLevel === 'CRITICAL');
});

test('AC-5: IMU heave integrator suppresses DC bias and recovers synthetic wave period', () => {
  const hz = 60;
  const dtMs = 1000 / hz;
  const periodSec = 8;
  const integrator = new ImuHeaveIntegrator(0.06);
  for (let i = 0; i < hz * 35; i++) {
    const tSec = i / hz;
    const omega = (2 * Math.PI) / periodSec;
    const az = -omega * omega * 1.2 * Math.sin(omega * tSec) + 0.15;
    integrator.update(az, i * dtMs);
  }
  const estimatedT = estimatePeriodFromSeries(integrator.getDisplacementWindow(), hz);
  assert.ok(Math.abs(estimatedT - periodSec) < 1.2);
  const hs = integrator.significantWaveHeightFromHeaveM();
  assert.ok(hs !== null && hs > 2.5 && hs < 6.5);
});

test('AC-6: CSV neutralizes formula injection and GPX 1.1 emits valid track extensions', () => {
  const sample: SeaStateLogEntry[] = [
    {
      isoTime: '2026-12-22T18:00:00.000Z',
      tSec: 12,
      lat: 43.5,
      lon: -5.2,
      speedKt: 9.2,
      headingDeg: 240,
      waveFromDeg: 60,
      heaveM: 0.42,
      significantWaveHeightM: 2.8,
      trueWavePeriodSec: 9.5,
      encounterPeriodSec: 10.8,
      wavelengthM: 140.8,
      waveCelerityKt: 28.8,
      surfRidingScore: 34,
      pitchpoleScore: 28,
      slamResonanceScore: 22,
      overallLevel: 'MODERATE',
      advisory: '=CMD|calc',
    },
  ];
  const csv = buildSeaStateCsv(sample);
  assert.ok(csv.includes("'=CMD|calc"));
  const gpx = buildSeaStateGpx(sample, 'Bay of Biscay Trial');
  assert.ok(gpx.includes('xmlns="http://www.topografix.com/GPX/1/1"'));
  assert.ok(gpx.includes('<swrm:riskLevel>MODERATE</swrm:riskLevel>'));
});

/** Runs a simulated sea of known height through the integrator, phone tilted or not. */
function measure(periodSec: number, amplitudeM: number, tiltDeg: number, seconds = 180): number | null {
  const integrator = new ImuHeaveIntegrator();
  const omega = (2 * Math.PI) / periodSec;
  const tilt = (tiltDeg * Math.PI) / 180;
  for (let i = 0; i <= seconds * 60; i++) {
    const t = i / 60;
    const total = 9.80665 - omega * omega * amplitudeM * Math.sin(omega * t);
    integrator.update(verticalAccelMs2(0, total * Math.sin(tilt), total * Math.cos(tilt)), t * 1000);
  }
  return integrator.significantWaveHeightFromHeaveM();
}

test('AC-7: Measured wave height is within 10% of a known sea, however the phone is held', () => {
  const trueHs = 4 * (1.2 / Math.SQRT2);
  for (const periodSec of [5, 8, 11, 14]) {
    for (const tiltDeg of [0, 45, 90, 180]) {
      const hs = measure(periodSec, 1.2, tiltDeg);
      assert.ok(hs !== null && Math.abs(hs - trueHs) / trueHs < 0.1, `T=${periodSec} tilt=${tiltDeg} Hs=${hs}`);
    }
  }
});

test('AC-8: No measured height until the filters have settled, and a still phone reads calm', () => {
  assert.equal(measure(8, 1.2, 0, 30), null);
  const still = measure(8, 0, 30);
  assert.ok(still !== null && still < 0.05);
});

test('AC-9: A measurement raises the typed height but never lowers it', () => {
  assert.deepEqual(chooseWaveHeightM(0.3, 2.4, 3.2), { hsM: 2.4, source: 'typed' });
  assert.deepEqual(chooseWaveHeightM(3.8, 2.4, null), { hsM: 3.8, source: 'measured' });
  assert.deepEqual(chooseWaveHeightM(null, 0, 1.5), { hsM: 1.5, source: 'camera' });
  assert.deepEqual(chooseWaveHeightM(null, 0, null), { hsM: 0, source: 'none' });
});

function runScenario(s: Scenario) {
  const integrator = new ImuHeaveIntegrator();
  for (let i = 0; i <= 180 * 60; i++) {
    const r = simulatedReading(s, i / 60);
    integrator.update(verticalAccelMs2(r.ax, r.ay, r.az), (i / 60) * 1000);
  }
  const hs = integrator.significantWaveHeightFromHeaveM();
  assert.ok(hs !== null);
  return { hs, ...assessSea(CAT_44, integrator.getDisplacementWindow(), hs, s.speedKt, s.headingDeg, s.waveFromDeg) };
}

test('AC-10: Every simulated scenario is measured within 10% of its wave height', () => {
  for (const s of SCENARIOS) {
    const { hs, sea, risk } = runScenario(s);
    console.log(`${s.id}: Hs ${hs.toFixed(2)} T ${sea.trueWavePeriodSec.toFixed(1)} Te ${sea.encounterPeriodSec.toFixed(1)} surf ${risk.surfRidingScore} pitch ${risk.pitchpoleScore} slam ${risk.slamResonanceScore} ${risk.overallLevel}`);
    assert.ok(Math.abs(hs - s.hsM) / s.hsM < 0.1, `${s.id} Hs=${hs}`);
  }
});

const levelOf = (id: string) => runScenario(SCENARIOS.find((s) => s.id === id)!).risk.overallLevel;

test('AC-11: A calm simulated sea reads LOW', () => {
  assert.equal(levelOf('calm'), 'LOW');
});

test('AC-12: A steep following sea does not read LOW', () => {
  assert.notEqual(levelOf('following'), 'LOW');
});

test('AC-13: The true wave period is recovered from the felt period at any speed and angle', () => {
  let cases = 0;
  for (const waveT of [5, 7, 9, 12, 16]) {
    for (const speedKt of [0, 4, 8, 12, 18]) {
      for (const heading of [0, 45, 90, 135, 180]) {
        const { teSec } = encounterPeriodSec(waveT, speedKt, heading, 0);
        if (teSec >= 99) continue; // keeping pace with the wave: nothing is felt
        const options = possibleTruePeriodsSec(teSec, 1, speedKt, heading, 0);
        assert.ok(options.some((t) => Math.abs(t - waveT) < 0.05), `T=${waveT} ${speedKt}kt hdg ${heading}: ${options}`);
        cases++;
      }
    }
  }
  assert.ok(cases > 100);
});

test('AC-14: A small error at the longest felt period of a following wave still finds the wave', () => {
  // 8 s wave at 12 kt dead downwind sits on the peak of the felt period
  const { teSec } = encounterPeriodSec(8, 12, 180, 0);
  for (const error of [0.95, 1, 1.05]) {
    const options = possibleTruePeriodsSec(teSec * error, 4.5, 12, 180, 0);
    assert.ok(options.some((t) => t > 6 && t < 11), `error ${error}: ${options}`);
  }
});
