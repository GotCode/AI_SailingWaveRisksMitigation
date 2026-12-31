# SWRM User Guide

SWRM estimates the sea state and three heavy-weather risks for a catamaran from an iPhone.

> **Do not rely on it to keep you safe.** It has only been tested with simulated seas, and some risks are under-rated (see [Known limits](#8-known-limits)). Your own watch and judgement come first.

## 1. Set up the app

You need Node.js 22 on a computer. In the app folder:

```bash
npm ci
npm run ci        # type check, build and test
```

`npm run ci` currently reports one failing test (surf-riding score). The app is still built.

**Try it on the computer:**

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

**Put it on the iPhone.** The motion sensors and camera need HTTPS. Upload `index.html`, `manifest.webmanifest`, `sw.js`, `public/` and `dist/` to an HTTPS web host. Then, while still in port:

1. Open the address in Safari.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the Home Screen, tap **Start**, and allow motion, location and camera.
4. Tap **Stop**, turn on Airplane Mode, and open it again to check that it starts without a network. Turn location back on if Airplane Mode turned it off.

## 2. Check your boat's figures

These are fixed in `src/app.ts` (`vessel`):

| Figure | Value |
|---|---|
| Length | 13.4 m |
| Beam (width) | 7.7 m |
| Camera height above the waterline | 3.2 m |
| Camera up-and-down field of view | 52° |
| Natural roll period | 3.4 s |

Change them to suit your boat **before** the first use, then build again. The phone saves them at the first **Start**, and the saved figures win after that: to change them later, delete the site's data in Safari (export your log first).

## 3. Mount the phone

The one phone does two jobs: it feels the boat move and it looks at the sea.

- **Fix it firmly** to the boat. A loose or hand-held phone counts its own movement as waves.
- **Near the middle of the boat** is best, where pitching (bow up and down) adds least to the movement.
- **Any way up** works for measuring motion. For the camera, use landscape.
- Keep it dry, powered and out of direct spray.
- Set **Auto-Lock** to **Never** and keep the app on screen. Measuring stops when the screen locks.

## 4. Aim the camera

The camera looks for the sharp edge between a bright sky and a darker sea.

1. Mount it at the height set in section 2.
2. Face it towards where the waves come from: **aft** (backwards) in a following sea, **forward** in a head sea (waves from ahead).
3. Hold it level, so it looks straight out and not down at the deck.
4. Tap **Start**. In calm water, tilt it until the horizon sits on the **dashed yellow line**.
5. Check the status line. `Camera 3.2m` (your camera height) means it is level. `no horizon` means it cannot find the edge.
6. Keep sails, rails, rigging and the deck out of the picture, and wipe the lens.

```
   good                          bad
 +-----------------+          +-----------------+
 |      sky        |          |   sail  | sky   |
 |- - -horizon- - -|          |- - - - -|- - - -|
 |      sea        |          |  deck and rail  |
 +-----------------+          +-----------------+
```

**What the camera can and cannot do.** It does not detect waves or raise a warning by itself. Its figure is a rough guess that depends on how level the phone is: aimed level, it shows the camera height even on a flat sea. It does not work at night or in fog. It is used for the wave height **only when Manual Hs is 0**, so leave your own estimate in that box.

## 5. Use it at sea

1. Type **Wave From**: the direction the waves come from, in degrees true. Update it when it changes.
2. Type **Manual Hs**: your estimate of the significant wave height (the average of the bigger waves), in metres.
3. **Speed** and **Heading** come from GPS. The typed figures are used only without it.
4. Tap **Start**. For about the first minute the status line shows `(typed)`. After that it shows `(measured)` if the measured height is larger than yours.
5. Tap **Stop** when done, then **Export CSV** or **Export GPX**. **Clear Logs** deletes everything at once, without asking.

## 6. Read and handle the risks

Levels: **LOW** under 25, **MODERATE** 25-49, **HIGH** 50-74, **CRITICAL** 75 and over. Act on what you see and feel first. Make the boat safer early, while it is still easy.

| Risk | Signs on board | What to do |
|---|---|---|
| Surf-riding (carried along on a wave face) | Surges of speed, light helm, boat running with the waves | Reef (make the sails smaller) early, slow down, take the waves slightly off the stern, have a drogue (a drag device towed behind) ready |
| Pitchpole (bows dig in, stern thrown over) | Bows burying, sharp stops, steep waves from behind | Shorten sail (take sail down), slow down, move weight aft (towards the back) |
| Slam and resonance (hard hits, roll building up) | Banging under the deck between the hulls, roll growing with each wave | Alter course 15-30° or change speed to break the rhythm |

A **LOW** reading does not mean the sea is safe.

## 7. Test with simulated seas

No boat or iPhone is needed. Pick a sea under **Test without a boat** and tap **Run simulation**. Time runs 10 times faster, so figures appear after about 6 seconds and may jump at first. Tap **Stop** to finish. Simulated readings are not logged or exported.

| Scenario | Set Hs | Shows | Level | Is that believable? |
|---|---|---|---|---|
| Calm, beam sea (waves from the side) | 0.3 m | 0.3 m | LOW | Yes |
| Moderate beam sea | 2.0 m | 2.0 m | LOW | Yes (scores near 20) |
| Rough head sea | 3.0 m | 3.0 m | LOW | Doubtful: hard hits from ahead are not scored |
| Steep following sea | 4.5 m | 4.5 m | HIGH (pitchpole) | Yes |
| Heavy quartering sea (waves from behind, to one side) | 5.5 m | 5.5 m | HIGH (pitchpole) | Yes |

The simulation sends one regular wave through the same height, period and risk calculations as live use. It does not test the phone's sensors, GPS or camera.

## 8. Known limits

- **In a following sea the wave period is not certain.** Different waves can feel the same on board. The app assesses each and shows the highest risk, so it may read higher than the sea really is.
- When the boat nearly keeps pace with the waves the motion is very slow, and the height and period may be read wrong. Do not trust the figures while surfing.
- **Slamming in a head sea (waves from ahead) is not scored.**
- **Surf-riding scored 0 in every simulated sea**, and reads lower than intended in one test case.
- The wave height measurement has not been checked against a real sea.
- The advisory line can stay at "Maintain watch" even at MODERATE.
- The chart shows only the last few seconds.
