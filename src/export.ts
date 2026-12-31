import type { SeaStateLogEntry } from './types.js';

function csvCell(value: string | number | null): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r\n]/.test(str)) str = `'${str}`;
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSeaStateCsv(entries: readonly SeaStateLogEntry[]): string {
  const headers = [
    'iso_time', 't_sec', 'lat', 'lon', 'speed_kt', 'heading_deg', 'wave_from_deg',
    'heave_m', 'hs_m', 'true_period_s', 'encounter_period_s', 'wavelength_m',
    'celerity_kt', 'surf_score', 'pitchpole_score', 'slam_score', 'risk_level', 'advisory',
  ];

  const rows = entries.map((e) =>
    [
      csvCell(e.isoTime), csvCell(e.tSec.toFixed(1)), csvCell(e.lat), csvCell(e.lon),
      csvCell(e.speedKt.toFixed(2)), csvCell(e.headingDeg.toFixed(1)), csvCell(e.waveFromDeg.toFixed(1)),
      csvCell(e.heaveM.toFixed(3)), csvCell(e.significantWaveHeightM.toFixed(2)),
      csvCell(e.trueWavePeriodSec.toFixed(2)), csvCell(e.encounterPeriodSec.toFixed(2)),
      csvCell(e.wavelengthM.toFixed(1)), csvCell(e.waveCelerityKt.toFixed(2)),
      csvCell(e.surfRidingScore), csvCell(e.pitchpoleScore), csvCell(e.slamResonanceScore),
      csvCell(e.overallLevel), csvCell(e.advisory),
    ].join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function buildSeaStateGpx(entries: readonly SeaStateLogEntry[], trackName = 'SWRM Sea-State Track'): string {
  const points = entries
    .filter((e): e is SeaStateLogEntry & { lat: number; lon: number } =>
      typeof e.lat === 'number' && typeof e.lon === 'number' && Number.isFinite(e.lat) && Number.isFinite(e.lon)
    )
    .map((e) => {
      const sogMs = (e.speedKt * 1852) / 3600;
      return [
        `      <trkpt lat="${e.lat.toFixed(6)}" lon="${e.lon.toFixed(6)}">`,
        `        <time>${escapeXml(e.isoTime)}</time>`,
        `        <extensions>`,
        `          <swrm:speedMs>${sogMs.toFixed(2)}</swrm:speedMs>`,
        `          <swrm:headingDeg>${e.headingDeg.toFixed(1)}</swrm:headingDeg>`,
        `          <swrm:heaveM>${e.heaveM.toFixed(3)}</swrm:heaveM>`,
        `          <swrm:hsM>${e.significantWaveHeightM.toFixed(2)}</swrm:hsM>`,
        `          <swrm:truePeriodS>${e.trueWavePeriodSec.toFixed(2)}</swrm:truePeriodS>`,
        `          <swrm:encounterPeriodS>${e.encounterPeriodSec.toFixed(2)}</swrm:encounterPeriodS>`,
        `          <swrm:surfScore>${e.surfRidingScore}</swrm:surfScore>`,
        `          <swrm:pitchpoleScore>${e.pitchpoleScore}</swrm:pitchpoleScore>`,
        `          <swrm:slamScore>${e.slamResonanceScore}</swrm:slamScore>`,
        `          <swrm:riskLevel>${escapeXml(e.overallLevel)}</swrm:riskLevel>`,
        `        </extensions>`,
        `      </trkpt>`,
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="SWRM" xmlns="http://www.topografix.com/GPX/1/1" xmlns:swrm="https://example.org/swrm/gpx/1">',
    '  <trk>',
    `    <name>${escapeXml(trackName)}</name>`,
    '    <trkseg>',
    points,
    '    </trkseg>',
    '  </trk>',
    '</gpx>',
  ].join('\n');
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
