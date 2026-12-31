import { SwrmLiveChart } from './chart.js';
import { buildSeaStateCsv, buildSeaStateGpx, triggerFileDownload } from './export.js';
import { ImuHeaveIntegrator, verticalAccelMs2 } from './heave.js';
import { bindConnectivityListeners, requestPersistentStorage } from './offline.js';
import {
  chooseWaveHeightM,
  estimateHeightFromHorizon,
} from './physics.js';
import { assessSea } from './pipeline.js';
import { feltPeriodSec, SCENARIOS, simulatedReading } from './simulator.js';
import { IphoneSensorRig } from './sensors.js';
import { SwrmStorage, type ManualOverrides } from './storage.js';
import type { GpsFix, SeaStateLogEntry, VesselConfig } from './types.js';
import { detectHorizonOffsetNorm, startRearCamera } from './vision.js';

const vessel: VesselConfig = {
  lengthMeters: 13.4,
  beamMeters: 7.7,
  cameraHeightMeters: 3.2,
  fovVerticalDeg: 52,
  naturalRollPeriodSec: 3.4,
};

const storage = new SwrmStorage();
const sensorRig = new IphoneSensorRig();
const heaveIntegrator = new ImuHeaveIntegrator();
const pendingLogs: SeaStateLogEntry[] = [];

let latestGps: GpsFix = { lat: null, lon: null, sogKt: null, cogDeg: null, timestampMs: 0 };
let geoWatchId: number | null = null;
let cameraStream: MediaStream | null = null;
let loopId: number | null = null;
let startTimeMs = 0;
let lastProcessedSampleMs = 0;
let lastLogMs = 0;
let lastFlushMs = 0;
let isOnline = navigator.onLine;
let storagePersisted = false;

async function flushPendingLogs(): Promise<void> {
  if (!pendingLogs.length) return;
  const batch = pendingLogs.splice(0, pendingLogs.length);
  try {
    await storage.appendLogs(batch);
  } catch {
    pendingLogs.unshift(...batch);
  }
}

function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      // Expected when offline before first install
    }
  });
}

function readNumberInput(id: string, fallback: number): number {
  const el = document.getElementById(id) as HTMLInputElement | null;
  const val = el ? parseFloat(el.value) : NaN;
  return Number.isFinite(val) ? val : fallback;
}

function setNumberInput(id: string, value: number): void {
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (el) el.value = String(value);
}

function bindControls(): void {
  const videoEl = document.getElementById('cameraFeed') as HTMLVideoElement;
  const visionCanvas = document.getElementById('visionCanvas') as HTMLCanvasElement;
  const chartCanvas = document.getElementById('swrmChart') as HTMLCanvasElement;
  const statusEl = document.getElementById('statusReadout') as HTMLElement;
  const startBtn = document.getElementById('startBtn') as HTMLButtonElement;
  const stopBtn = document.getElementById('stopBtn') as HTMLButtonElement;
  const exportCsvBtn = document.getElementById('exportCsvBtn') as HTMLButtonElement | null;
  const exportGpxBtn = document.getElementById('exportGpxBtn') as HTMLButtonElement | null;
  const clearLogsBtn = document.getElementById('clearLogsBtn') as HTMLButtonElement | null;

  const chart = new SwrmLiveChart(chartCanvas);
  chart.render();

  void (async () => {
    const savedVessel = await storage.loadVesselConfig();
    if (savedVessel) Object.assign(vessel, savedVessel);
    const savedOverrides = await storage.loadOverrides();
    if (savedOverrides) {
      setNumberInput('speedKt', savedOverrides.speedKt);
      setNumberInput('headingDeg', savedOverrides.headingDeg);
      setNumberInput('waveFromDeg', savedOverrides.waveFromDeg);
      setNumberInput('manualHs', savedOverrides.manualHs);
    }
    const quota = await requestPersistentStorage();
    storagePersisted = quota.persisted;
    const count = await storage.getLogCount();
    statusEl.textContent =
      `Ready (${isOnline ? 'ONLINE' : 'OFFLINE'} | Persist ${storagePersisted ? 'OK' : 'BEST-EFFORT'} | Stored ${count})`;
  })();

  const stopConnectivity = bindConnectivityListeners((online) => {
    isOnline = online;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushPendingLogs();
  });

  exportCsvBtn?.addEventListener('click', async () => {
    await flushPendingLogs();
    const allEntries = await storage.getAllLogs();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    triggerFileDownload(buildSeaStateCsv(allEntries), `swrm-seastate-${stamp}.csv`, 'text/csv');
  });

  exportGpxBtn?.addEventListener('click', async () => {
    await flushPendingLogs();
    const allEntries = await storage.getAllLogs();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    triggerFileDownload(buildSeaStateGpx(allEntries), `swrm-seastate-${stamp}.gpx`, 'application/gpx+xml');
  });

  clearLogsBtn?.addEventListener('click', async () => {
    pendingLogs.length = 0;
    await storage.clearLogs();
    chart.clear();
    statusEl.textContent = 'Cleared persisted IndexedDB sea-state logs.';
  });

  const simSelect = document.getElementById('scenarioSelect') as HTMLSelectElement;
  const simBtn = document.getElementById('simulateBtn') as HTMLButtonElement;
  for (const s of SCENARIOS) simSelect.add(new Option(s.name, s.id));

  // Simulated readings are shown only: never logged, so they cannot mix with the passage record
  simBtn.addEventListener('click', () => {
    const scenario = SCENARIOS.find((s) => s.id === simSelect.value);
    if (!scenario) return;
    const speedUp = 10;
    const sampleHz = 60;
    const startedMs = performance.now();
    let sample = 0;
    heaveIntegrator.reset();
    chart.clear();
    startBtn.disabled = true;
    simBtn.disabled = true;
    simSelect.disabled = true;
    stopBtn.disabled = false;

    const simTick = () => {
      const simSec = ((performance.now() - startedMs) / 1000) * speedUp;
      let heaveM = 0;
      for (; sample <= simSec * sampleHz; sample++) {
        const t = sample / sampleHz;
        const r = simulatedReading(scenario, t);
        heaveM = heaveIntegrator.update(verticalAccelMs2(r.ax, r.ay, r.az), t * 1000).displacementM;
      }
      const measured = heaveIntegrator.significantWaveHeightFromHeaveM();
      const { speedKt, headingDeg, waveFromDeg } = scenario;
      const { sea, risk, periodOptionsSec } = assessSea(
        vessel, heaveIntegrator.getDisplacementWindow(), measured ?? 0, speedKt, headingDeg, waveFromDeg
      );
      const inputs =
        `SIMULATION: ${scenario.name} | set Hs ${scenario.hsM}m, felt period ${feltPeriodSec(scenario).toFixed(1)}s, ` +
        `${speedKt}kt, heading ${headingDeg}°, waves from ${waveFromDeg}° | ${Math.floor(simSec)}s simulated`;
      if (measured === null) {
        statusEl.textContent = `${inputs} | Measuring... no risk figures yet`;
      } else {
        chart.push(heaveM, risk, simSec);
        statusEl.textContent =
          `${inputs} | ${risk.overallLevel} | Surf ${risk.surfRidingScore} | Pitch ${risk.pitchpoleScore} | ` +
          `Slam ${risk.slamResonanceScore} | Hs ${measured.toFixed(1)}m (measured) | ` +
          `Te ${sea.encounterPeriodSec.toFixed(1)}s | Wave period ${sea.trueWavePeriodSec.toFixed(1)}s ` +
          `(worst of ${periodOptionsSec.length} possible) | ${risk.advisory}`;
      }
      loopId = requestAnimationFrame(simTick);
    };
    loopId = requestAnimationFrame(simTick);
  });

  startBtn.addEventListener('click', async () => {
    simBtn.disabled = true;
    simSelect.disabled = true;
    chart.clear();
    const granted = await sensorRig.requestPermissions();
    if (!granted) statusEl.textContent = 'Motion/orientation permission denied. Use manual overrides.';

    await storage.saveVesselConfig(vessel);
    heaveIntegrator.reset();
    lastProcessedSampleMs = 0;
    lastLogMs = 0;
    lastFlushMs = performance.now();
    sensorRig.start();

    if ('geolocation' in navigator && geoWatchId === null) {
      geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          const mps = pos.coords.speed;
          latestGps = {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            sogKt: typeof mps === 'number' && Number.isFinite(mps) ? mps * 1.943844 : null,
            cogDeg: typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
            timestampMs: pos.timestamp,
          };
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
      );
    }

    if (!cameraStream) {
      try {
        cameraStream = await startRearCamera(videoEl);
      } catch {
        // Camera optional offline
      }
    }

    startTimeMs = performance.now();
    startBtn.disabled = true;
    stopBtn.disabled = false;

    const tick = () => {
      const now = performance.now();
      const speedKt = latestGps.sogKt ?? readNumberInput('speedKt', 7.5);
      const headingDeg = latestGps.cogDeg ?? readNumberInput('headingDeg', 210);
      const waveFromDeg = readNumberInput('waveFromDeg', 30);
      const manualHs = readNumberInput('manualHs', 2.4);

      const samples = sensorRig.getSamples();
      const win = heaveIntegrator.getDisplacementWindow();
      let latestHeaveM = win.length ? (win[win.length - 1] ?? 0) : 0;

      for (const s of samples) {
        if (s.tMs <= lastProcessedSampleMs) continue;
        latestHeaveM = heaveIntegrator.update(verticalAccelMs2(s.ax, s.ay, s.az), s.tMs).displacementM;
        lastProcessedSampleMs = s.tMs;
      }

      const horizonNorm = detectHorizonOffsetNorm(videoEl, visionCanvas);
      const cameraHs =
        horizonNorm === null
          ? null
          : estimateHeightFromHorizon(vessel.cameraHeightMeters, vessel.fovVerticalDeg, horizonNorm);
      const heaveHs = heaveIntegrator.significantWaveHeightFromHeaveM();
      const { hsM: hs, source: hsSource } = chooseWaveHeightM(heaveHs, manualHs, cameraHs);

      const { sea, risk } = assessSea(
        vessel, heaveIntegrator.getDisplacementWindow(), hs, speedKt, headingDeg, waveFromDeg
      );
      const { trueWavePeriodSec: trueT, encounterPeriodSec: teSec } = sea;
      const tSec = (now - startTimeMs) / 1000;
      chart.push(latestHeaveM, risk, tSec);

      if (now - lastLogMs >= 1000) {
        lastLogMs = now;
        pendingLogs.push({
          isoTime: new Date().toISOString(),
          tSec,
          lat: latestGps.lat,
          lon: latestGps.lon,
          speedKt,
          headingDeg,
          waveFromDeg,
          heaveM: latestHeaveM,
          significantWaveHeightM: hs,
          trueWavePeriodSec: trueT,
          encounterPeriodSec: teSec,
          wavelengthM: sea.wavelengthM,
          waveCelerityKt: sea.waveCelerityKt,
          surfRidingScore: risk.surfRidingScore,
          pitchpoleScore: risk.pitchpoleScore,
          slamResonanceScore: risk.slamResonanceScore,
          overallLevel: risk.overallLevel,
          advisory: risk.advisory,
        });
        const overrides: ManualOverrides = { speedKt, headingDeg, waveFromDeg, manualHs };
        void storage.saveOverrides(overrides);
      }

      if (now - lastFlushMs >= 5000) {
        lastFlushMs = now;
        void flushPendingLogs();
      }

      statusEl.textContent =
        `${isOnline ? 'ON' : 'OFF'} | ${risk.overallLevel} | Surf ${risk.surfRidingScore} | Pitch ${risk.pitchpoleScore} | Slam ${risk.slamResonanceScore} | ` +
        `Heave ${latestHeaveM.toFixed(2)}m | Hs ${hs.toFixed(1)}m (${hsSource}) | Camera ${cameraHs === null ? 'no horizon' : `${cameraHs.toFixed(1)}m`} | Te ${teSec.toFixed(1)}s | Buf ${pendingLogs.length}`;

      loopId = requestAnimationFrame(tick);
    };

    loopId = requestAnimationFrame(tick);
  });

  stopBtn.addEventListener('click', async () => {
    if (loopId !== null) cancelAnimationFrame(loopId);
    loopId = null;
    sensorRig.stop();
    if (geoWatchId !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(geoWatchId);
      geoWatchId = null;
    }
    cameraStream?.getTracks().forEach((t) => t.stop());
    cameraStream = null;
    await flushPendingLogs();
    stopConnectivity();
    startBtn.disabled = false;
    simBtn.disabled = false;
    simSelect.disabled = false;
    stopBtn.disabled = true;
  });
}

registerServiceWorker();
window.addEventListener('DOMContentLoaded', bindControls);
