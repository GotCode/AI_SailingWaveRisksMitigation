import type { RiskReport } from './types.js';

export interface ChartPoint {
  tSec: number;
  heaveM: number;
  surf: number;
  pitchpole: number;
  slam: number;
}

export class SwrmLiveChart {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly history: ChartPoint[] = [];
  private readonly maxPoints = 180;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
  }

  push(heaveM: number, risk: RiskReport, tSec: number): void {
    this.history.push({
      tSec,
      heaveM,
      surf: risk.surfRidingScore,
      pitchpole: risk.pitchpoleScore,
      slam: risk.slamResonanceScore,
    });
    if (this.history.length > this.maxPoints) this.history.shift();
    this.render();
  }

  clear(): void {
    this.history.length = 0;
    this.render();
  }

  private resizeForDpr(): { width: number; height: number } {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(280, Math.round(rect.width || 360));
    const height = Math.max(200, Math.round(rect.height || 260));
    if (this.canvas.width !== width * dpr || this.canvas.height !== height * dpr) {
      this.canvas.width = width * dpr;
      this.canvas.height = height * dpr;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width, height };
  }

  render(): void {
    const { width, height } = this.resizeForDpr();
    const ctx = this.ctx;
    const pad = { top: 20, right: 12, bottom: 18, left: 36 };
    const midY = Math.round(height * 0.48);

    ctx.fillStyle = '#09131c';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(148, 184, 212, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    const heaveTop = pad.top;
    const heaveBottom = midY - 10;
    const heaveMid = (heaveTop + heaveBottom) * 0.5;
    const maxHeave = Math.max(1.0, ...this.history.map((p) => Math.abs(p.heaveM)));

    ctx.fillStyle = '#9ec5e0';
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`Heave (±${maxHeave.toFixed(1)}m)`, pad.left, 13);

    ctx.strokeStyle = 'rgba(148, 184, 212, 0.16)';
    ctx.beginPath();
    ctx.moveTo(pad.left, heaveMid);
    ctx.lineTo(width - pad.right, heaveMid);
    ctx.stroke();

    if (this.history.length > 1) {
      this.drawSeries(this.history.map((p) => p.heaveM), -maxHeave, maxHeave, pad.left, width - pad.right, heaveTop, heaveBottom, '#38bdf8');
    }

    const riskTop = midY + 18;
    const riskBottom = height - pad.bottom;
    ctx.fillStyle = '#9ec5e0';
    ctx.fillText('Risk (0-100)', pad.left, midY + 13);

    for (const level of [50, 75]) {
      const y = riskBottom - (level / 100) * (riskBottom - riskTop);
      ctx.strokeStyle = level === 75 ? 'rgba(248, 113, 113, 0.45)' : 'rgba(251, 191, 36, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(203, 213, 225, 0.7)';
      ctx.fillText(String(level), 8, y + 3);
    }

    if (this.history.length > 1) {
      this.drawSeries(this.history.map((p) => p.surf), 0, 100, pad.left, width - pad.right, riskTop, riskBottom, '#f97316');
      this.drawSeries(this.history.map((p) => p.pitchpole), 0, 100, pad.left, width - pad.right, riskTop, riskBottom, '#ef4444');
      this.drawSeries(this.history.map((p) => p.slam), 0, 100, pad.left, width - pad.right, riskTop, riskBottom, '#eab308');
    }
  }

  private drawSeries(
    values: readonly number[],
    minVal: number,
    maxVal: number,
    xStart: number,
    xEnd: number,
    yTop: number,
    yBottom: number,
    color: string
  ): void {
    const ctx = this.ctx;
    const span = Math.max(1e-6, maxVal - minVal);
    const stepX = (xEnd - xStart) / Math.max(1, values.length - 1);

    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    values.forEach((v, i) => {
      const clamped = Math.max(minVal, Math.min(maxVal, v));
      const norm = (clamped - minVal) / span;
      const x = xStart + i * stepX;
      const y = yBottom - norm * (yBottom - yTop);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}
