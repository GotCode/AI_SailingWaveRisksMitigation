export interface VesselConfig {
  lengthMeters: number;
  beamMeters: number;
  cameraHeightMeters: number;
  fovVerticalDeg: number;
  naturalRollPeriodSec: number;
}

export interface MotionSample {
  tMs: number;
  ax: number;
  ay: number;
  az: number;
  alphaDeg: number;
  betaDeg: number;
  gammaDeg: number;
}

export interface SeaStateEstimate {
  significantWaveHeightM: number;
  trueWavePeriodSec: number;
  encounterPeriodSec: number;
  wavelengthM: number;
  waveCelerityKt: number;
  relativeWaveDirDeg: number;
}

export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';

export interface RiskReport {
  surfRidingScore: number;
  pitchpoleScore: number;
  slamResonanceScore: number;
  overallLevel: RiskLevel;
  advisory: string;
}

export interface GpsFix {
  lat: number | null;
  lon: number | null;
  sogKt: number | null;
  cogDeg: number | null;
  timestampMs: number;
}

export interface SeaStateLogEntry {
  isoTime: string;
  tSec: number;
  lat: number | null;
  lon: number | null;
  speedKt: number;
  headingDeg: number;
  waveFromDeg: number;
  heaveM: number;
  significantWaveHeightM: number;
  trueWavePeriodSec: number;
  encounterPeriodSec: number;
  wavelengthM: number;
  waveCelerityKt: number;
  surfRidingScore: number;
  pitchpoleScore: number;
  slamResonanceScore: number;
  overallLevel: RiskLevel;
  advisory: string;
}
