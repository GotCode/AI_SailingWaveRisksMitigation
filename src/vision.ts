/** Smallest sky-to-sea brightness drop (0-255) taken to be a horizon. */
const MIN_EDGE_DROP = 10;

export async function startRearCamera(videoEl: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  return stream;
}

export function detectHorizonOffsetNorm(
  videoEl: HTMLVideoElement,
  canvas: HTMLCanvasElement
): number | null {
  const w = 160;
  const h = 90;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || videoEl.readyState < 2) return null;

  ctx.drawImage(videoEl, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const rowAvg = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx] ?? 0;
      const g = data[idx + 1] ?? 0;
      const b = data[idx + 2] ?? 0;
      sum += 0.299 * r + 0.587 * g + 0.114 * b;
    }
    rowAvg[y] = sum / w;
  }

  let bestY = Math.floor(h * 0.5);
  let maxDrop = -Infinity;
  for (let y = 8; y < h - 8; y++) {
    const drop = (rowAvg[y - 4] ?? 0) - (rowAvg[y + 4] ?? 0);
    if (drop > maxDrop) {
      maxDrop = drop;
      bestY = y;
    }
  }
  // No clear edge (dark, fog, lens covered): no reading rather than a level horizon
  if (maxDrop < MIN_EDGE_DROP) return null;
  return (h * 0.5 - bestY) / (h * 0.5);
}
