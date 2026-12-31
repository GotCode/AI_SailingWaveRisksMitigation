# Sailing Waves Risk Mitigation - SWRM Architecture & Design

Offline-first TypeScript PWA for estimating heavy-weather wave metrics and catamaran risk indicators from iPhone Safari, adapting wave-encounter concepts from IMO MSC.1/Circ.1228.

## Modules
- `src/types.ts`: Domain contracts
- `src/physics.ts`: Dispersion, Doppler encounter period, horizon-offset wave height, catamaran risk scoring
- `src/pipeline.ts`: Turns wave height, motion and boat data into wave estimates and risk (live and simulated)
- `src/simulator.ts`: Test scenarios and simulated accelerometer readings
- `src/heave.ts`: Bilinear 1st-order high-pass filters + trapezoidal double-integrator
- `src/sensors.ts`: Gesture-gated iOS `DeviceMotionEvent` / `DeviceOrientationEvent` acquisition
- `src/vision.ts`: Rear-camera capture and horizon-row luminance-drop detector
- `src/chart.ts`: HiDPI split `<canvas>` chart
- `src/storage.ts`: IndexedDB persistence (`logs` + `meta`)
- `src/offline.ts`: Persistent storage request, quota telemetry, online/offline listeners
- `src/export.ts`: Formula-safe CSV and GPX 1.1 `<extensions>` exporters
- `src/app.ts`: Orchestration loop, batched IndexedDB flush, export/clear actions

# Logic
