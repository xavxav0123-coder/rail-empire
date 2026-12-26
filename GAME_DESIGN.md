# Rail Empire — France High-Speed Edition (`GAME_DESIGN.md`)

> Modern French passenger rail tycoon built with **TypeScript, Phaser 3, and Vite**. Offline-capable PWA, deterministic seeded simulation (`src/sim/`), zero external audio/image assets, and balance defined entirely in JSON configs (`src/config/`).

---

## 1. Core Fantasy & Setting
You launch **Hexagone Rail** in **2026** at **Paris (Île-de-France)** with a Level 2 regional station and a starter 4-car **Alstom Coradia Régiolis** (160 km/h). Grow from regional TER commuter services into a nationwide French rail empire spanning all **13 administrative regions — including Corsica** — culminating in dedicated **320 km/h LGV** corridors operated by **TGV Duplex**, **Euroduplex**, **Frecciarossa 1000**, **Siemens Velaro e320**, and **TGV M (Avelia Horizon)**.

---

## 2. Map & Geography (`src/config/world.json`)
- **Canvas**: `1800 × 1500` logical world units projected equirectangularly from WGS84 `[-5.6°..10.2° E, 41.1°..51.5° N]`.
- **Landmasses**: Metropolitan France (**142** coastline/border vertices) + **Corsica** (**28** vertices).
- **Neighboring Context**: UK (southern England/Wales), Belgium, Germany, Switzerland, Italy (plus northern Sardinia tip), Spain — rendered subtly behind France so France pops visually.
- **13 Administrative Regions**: Île-de-France, Hauts-de-France, Normandie, Bretagne, Pays de la Loire, Centre-Val de Loire, Grand Est, Bourgogne-Franche-Comté, Auvergne-Rhône-Alpes, Nouvelle-Aquitaine, Occitanie, PACA, and Corse.
- **78 Real Cities & Towns** with true `(lat, lon)`, population indices, prosperity multipliers, coastal markers, and hub flags — including Paris, Lyon, Marseille, Toulouse, Nice, Nantes, Montpellier, Strasbourg, Bordeaux, Lille, Rennes, Reims, Dijon, Brest, Ajaccio, Bastia, Calvi, and Porto-Vecchio.
- **11 Real Rivers**: Seine, Loire, Rhône, Garonne, Saône, Marne, Rhin, Dordogne, Meuse, Moselle, Somme.
- **Biomes**: Alps, Pyrenees, Massif Central, Cévennes, Jura, Vosges, Corsican Mountains, Landes, Ardennes, Sologne, Morvan, Brittany woodlands, Vosges foothills, Normandy bocage, Limousin.
- **Distance Calculation**: True **Haversine great-circle distance** multiplied by `railCurvatureFactor = 1.12` (e.g., Paris–Lyon ≈ 439 km, Paris–Marseille ≈ 740 km, Paris–Orléans ≈ 124 km).

---

## 3. Time Scale & Realistic Kinematics
- **Clock Scale**: At `1×`, **1 real second = 1 game minute** (`2×` = 2 min/s, `4×` = 4 min/s, `0×` = paused).
- **Day/Night & Clock**: Displayed live in HUD as `Day X · HH:MM`. Day starts at `08:00` on Day 1.
- **Accounting Period**: `180` game minutes (`3` game hours) = 1 accounting period (fares, station rent, upkeep, fuel, salaries, loan interest, RP accrual, market ticks, and AI turns).
- **Kinematics** (integrated in `m/s` and `m/s²` with sub-stepping so curves stay exact at `4×`):
  - Effective target speed:
    $$v_{\text{target}} = \min\big(v_{\text{model}}, \; v_{\text{lineLimit}}, \; v_{\text{terrainCap}}, \; v_{\text{conditionCap}}\big) \times m_{\text{weather}}$$
  - Braking distance check:
    $$d_{\text{stop}} = \frac{v^2}{2 a_{\text{brake}}} + 120\text{ m}$$
  - Acceleration / cruising / braking phase updates `speedKmh`, `motionPhase`, `distanceRemainingKm`, and `etaGameMinutes` continuously.
  - Station stop dwell: `2.5` game minutes (reduced slightly by station level & boarding research).
- **Line Speed Classes** (`src/config/balance.json`):
  - `classic_160` (**160 km/h**): `1.0×` cost — starter regional TER tracks.
  - `intercity_200` (**200 km/h**): `1.45×` cost — unlocked via Tier 2 research (`intercity_200_upgrade`).
  - `lgv_320` (**320 km/h**): `2.35×` cost — unlocked via Tier 3 research (`lgv_320_infrastructure`). Dedicated grade-separated viaducts allow TGVs to hit **320 km/h** (282 km/h in heavy alpine sections ≥25% mountain).
  - Existing tracks can be **upgraded in place** (`Classic 160 → IC 200 → LGV 320`) from the City panel.

---

## 4. Verified Modern Rolling Stock (`src/config/trains.json`)
All **19** modern trains carry verified manufacturer/Wikipedia specs in `sourceNote`:

| Tier | Model | Top Speed | Cars | Length | Power | Power Type | Cap |
|---|---|---:|---:|---:|---:|---|---:|
| T1 | Alstom X 73500 (A-TER) | 140 km/h | 1 | 28.9 m | 514 kW | diesel | 78 |
| T1 | Bombardier Z 50000 Francilien | 140 km/h | 7 | 94.3 m | 2,950 kW | electric | 405 |
| T1 | Bombardier AGC (B 82500 BiBi) | 160 km/h | 4 | 72.8 m | 1,300 kW | bimode | 212 |
| T1 | Bombardier AGC (Z 27500 ZGC) | 160 km/h | 4 | 72.8 m | 1,300 kW | electric | 220 |
| T1 | Alstom Coradia Régiolis (4-car) | 160 km/h | 4 | 72.0 m | 1,800 kW | bimode | 220 |
| T1 | Alstom Coradia Régiolis (6-car) | 160 km/h | 6 | 110.0 m | 2,700 kW | bimode | 354 |
| T1 | Bombardier Regio 2N (Z 55500) | 160 km/h | 6 | 80.9 m | 2,400 kW | electric | 365 |
| T2 | Alstom Coradia Liner (B 85000) | 160 km/h | 6 | 110.0 m | 2,700 kW | bimode | 269 |
| T2 | Bombardier Regio 2N V200 (Omneo Z 56500) | 200 km/h | 8 | 110.0 m | 3,200 kW | electric | 417 |
| T2 | SNCF BB 26000 Sybic + 7 Corail | 200 km/h | 8 | 200.0 m | 5,600 kW | electric | 440 |
| T2 | Siemens Vectron + 8 Intercités | 200 km/h | 9 | 228.0 m | 6,400 kW | electric | 504 |
| T2 | CAF Oxygène (Z 26700) | 200 km/h | 10 | 188.0 m | 4,000 kW | electric | 420 |
| T3 | Alstom TGV Atlantique | 300 km/h | 12 | 237.5 m | 8,800 kW | electric | 485 |
| T3 | Frecciarossa 1000 (ETR 1000) | 300 km/h | 8 | 202.0 m | 9,800 kW | electric | 457 |
| T3 | Alstom TGV Réseau | 320 km/h | 10 | 200.2 m | 8,800 kW | electric | 377 |
| T3 | Alstom TGV Duplex | 320 km/h | 10 | 200.0 m | 8,800 kW | electric | 510 |
| T3 | Alstom TGV Euroduplex (2N2) | 320 km/h | 10 | 200.2 m | 9,400 kW | electric | 556 |
| T3 | Siemens Velaro e320 (Class 374) | 320 km/h | 16 | 400.0 m | 16,000 kW | electric | 902 |
| T3 | Alstom TGV M (Avelia Horizon) | 320 km/h | 11 | 202.0 m | 7,800 kW | electric | 740 |

Every train renders on the map as an **articulated multi-car consist** following track spline curves, matching car count, nose profile, livery colors, and double-deck proportions, with zoom-adaptive scaling so trains remain legible and clickable across every zoom level.

---

## 5. Economy, Demand & Balance Targets
- **Gravity OD Demand**:
  $$D_{ij} = k \cdot \frac{(P_i P_j)^{0.5}}{(d_{ij}/220)^{0.55}} \cdot \text{prosperity} \cdot \text{festival} \cdot \text{tierScale}$$
- **Multinomial Logit Competition**: Competing routes split demand by speed, comfort, reliability, fare multiplier (`priceElasticity = 1.25`), and operator reputation.
- **Materials Market**: Steel, Wood, Stone, Fuel, Electronics with Ornstein-Uhlenbeck mean-reverting prices + seasonal sine wave + event shocks. `sellSpread = 0.88` eliminates buy/sell arbitrage.
- **Pacing Targets**:
  - **First Fare & Profit**: Starter Paris–Orléans (`124 km`) completes first outbound trip in ~49 real seconds at `1×` (profit well within 3 minutes at `1×` or `2×`).
  - **Unlock Cadence**: New research / rolling stock / line-class unlock every ~5–10 minutes of play across 18 DAG research nodes.
- **Zero Dead Ends**: Triggering Restructuring Bond clears negative cash to at least `+$25,000` (minimum `$55,000` bond), grants a 12-period loan interest pause, pauses R&D spend, and activates a **Public Service Charter** stipend until cash reaches `$35,000`.

---

## 6. Progression, Rivals & Events
- **3 AI Rival Operators** (`src/config/rivals.json`):
  - **Flèche Sud** (Lyon–Marseille, `#D55E00`, dashed, express strategy)
  - **RailLibre** (Lille–Amiens, `#0072B2`, dotted, budget strategy)
  - **Horizon LGV** (Bordeaux–Toulouse, `#CC79A7`, double line, luxury strategy)
- **6 Campaign Chapters**: *Premier TER* → *Étoile de Paris* → *Corridor 200* → *Cap à Grande Vitesse* → *Traversée Corse* → *L'Hexagone Uni*.
- **30 Achievements** (6 categories × 5), **16 Dynamic Events** (Alpine Blizzard, Mistral, Atlantic Gale, Mediterranean Squall, Electricity Surge, Steel Shortage, Tour de France, Cannes, Fête des Lumières, Paris Expo, SNCF Tenders).
- **Audio & Accessibility**: Pure procedural Web Audio API (3 modern music tiers, welded-rail hum, TER/IC/TGV horn chimes, weather beds, 11 throttled cues), Okabe-Ito-inspired colorblind-safe palette + line dash patterns, reduced-motion toggle, touch pinch/drag/tap + mouse/keyboard (`Space` pause, `1/2/3` speed, `B` build, `F` fit France).
