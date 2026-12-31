# SWRM (Sailing Wave Risks Mitigation)

A TypeScript progressive web app (PWA), designed for iPhone Safari, that estimates wave conditions and three heavy-weather risks for a catamaran. It is built to run off-grid, and adapts the wave-encounter ideas of IMO MSC.1/Circ.1228.

> **Not ready for use at sea.** The wave height measurement has only been checked against simulated seas, not on the water (see [Current status](#current-status)). Do not base any decision on its figures.

The sections below describe what the code is written to do.

**[User Guide](docs/USAGE_GUIDE.md)**: setup, mounting and aiming the camera, handling the risks, and testing with simulated seas.

## Application functions

### Inputs
| Input | Source | Fallback |
|---|---|---|
| Speed and course | Phone GPS | Typed speed (kt) and heading (°T) |
| Wave direction ("wave from", °T) | Typed | 30° |
| Vertical motion (heave) | Phone accelerometer, held any way up | Typed significant wave height, Hs (m) |
| Horizon position | Rear camera | Used for wave height only when the typed Hs is 0 |

**Start** asks for motion and orientation permission, then starts the sensors, GPS and camera. **Stop** ends them and saves the buffered readings.

### Wave estimates
- **Heave**: vertical acceleration is filtered and integrated twice into up and down movement.
- **Significant wave height (Hs)**: four times the standard deviation of heave, over the last 2 minutes. The first reading appears about 1 minute after **Start**. A measurement can raise the typed Hs but never lower it.
- **Wave period**: timed between upward zero crossings of heave (8 s when there is too little data).
- **Encounter period**: the period felt on board (shorter in head seas, longer in following seas).
- **True wave period**: worked back from the encounter period using boat speed and angle. Where several waves could cause it, each is assessed and the highest risk is shown.
- **Wavelength and wave speed**: deep-water wave formulas.

### Risk scores
Each is scored from 0 to 100.

| Risk | What it looks at |
|---|---|
| Surf-riding (the boat is carried along on a wave face) | Following sea, boat speed close to wave speed, wave steepness, wavelength against boat length |
| Pitchpole (the bow digs in and the stern is thrown over it) | Wave steepness, wavelength against boat length, following sea |
| Slam and resonance (hard impacts and building roll) | Beam exposure, wave height, encounter period close to the natural roll period |

The highest score sets the overall level: **LOW** (under 25), **MODERATE** (25-49), **HIGH** (50-74), **CRITICAL** (75 and over). One advisory line suggests what to do, such as shortening sail or altering course.

### Display
- A status line with online state, risk level, the three scores, heave, Hs and encounter period.
- A live chart of heave and the three scores, with guide lines at 50 and 75.

### Simulation
Five built-in sea conditions run through the wave and risk calculations without a boat or iPhone. Simulated readings are not logged.

### Logging and export
- One reading a second, kept on the device (IndexedDB) and written in batches.
- **Export CSV**, protected against spreadsheet formula injection.
- **Export GPX** 1.1 track, with the sea-state values as extensions (readings without a GPS position are left out).
- **Clear Logs** deletes the stored readings, without asking for confirmation.

### Off-grid use
- A service worker caches the app so it opens without a network.
- It can be added to the iPhone Home Screen.
- It asks the browser to keep its storage, and remembers the last speed, heading, wave direction and Hs.

### Vessel settings
Fixed in the code, with no screen to change them: length 13.4 m, beam 7.7 m, camera height 3.2 m, camera vertical field of view 52°, natural roll period 3.4 s.

## Current status
Reviewed and partly fixed on 30 December 2026.

**Fixed:** the TypeScript build, the wave height calculation, and the wave period in following seas (boat speed was counted twice), and surf-riding scores on long waves (they were more than halved). All 14 tests pass. In simulation, measured Hs is within 10% of the true value for wave periods of 5 to 14 s.

**Still open:**

1. Surf-riding is scored only above 65% of wave speed, which may be late.
2. Slamming in a head sea is not scored, so a rough head sea can read **LOW**.
3. Moving the phone by hand is counted as wave motion, which can raise Hs.
4. The chart shows only the last few seconds.

## Development
With Node.js 22:

```bash
npm ci
npm run ci    # type check, build and test
```

To use the app on an iPhone, serve it over HTTPS, open it in Safari, then choose **Share** and **Add to Home Screen**.
