# Rail Empire — France High-Speed Edition

A complete, offline-capable PWA French passenger rail tycoon game built with **TypeScript, Phaser 3, and Vite**.

Start in **Île-de-France (Paris)** with a 4-car **Alstom Coradia Régiolis** and expand across **78 real French cities and all 13 regions — including Corsica** — upgrading lines from conventional `160 km/h` TER tracks to `200 km/h` InterCity corridors and `320 km/h` **LGV high-speed lines**.

## Key Features
- **Accurate France + Corsica Geography**: 78 real cities/towns with WGS84 coordinates, true Haversine distances (`×1.12` rail curvature), 13 administrative regions, 11 real rivers, mountain massifs, forests, and muted neighboring countries.
- **19 Verified Modern Trains**: Including **Alstom TGV Duplex (320 km/h)**, **TGV M (320)**, **TGV Euroduplex (320)**, **Siemens Velaro e320 (320, 16 cars)**, **Frecciarossa 1000 (300)**, **Alstom Coradia Régiolis (160, 4 & 6 cars)**, **Bombardier AGC (160)**, **Bombardier Regio 2N (160 / V200 200 km/h)**, **Siemens Vectron + 8 Intercités (200)**, **BB 26000 Sybic + 7 Corail (200)**, **CAF Oxygène (200)**, **Z 50000 Francilien (140)**, and **Alstom X 73500 railbus (140)**.
- **Realistic Speeds & Clock**: At `1×`, **1 real second = 1 game minute**. Trains accelerate, cruise, brake (`v² / 2a`), stop at stations, and obey `min(model top speed, line limit)`. TGVs require LGV 320 track to reach `320 km/h`.
- **Articulated Multi-Car Consists on Map**: Every running train bends around track curves car-by-car, matching silhouette, nose profile, livery, and exact car count, staying visible & clickable at every zoom level. Tap any car to inspect live speed, phase, passengers, and next-stop ETA.
- **Full Tycoon Depth**: Materials market (5 commodities, stockpiling, anti-arbitrage spread), OD passenger demand & MNL competition, 3 AI rivals (`Flèche Sud`, `RailLibre`, `Horizon LGV`), 18-node research DAG, staff, station upgrades (Lv.1–5), line upgrades (`160 → 200 → 320`), loans, zero-dead-end Restructuring Bond + Public Service Charter, 16 dynamic events, 6-chapter campaign, sandbox, 3 difficulties, 30 achievements, autosave + 3 save slots.
- **Procedural Audio & SVG Art**: Zero external runtime assets; Web Audio synthesizer + custom SVG rolling stock and consist strips. Colorblind-safe Okabe-Ito-inspired palette with distinct track dash patterns.

## Run Instructions
```bash
cd /home/antigravity/rail-empire
npm install          # Install dependencies
npm run dev          # Start Vite dev server
npm run build        # Typecheck + build production bundle & offline sw.js
npm run preview      # Preview production build locally (port 4173)
npm test             # Run Vitest unit & physics test suite
npm run sim          # Run 60-game Monte Carlo economy balance simulation
```

## Controls
- **Mouse / Touch**: Drag to pan · Scroll / pinch to zoom · Tap city for station & track upgrades · Tap any car of a running train for live telemetry.
- **Keyboard**: `Space` / `0` Pause · `1` / `2` / `3` (`4`) Speed (`1×` / `2×` / `4×`) · `B` Build Track · `T` Trains & Routes · `M` Market · `R` Research · `F` Fit France · `WASD` / Arrows Pan · `Esc` Cancel / Close.
