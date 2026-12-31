import type { MotionSample } from './types.js';

export class IphoneSensorRig {
  private samples: MotionSample[] = [];
  private latestOrientation = { alpha: 0, beta: 0, gamma: 0 };
  private onMotion?: (event: DeviceMotionEvent) => void;
  private onOrient?: (event: DeviceOrientationEvent) => void;

  async requestPermissions(): Promise<boolean> {
    const dm = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    const doEvent = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof dm.requestPermission === 'function') {
      const res = await dm.requestPermission();
      if (res !== 'granted') return false;
    }
    if (typeof doEvent.requestPermission === 'function') {
      const res = await doEvent.requestPermission();
      if (res !== 'granted') return false;
    }
    return true;
  }

  start(): void {
    this.onOrient = (e: DeviceOrientationEvent) => {
      this.latestOrientation = {
        alpha: e.alpha ?? 0,
        beta: e.beta ?? 0,
        gamma: e.gamma ?? 0,
      };
    };

    this.onMotion = (e: DeviceMotionEvent) => {
      // Gravity must be in the reading: the vertical is worked out from it
      const acc = e.accelerationIncludingGravity;
      if (!acc || acc.x === null || acc.y === null || acc.z === null) return;
      this.samples.push({
        tMs: performance.now(),
        ax: acc.x,
        ay: acc.y,
        az: acc.z,
        alphaDeg: this.latestOrientation.alpha,
        betaDeg: this.latestOrientation.beta,
        gammaDeg: this.latestOrientation.gamma,
      });
      const cutoff = performance.now() - 60_000;
      while (this.samples.length && (this.samples[0]?.tMs ?? 0) < cutoff) {
        this.samples.shift();
      }
    };

    window.addEventListener('deviceorientation', this.onOrient, { passive: true });
    window.addEventListener('devicemotion', this.onMotion, { passive: true });
  }

  stop(): void {
    if (this.onOrient) window.removeEventListener('deviceorientation', this.onOrient);
    if (this.onMotion) window.removeEventListener('devicemotion', this.onMotion);
  }

  getSamples(): readonly MotionSample[] {
    return this.samples;
  }
}
