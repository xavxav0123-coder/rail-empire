# Architectural & Design Decisions (`DECISIONS.md`)

1. **Pivot to Modern France + Corsica (`2026` start)**
   - Per overriding user requirements, replaced the 1850 world map and 5 historical eras with an accurate WGS84-projected **Metropolitan France + Corsica** map (`1800×1500`, 142 mainland vertices, 28 Corsica vertices, 6 muted neighbor countries, 13 topological gap-free administrative regions, 11 real rivers, 78 real cities/towns).
   - Replaced 5 historical eras with **3 modern infrastructure/rolling-stock tiers**: `1` Regional / TER (`160 km/h`), `2` InterCity 200 (`200 km/h`), `3` High-Speed LGV 320 (`320 km/h`).
   - Single starting region (`ile_de_france` / Paris Lv.2 hub + starter 4-car Alstom Coradia Régiolis), expanding nationwide to all 13 regions including a research-gated Mediterranean subsea/ferry link to Corsica.

2. **Verified Real Rolling Stock (`src/config/trains.json`)**
   - Included **19 real models** (exceeding ≥15), verifying speeds, car counts, lengths, power, mass, acceleration/braking, and capacities via Wikipedia EN/FR, SNCF/ÎdF Mobilités figures, and Siemens Mobility datasheets. Every train entry records its exact citation URL in `sourceNote`.
   - Highlighted models requested explicitly: Alstom TGV Duplex (`320 km/h`, 10 cars), Alstom Coradia Régiolis (`160 km/h`, 4 & 6 cars), Bombardier AGC (`160 km/h`, B 82500 & Z 27500), Bombardier Regio 2N (`160` Z 55500 & `200 km/h` V200 Omneo Z 56500), Siemens Velaro e320 (`320 km/h`, 16 cars, 400 m), Siemens Vectron (`200 km/h` + 8 Intercités coaches).

3. **True Kinematics & `1 real sec = 1 game min` Clock**
   - Replaced abstract distance speeds with **Haversine great-circle km × `1.12` rail curvature factor**.
   - Simulation steps at `dtGameMinutes = dtRealSeconds * speed` (clamped `dtRealSeconds ≤ 0.25` to protect against tab-switch bursts).
   - Trains integrate velocity in `m/s` using each model's real `accelMs2` / `brakeMs2` and sub-stepped stopping distance ($v^2 / (2a) + 120\text{ m}$), strictly capped by `min(model.speedKmh, lineSpeedLimitKmh, terrainCap, conditionCap) * weatherSpeedMult`.
   - Dedicated grade-separated `lgv_320` lines bypass minor forest/river curvature penalties so TGVs reliably hit `320 km/h` (282 km/h only when ≥25% mountain terrain).
   - Accounting periods roll over every `180` game minutes (`3` game hours) instead of 1 month so fares, upkeep, RP, and AI expansion match the `1 real sec = 1 game min` pace smoothly.

4. **Articulated Multi-Car Consist Rendering on the Map**
   - Rendered every active train car-by-car along its track's quadratic Bézier spline arc length (`WorldScene.getSpline` + `sampleSplineAtDist`) so trains bend smoothly around curves and face forward accurately.
   - Distinct top-down silhouettes: aerodynamic nose cones on TGV/Velaro/Frecciarossa, double-deck wide bodies on TGV Duplex / Regio 2N (alternating short/wide cars), locomotive + coupled coaches on Vectron / BB 26000, single-car rounded X 73500 railbus, and unmistakably long 16-car Velaro e320.
   - Zoom-adaptive scaling (`Clamp(1.05 / zoom^0.52, 0.62, 1.95)`) plus faint far-zoom halo ensures every train stays visible and selectable at **every** zoom level, with hitboxes registered on every car.
   - Electric trains emit zero smoke (only diesel railbus wisps and dark breakdown smoke).

5. **Procedural Modern Audio & SVG Art**
   - Zero external runtime assets: `src/assets/svg.ts` renders handcrafted `120×56` side profiles for all 14 silhouettes + proportional `getTrainConsistSvg` strips (exact wheel/car counts 1 to 16) + `"FRANCE · LGV & TER"` crest logo.
   - `src/audio/AudioEngine.ts` migrated to 3 modern rail music tiers (TER acoustic-electric → InterCity electric piano → LGV crystalline poly-synth), welded-rail hums, and modern TER chime / InterCity dual-tone horn / TGV chime.

6. **Browser QA Fixes Baked Into Architecture**
   - Removed `input.keyboard.createCursorKeys()` in favor of explicit `W/A/S/D` + arrow `addKey` calls so Phaser never swallows the `Space` pause shortcut.
   - Added `ResizeObserver` on `#phaser-container` to sync `<canvas>` dimensions cleanly on viewport/orientation changes (eliminates the `1280×720 → 390×844` dark gap bug).
   - Cleared `hoveredCityId` on resize, drawer open, title open, and background taps so tooltips never linger.
   - Maintained strict in-place `textContent` updates for top HUD stats (`#re-stat-date`, cash, profit, net worth, RP) and live Train Telemetry inspector (`#re-tr-speed`, `#re-tr-phase`, `#re-tr-pax`, `#re-tr-next`, `#re-tr-eta`) so buttons/sliders never detach mid-click.
   - Bumped `SAVE_VERSION = 2` and prefixed storage keys (`rail-empire-fr-slot-`) to prevent loading incompatible legacy world-map saves.
