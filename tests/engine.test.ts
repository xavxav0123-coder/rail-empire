import { afterEach, describe, expect, it } from 'vitest';
import { GAME_CONFIG, getCityById, getTrainConfig } from '../src/sim/config.ts';
import {
  MATERIAL_IDS,
  getResearchEffects,
  getStaffCountTotal,
  getTotalStoredMaterials,
  splitDemandByCompetition,
} from '../src/sim/economy.ts';
import { RailEmpireEngine } from '../src/sim/engine.ts';
import { getCompanyConnectedCities, getCompanyConnectedContinents } from '../src/sim/graph.ts';
import {
  SAVE_VERSION,
  deleteSaveSlot,
  exportSaveToJson,
  importSaveFromJson,
  listSaveSlots,
  loadGameFromSlot,
  loadGameFromSlotDetailed,
  loadSettings,
  saveGameToSlot,
  saveSettings,
} from '../src/sim/storage.ts';
import { getStationPortal, getStationWorldPos } from '../src/sim/stations.ts';
import { buildSegmentWaypoints, distanceBetweenKm, isChannelTunnelPair } from '../src/sim/terrain.ts';
import type { GameState, LineClass } from '../src/sim/types.ts';

function stepSeconds(engine: RailEmpireEngine, state: GameState, secondsAt1x: number, dt = 0.25): void {
  const prevSpeed = state.speed;
  state.speed = 1;
  const steps = Math.round(secondsAt1x / dt);
  for (let i = 0; i < steps; i++) {
    engine.step(state, dt);
  }
  state.speed = prevSpeed;
}

function stepPeriods(engine: RailEmpireEngine, state: GameState, periods: number): void {
  const prevSpeed = state.speed;
  state.speed = 1;
  const target = state.monthIndex + periods;
  while (state.monthIndex < target) {
    engine.step(state, 1.0);
  }
  state.speed = prevSpeed;
}

function unlockAllTechs(state: GameState): void {
  const p = state.companies.player;
  p.unlockedTechs = GAME_CONFIG.research.map((n) => n.id);
  p.eraReached = 3;
}

function setupStarterLine(
  engine: RailEmpireEngine,
  state: GameState,
  lineClass: LineClass = 'classic_160'
): { routeId: string; trainId: string; hubId: string; neighborId: string } {
  const region = GAME_CONFIG.world.startingRegions[0];
  const buildRes = engine.buildTrack(state, 'player', region.hubCityId, region.suggestedNeighborId, lineClass);
  expect(buildRes.ok, `buildTrack failed: ${buildRes.reason ?? ''}`).toBe(true);
  const routeRes = engine.createRoute(
    state,
    'player',
    [region.hubCityId, region.suggestedNeighborId],
    'Paris – Orléans TER',
    1.0,
    false
  );
  expect(routeRes.ok, `createRoute failed: ${routeRes.reason ?? ''}`).toBe(true);
  const train = state.trains.find((t) => t.companyId === 'player')!;
  expect(engine.assignTrainToRoute(state, 'player', train.id, routeRes.id!).ok).toBe(true);
  return { routeId: routeRes.id!, trainId: train.id, hubId: region.hubCityId, neighborId: region.suggestedNeighborId };
}

function installMemoryLocalStorage(): { restore: () => void } {
  const store = new Map<string, string>();
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mock });
  return {
    restore() {
      if (prevDescriptor) Object.defineProperty(globalThis, 'localStorage', prevDescriptor);
      else delete (globalThis as { localStorage?: Storage }).localStorage;
    },
  };
}

let storageCleanup: (() => void) | null = null;
afterEach(() => {
  if (storageCleanup) {
    storageCleanup();
    storageCleanup = null;
  }
});

describe('Expanded Europe Geography (France, W. Germany, N. Italy, S. England) & Modern Rolling Stock', () => {
  it('loads 23 playable regions, 270 cities (>=109 French incl. Sète), and expanded European areas', () => {
    expect(GAME_CONFIG.world.cities.length).toBe(270);
    expect(GAME_CONFIG.world.continents.length).toBe(23);
    expect(GAME_CONFIG.world.landmasses.length).toBeGreaterThanOrEqual(20);
    expect(GAME_CONFIG.world.neighbors.length).toBeGreaterThanOrEqual(15);
    expect(GAME_CONFIG.world.rivers.length).toBeGreaterThanOrEqual(20);

    const frCities = GAME_CONFIG.world.cities.filter(
      (c) =>
        ![
          'west_germany',
          'north_italy',
          'south_england',
          'switzerland_li',
          'west_austria',
          'south_germany',
          'north_east_germany',
          'central_south_italy',
          'north_spain',
          'uk_midlands_north',
        ].includes(c.continent)
    );
    expect(frCities.length).toBeGreaterThanOrEqual(109); // 79 original + >=30 new French cities

    const corsicaCities = GAME_CONFIG.world.cities.filter((c) => c.continent === 'corse');
    expect(corsicaCities.length).toBeGreaterThanOrEqual(2);
    for (const id of [
      'paris', 'lyon', 'marseille', 'ajaccio', 'bastia', 'sete', 'nice', 'calais',
      'cologne', 'dusseldorf', 'frankfurt', 'stuttgart',
      'turin', 'milan', 'genoa', 'bologna', 'venice',
      'london', 'brighton', 'southampton', 'bristol', 'dover', 'folkestone',
      'zurich', 'geneva', 'basel', 'bern', 'vaduz',
      'innsbruck', 'bregenz',
      'munich', 'nuremberg', 'hamburg', 'berlin', 'leipzig', 'dresden',
      'florence', 'rome', 'naples', 'bari',
      'madrid', 'barcelona', 'zaragoza', 'bilbao',
      'birmingham', 'manchester', 'leeds', 'liverpool',
    ]) {
      expect(getCityById(GAME_CONFIG, id), `Missing city ${id}`).toBeDefined();
    }
  });

  it('computes accurate Haversine rail distances between major French cities', () => {
    const paris = getCityById(GAME_CONFIG, 'paris')!;
    const lyon = getCityById(GAME_CONFIG, 'lyon')!;
    const marseille = getCityById(GAME_CONFIG, 'marseille')!;
    const lille = getCityById(GAME_CONFIG, 'lille')!;
    const bordeaux = getCityById(GAME_CONFIG, 'bordeaux')!;

    const pLyon = distanceBetweenKm(paris, lyon, GAME_CONFIG.world);
    const pMarseille = distanceBetweenKm(paris, marseille, GAME_CONFIG.world);
    const pLille = distanceBetweenKm(paris, lille, GAME_CONFIG.world);
    const pBordeaux = distanceBetweenKm(paris, bordeaux, GAME_CONFIG.world);

    expect(pLyon).toBeGreaterThan(410);
    expect(pLyon).toBeLessThan(470);
    expect(pMarseille).toBeGreaterThan(700);
    expect(pMarseille).toBeLessThan(790);
    expect(pLille).toBeGreaterThan(210);
    expect(pLille).toBeLessThan(255);
    expect(pBordeaux).toBeGreaterThan(520);
    expect(pBordeaux).toBeLessThan(610);
  });

  it('includes all required real modern train models with verified specs and sources', () => {
    expect(GAME_CONFIG.trains.length).toBeGreaterThanOrEqual(15);
    const requiredIds = [
      ['tgv_duplex', 320],
      ['regiolis_4', 160],
      ['agc_b82500', 160],
      ['regio2n_v200', 200],
      ['velaro_e320', 320],
      ['siemens_vectron', 200],
    ] as const;

    for (const [id, speed] of requiredIds) {
      const m = getTrainConfig(GAME_CONFIG, id);
      expect(m, `Missing model ${id}`).toBeDefined();
      expect(m!.speedKmh).toBe(speed);
      expect(m!.cars).toBeGreaterThanOrEqual(1);
      expect(m!.lengthMeters).toBeGreaterThan(20);
      expect(m!.powerKw).toBeGreaterThan(300);
      expect(m!.accelMs2).toBeGreaterThan(0.3);
      expect(m!.brakeMs2).toBeGreaterThan(0.5);
      expect(m!.sourceNote).toMatch(/^https?:\/\/|https?:\/\//);
    }

    expect(GAME_CONFIG.achievements.length).toBe(30);
    expect(GAME_CONFIG.campaign.length).toBe(6);
    expect(GAME_CONFIG.rivals.length).toBe(3);
  });

  it('research tree is an acyclic DAG with valid references', () => {
    const byId = new Map(GAME_CONFIG.research.map((n) => [n.id, n]));
    const visited = new Set<string>();
    const stack = new Set<string>();
    const dfs = (id: string) => {
      if (stack.has(id)) throw new Error(`Cycle detected at ${id}`);
      if (visited.has(id)) return;
      stack.add(id);
      const node = byId.get(id)!;
      for (const req of node.requires) {
        expect(byId.has(req), `Unknown prerequisite ${req} in ${id}`).toBe(true);
        dfs(req);
      }
      stack.delete(id);
      visited.add(id);
    };
    for (const n of GAME_CONFIG.research) dfs(n.id);
    expect(visited.size).toBe(GAME_CONFIG.research.length);
  });
});

describe('Real-Time Clock, Kinematics & Line Speed Limits', () => {
  it('advances strictly 1 game minute per real second at 1x speed (and scales 2x/4x/pause)', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 42 });
    const startMin = state.gameMinutesTotal;

    state.speed = 1;
    stepSeconds(engine, state, 60, 0.25);
    expect(state.gameMinutesTotal - startMin).toBeCloseTo(60, 3);

    state.speed = 0;
    const pausedMin = state.gameMinutesTotal;
    for (let i = 0; i < 40; i++) engine.step(state, 0.25);
    expect(state.gameMinutesTotal).toBe(pausedMin);

    state.speed = 4;
    for (let i = 0; i < 40; i++) engine.step(state, 0.25); // 10 real sec @ 4x = 40 min
    expect(state.gameMinutesTotal - pausedMin).toBeCloseTo(40, 3);
  });

  it('caps TGV Duplex at 160 on Classic, 200 on IC 200, and reaches 320 km/h on LGV 320', () => {
    const runCorridor = (lineClass: LineClass) => {
      const engine = new RailEmpireEngine(GAME_CONFIG);
      const state = engine.createNewGame({ seed: 101, includeRivals: false });
      unlockAllTechs(state);
      state.companies.player.cash = 5_000_000;
      state.companies.player.autoBuyShortage = true;

      const res = engine.buildTrack(state, 'player', 'paris', 'lyon', lineClass);
      expect(res.ok, res.reason).toBe(true);
      const rt = engine.createRoute(state, 'player', ['paris', 'lyon'], 'Paris-Lyon Test', 1.0);
      expect(rt.ok).toBe(true);
      const buy = engine.buyTrain(state, 'player', 'tgv_duplex', 'paris');
      expect(buy.ok, buy.reason).toBe(true);
      const tgv = state.trains.find((t) => t.id === buy.id)!;
      expect(engine.assignTrainToRoute(state, 'player', tgv.id, rt.id!).ok).toBe(true);

      let maxSpeed = 0;
      let sawAccel = false;
      let sawCruise = false;
      let sawBrake = false;
      let sawStop = false;

      state.speed = 4; // 0.25 real sec * 4x = 1 game min per tick
      for (let min = 0; min < 220; min++) {
        engine.step(state, 0.25);
        if (tgv.speedKmh > maxSpeed) maxSpeed = tgv.speedKmh;
        if (tgv.motionPhase === 'accelerating') sawAccel = true;
        if (tgv.motionPhase === 'cruising') sawCruise = true;
        if (tgv.motionPhase === 'braking') sawBrake = true;
        if (tgv.motionPhase === 'stopped' && min > 40) sawStop = true;
      }
      return { maxSpeed, sawAccel, sawCruise, sawBrake, sawStop, distKm: tgv.distanceTraveledKm };
    };

    const classic = runCorridor('classic_160');
    const ic200 = runCorridor('intercity_200');
    const lgv320 = runCorridor('lgv_320');

    expect(classic.maxSpeed).toBeLessThanOrEqual(160.1);
    expect(classic.maxSpeed).toBeGreaterThan(135);
    expect(ic200.maxSpeed).toBeLessThanOrEqual(200.1);
    expect(ic200.maxSpeed).toBeGreaterThan(170);
    expect(lgv320.maxSpeed).toBeCloseTo(320, 0);
    expect(lgv320.sawAccel).toBe(true);
    expect(lgv320.sawCruise).toBe(true);
    expect(lgv320.sawBrake).toBe(true);
    expect(lgv320.sawStop).toBe(true);
    expect(lgv320.distKm).toBeGreaterThan(classic.distKm);
  });

  it('upgrades an existing Classic 160 line to IC 200 and LGV 320', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 202, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 1_500_000;
    const b = engine.buildTrack(state, 'player', 'paris', 'lyon', 'classic_160');
    expect(b.ok).toBe(true);
    const seg = state.tracks.find((t) => t.id === b.id)!;
    expect(seg.speedLimitKmh).toBe(160);

    expect(engine.upgradeTrackLineClass(state, 'player', seg.id, 'intercity_200').ok).toBe(true);
    expect(seg.lineClass).toBe('intercity_200');
    expect(seg.speedLimitKmh).toBe(200);

    expect(engine.upgradeTrackLineClass(state, 'player', seg.id, 'lgv_320').ok).toBe(true);
    expect(seg.lineClass).toBe('lgv_320');
    expect(seg.speedLimitKmh).toBe(320);
    expect(state.companies.player.stats.lgvSegmentsBuilt).toBe(1);
  });

  it('unlocks Tier 2 (InterCity 200) within 10 real minutes at 1x speed on normal play', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 123, difficulty: 'standard', includeRivals: true });
    setupStarterLine(engine, state);

    // Simulate 10 real minutes (600 seconds) at 1x speed, researching Tier 2 chain as soon as affordable
    for (let sec = 0; sec < 600; sec += 0.25) {
      engine.step(state, 0.25);
      if (state.companies.player.eraReached >= 2) break;
      for (const techId of ['modular_ter_traction', 'continuous_welded_rail', 'intercity_200_upgrade']) {
        if (!state.companies.player.unlockedTechs.includes(techId)) {
          engine.researchTech(state, 'player', techId);
        }
      }
    }

    expect(state.companies.player.eraReached).toBeGreaterThanOrEqual(2);
    expect(state.companies.player.unlockedTechs).toContain('intercity_200_upgrade');
  });
});

describe('Simulation Determinism, Economy & Zero Dead Ends', () => {
  it('produces identical state for identical seeds across multiple periods', () => {
    const run = () => {
      const e = new RailEmpireEngine(GAME_CONFIG);
      const s = e.createNewGame({ seed: 987654, includeRivals: true });
      setupStarterLine(e, s);
      stepPeriods(e, s, 4);
      return {
        cash: s.companies.player.cash,
        pax: s.companies.player.stats.totalPassengers,
        prices: s.market.prices,
        rng: s.rngState,
      };
    };
    expect(run()).toEqual(run());
  });

  it('earns first fare & profit well within 3 real minutes at 1x speed', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 55, difficulty: 'standard', includeRivals: true });
    setupStarterLine(engine, state);

    // Run 180 real seconds at 1x (= 3 minutes real time = 1 full 3-hour period)
    stepSeconds(engine, state, 180, 0.25);
    expect(state.companies.player.stats.totalPassengers).toBeGreaterThan(50);
    expect(state.companies.player.stats.totalRevenue).toBeGreaterThan(0);
    expect(state.companies.player.lastMonthRevenue).toBeGreaterThan(0);
  });

  it('prevents buy-and-sell market arbitrage exploit via spread', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 303 });
    const before = state.companies.player.cash;
    const mat = MATERIAL_IDS[0];
    expect(engine.buyMaterial(state, 'player', mat, 20).ok).toBe(true);
    expect(engine.sellMaterial(state, 'player', mat, 20).ok).toBe(true);
    expect(state.companies.player.cash).toBeLessThan(before);
    expect(getTotalStoredMaterials(state.companies.player)).toBeLessThanOrEqual(
      state.companies.player.warehouseCapacity
    );
  });

  it('guarantees zero dead ends: restructuring bailout lifts deep debt positive', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 404, difficulty: 'tycoon' });
    state.companies.player.cash = -75_000;
    state.companies.player.researchBudget = 5_000;

    const bail = engine.triggerBailout(state, 'player');
    expect(bail.ok).toBe(true);
    expect(state.companies.player.cash).toBeGreaterThan(0);
    expect(state.companies.player.mailCharterActive).toBe(true);

    // Stepping several periods keeps cash supported by charter stipend
    stepPeriods(engine, state, 6);
    expect(state.companies.player.cash).toBeGreaterThan(0);
    expect(state.companies.player.stats.usedRestructuring).toBe(true);
  });

  it('handles staff hire/fire, research unlocks, rival competition split, and Corsica sea gate', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 707 });
    const p = state.companies.player;
    const initStaff = getStaffCountTotal(p);
    expect(engine.hireStaff(state, 'player', 'conductor').ok).toBe(true);
    expect(getStaffCountTotal(p)).toBe(initStaff + 1);
    expect(engine.fireStaff(state, 'player', 'conductor').ok).toBe(true);

    // Corsica subsea link blocked before research
    p.cash = 2_000_000;
    p.eraReached = 3;
    const blockedCorsica = engine.getTrackPreview(state, 'player', 'nice', 'bastia', 'classic_160');
    expect(blockedCorsica?.allowed).toBe(false);
    expect(blockedCorsica?.blockReason?.toLowerCase()).toContain('corsica');

    unlockAllTechs(state);
    expect(getResearchEffects(p, GAME_CONFIG).seaTunnelUnlock).toBe(true);
    const okCorsica = engine.getTrackPreview(state, 'player', 'nice', 'bastia', 'classic_160');
    expect(okCorsica?.allowed).toBe(true);
    expect(engine.buildTrack(state, 'player', 'nice', 'bastia', 'classic_160').ok).toBe(true);
    expect(getCompanyConnectedCities(state, 'player')).toContain('bastia');
    expect(getCompanyConnectedContinents(state, 'player', GAME_CONFIG)).toContain('corse');

    // MNL competition split awards higher share to faster, more comfortable service
    const split = splitDemandByCompetition(
      100,
      [
        { companyId: 'player', fareMultiplier: 1.0, speedIndex: 1.5, comfortIndex: 0.9, reliabilityIndex: 0.96, reputation: 80 },
        { companyId: 'ironclad', fareMultiplier: 1.15, speedIndex: 0.8, comfortIndex: 0.72, reliabilityIndex: 0.92, reputation: 60 },
      ],
      1.25
    );
    expect(split.player).toBeGreaterThan(split.ironclad);
    expect(split.player + split.ironclad).toBeGreaterThan(50);
  });

  it('persists and restores save v2 slots accurately with readback verification', () => {
    storageCleanup = installMemoryLocalStorage().restore;
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 808, companyName: 'TGV Express Test' });
    setupStarterLine(engine, state);
    stepSeconds(engine, state, 95, 0.25);

    const saveRes = saveGameToSlot(1, state, engine.getNetWorth(state, 'player'));
    expect(saveRes.ok).toBe(true);
    expect(saveRes.bytes).toBeGreaterThan(100);
    expect(saveRes.verifiedAtIso).toBeDefined();

    const slots = listSaveSlots();
    const meta = slots.find((s) => s.slot === 1)!;
    expect(meta.empty).toBe(false);
    expect(meta.companyName).toBe('TGV Express Test');
    expect(meta.dayNumber).toBe(state.dayNumber);

    const loadedRes = loadGameFromSlotDetailed(1);
    expect(loadedRes.state).not.toBeNull();
    expect(loadedRes.state!.version).toBe(SAVE_VERSION);
    expect(loadedRes.state!.gameMinutesTotal).toBeCloseTo(state.gameMinutesTotal, 3);
    expect(loadedRes.state!.tracks.filter((t) => t.companyId === 'player').length).toBe(1);
    expect(loadedRes.state!.tracks.length).toBe(4); // 1 player + 3 AI rivals

    // Export / import JSON backup roundtrip
    const backup = exportSaveToJson(state, engine.getNetWorth(state, 'player'));
    const imported = importSaveFromJson(backup);
    expect(imported.state).not.toBeNull();
    expect(imported.state!.tracks.length).toBe(4);
    expect(imported.state!.companies.player.name).toBe('TGV Express Test');
    expect(importSaveFromJson('not json').state).toBeNull();
    expect(importSaveFromJson(JSON.stringify({ version: 99, state: {} })).state).toBeNull();

    // Verify failure reporting if localStorage returns empty after write
    const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        get length() { return 0; },
        clear() {},
        key() { return null; },
        removeItem() {},
        setItem() {},
        getItem() { return null; },
      },
    });
    const failedSave = saveGameToSlot(2, state, engine.getNetWorth(state, 'player'));
    expect(failedSave.ok).toBe(false);
    expect(failedSave.error).toBeTruthy();
    if (prevDescriptor) Object.defineProperty(globalThis, 'localStorage', prevDescriptor);

    deleteSaveSlot(1);
    expect(loadGameFromSlot(1)).toBeNull();
  });
});

describe('International Regions, Channel Tunnel & Legacy Save Migration', () => {
  it('treats Belgium/Switzerland as land (no false sea crossings) and routes Channel Tunnel via Coquelles-Folkestone', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 901, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 10_000_000;
    state.companies.player.autoBuyShortage = true;

    for (const [a, b] of [
      ['paris', 'cologne'],
      ['paris', 'frankfurt'],
      ['paris', 'stuttgart'],
      ['lyon', 'turin'],
    ]) {
      const prev = engine.getTrackPreview(state, 'player', a, b, 'lgv_320');
      expect(prev, `${a}-${b} preview missing`).not.toBeNull();
      expect(prev!.allowed, `${a}-${b} blocked: ${prev!.blockReason ?? ''}`).toBe(true);
      expect(prev!.hasSeaCrossing, `${a}-${b} falsely marked sea crossing`).toBe(false);
    }

    const eurostar = engine.getTrackPreview(state, 'player', 'paris', 'london', 'lgv_320');
    expect(eurostar?.allowed).toBe(true);
    expect(eurostar?.hasSeaCrossing).toBe(true);
    expect(eurostar?.structureType).toBe('subsea_tunnel');
    expect(eurostar!.waypoints.length).toBeGreaterThanOrEqual(4);
    expect(eurostar!.distanceKm).toBeGreaterThan(420);
    expect(eurostar!.distanceKm).toBeLessThan(560);

    const chunnel = engine.getTrackPreview(state, 'player', 'calais', 'folkestone', 'intercity_200');
    expect(chunnel?.allowed).toBe(true);
    expect(chunnel?.hasSeaCrossing).toBe(true);
    expect(chunnel?.structureType).toBe('subsea_tunnel');
  });

  it('locks international regions in Campaign until requirements are met and allows them in Sandbox', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const campaign = engine.createNewGame({ seed: 902, mode: 'campaign', includeRivals: false });
    const p = campaign.companies.player;
    expect(engine.isRegionUnlocked(campaign, 'player', 'west_germany')).toBe(false);
    expect(engine.isRegionUnlocked(campaign, 'player', 'north_italy')).toBe(false);
    expect(engine.isRegionUnlocked(campaign, 'player', 'south_england')).toBe(false);

    const blockedDE = engine.getTrackPreview(campaign, 'player', 'paris', 'cologne', 'classic_160');
    expect(blockedDE?.allowed).toBe(false);
    expect(blockedDE?.blockReason?.toLowerCase()).toContain('western germany');

    // Connect 4 cities + grant cash/RP so Western Germany unlocks (25 + 45 + 35 = 105 RP total for all 3)
    p.cash = 2_000_000;
    p.rp = 120;
    p.autoBuyShortage = true;
    for (const target of ['orleans', 'reims', 'rouen']) {
      expect(engine.buildTrack(campaign, 'player', 'paris', target, 'classic_160').ok).toBe(true);
    }
    expect(engine.unlockRegion(campaign, 'player', 'west_germany').ok).toBe(true);
    expect(engine.isRegionUnlocked(campaign, 'player', 'west_germany')).toBe(true);
    expect(engine.getTrackPreview(campaign, 'player', 'paris', 'cologne', 'classic_160')?.allowed).toBe(true);

    // Southern England requires Channel Tunnel tech + 6 cities
    expect(engine.unlockRegion(campaign, 'player', 'south_england').ok).toBe(false);
    for (const target of ['lille', 'calais']) {
      expect(engine.buildTrack(campaign, 'player', 'paris', target, 'classic_160').ok).toBe(true);
    }
    unlockAllTechs(campaign);
    expect(engine.unlockRegion(campaign, 'player', 'south_england').ok).toBe(true);
    expect(engine.unlockRegion(campaign, 'player', 'north_italy').ok).toBe(true);
    expect(engine.buildTrack(campaign, 'player', 'paris', 'london', 'lgv_320').ok).toBe(true);

    // Sandbox unlocks all regions immediately
    const sandbox = engine.createNewGame({ seed: 903, mode: 'sandbox', includeRivals: false });
    expect(engine.isRegionUnlocked(sandbox, 'player', 'west_germany')).toBe(true);
    expect(engine.isRegionUnlocked(sandbox, 'player', 'north_italy')).toBe(true);
    expect(engine.isRegionUnlocked(sandbox, 'player', 'south_england')).toBe(true);
  });

  it('connects every city (incl. all new French and international cities) and runs trains accurately on signature corridors', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 904, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 100_000_000;
    state.companies.player.autoBuyShortage = true;

    // Verify every single city across all 23 regions can connect to its nearest same-region neighbor
    expect(GAME_CONFIG.world.cities.length).toBe(270);
    for (const city of GAME_CONFIG.world.cities) {
      let nearest = GAME_CONFIG.world.cities[0];
      let bestDist = Infinity;
      for (const other of GAME_CONFIG.world.cities) {
        if (other.id === city.id || other.continent !== city.continent) continue;
        const d = distanceBetweenKm(city, other, GAME_CONFIG.world);
        if (d < bestDist) {
          bestDist = d;
          nearest = other;
        }
      }
      const prev = engine.getTrackPreview(state, 'player', city.id, nearest.id, 'classic_160');
      expect(prev?.allowed, `Failed connecting ${city.id} -> ${nearest.id}: ${prev?.blockReason ?? ''}`).toBe(true);
    }

    // Build and run trains on the 4 signature international corridors
    const corridors: Array<[string, string, string]> = [
      ['paris', 'london', 'velaro_e320'],
      ['lyon', 'turin', 'tgv_duplex'],
      ['paris', 'cologne', 'tgv_duplex'],
      ['paris', 'frankfurt', 'velaro_e320'],
    ];
    const runningTrains: string[] = [];
    for (const [a, b, modelId] of corridors) {
      const bRes = engine.buildTrack(state, 'player', a, b, 'lgv_320');
      expect(bRes.ok, `${a}-${b} build failed: ${bRes.reason ?? ''}`).toBe(true);
      const rRes = engine.createRoute(state, 'player', [a, b], `${a}-${b} Express`, 1.0);
      expect(rRes.ok, `${a}-${b} route failed: ${rRes.reason ?? ''}`).toBe(true);
      const tRes = engine.buyTrain(state, 'player', modelId, a);
      expect(tRes.ok, `${modelId} buy failed: ${tRes.reason ?? ''}`).toBe(true);
      expect(engine.assignTrainToRoute(state, 'player', tRes.id!, rRes.id!).ok).toBe(true);
      runningTrains.push(tRes.id!);
    }

    const maxSpeeds = new Map<string, number>();
    state.speed = 4;
    for (let min = 0; min < 180; min++) {
      engine.step(state, 0.25);
      for (const id of runningTrains) {
        const tr = state.trains.find((t) => t.id === id)!;
        maxSpeeds.set(id, Math.max(maxSpeeds.get(id) ?? 0, tr.speedKmh));
      }
    }
    for (const id of runningTrains) {
      const tr = state.trains.find((t) => t.id === id)!;
      expect(maxSpeeds.get(id)!, `Train ${tr.name} didn't accelerate`).toBeGreaterThan(200);
      expect(tr.distanceTraveledKm, `Train ${tr.name} didn't travel`).toBeGreaterThan(50);
    }
  });

  it('hydrates legacy 1800x1500 v2 saves onto new 2400x2060 coordinates without data loss', () => {
    storageCleanup = installMemoryLocalStorage().restore;
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 905, companyName: 'Legacy France Co', includeRivals: false });
    setupStarterLine(engine, state);
    state.companies.player.cash = 123_456;
    state.companies.player.rp = 42;
    delete (state.companies.player as { unlockedRegions?: string[] }).unlockedRegions;

    // Overwrite track waypoints and train xy with stale pre-expansion 1800x1500 coordinates
    const seg = state.tracks[0];
    seg.waypoints = [{ x: 900, y: 380 }, { x: 870, y: 510 }];
    const tr = state.trains[0];
    tr.segmentProgress = 0.5;
    tr.x = 885;
    tr.y = 445;

    const saveRes = saveGameToSlot(1, state, engine.getNetWorth(state, 'player'));
    expect(saveRes.ok).toBe(true);
    const loaded = loadGameFromSlotDetailed(1).state!;
    expect(loaded).not.toBeNull();
    engine.hydrateLoadedState(loaded);

    const paris = getCityById(GAME_CONFIG, 'paris')!;
    const orleans = getCityById(GAME_CONFIG, 'orleans')!;
    expect(loaded.companies.player.cash).toBe(123_456);
    expect(loaded.companies.player.rp).toBe(42);
    expect(loaded.companies.player.name).toBe('Legacy France Co');
    expect(loaded.companies.player.unlockedRegions).toEqual([]);

    const reSeg = loaded.tracks[0];
    const startPt = reSeg.waypoints[0];
    const endPt = reSeg.waypoints[reSeg.waypoints.length - 1];
    expect(Math.hypot(startPt.x - paris.x, startPt.y - paris.y)).toBeLessThan(2);
    expect(Math.hypot(endPt.x - orleans.x, endPt.y - orleans.y)).toBeLessThan(2);

    const reTr = loaded.trains[0];
    expect(reTr.x).not.toBe(885);
    expect(reTr.y).not.toBe(445);
    expect(Math.abs(reTr.x - (paris.x + orleans.x) * 0.5)).toBeLessThan(60);
    expect(Math.abs(reTr.y - (paris.y + orleans.y) * 0.5)).toBeLessThan(60);
  });
});

describe('Trains & Tracks Expansion (54 models + non-electrified 120 km/h + 580 LGV + 620 MGV)', () => {
  it('loads all 54 trains sorted ascending with requested models and steep high-speed pricing', () => {
    expect(GAME_CONFIG.trains.length).toBe(54);
    const ids = new Set(GAME_CONFIG.trains.map((t) => t.id));
    for (const required of [
      'sncf_141r',
      'sncf_231_pacific',
      'bb67400',
      'x72500',
      'x73500',
      'bb9200',
      'tgv_sud_est',
      'tgv_atlantique',
      'tgv_m',
      'velaro_e320',
      'frecciarossa_1000',
    ]) {
      expect(ids.has(required), `Missing required train ${required}`).toBe(true);
    }

    // Strictly ascending price order from cheapest to most expensive
    for (let i = 1; i < GAME_CONFIG.trains.length; i++) {
      expect(GAME_CONFIG.trains[i].cost).toBeGreaterThanOrEqual(GAME_CONFIG.trains[i - 1].cost);
    }

    const cheapest = GAME_CONFIG.trains[0];
    const pacific = GAME_CONFIG.trains.find((t) => t.id === 'sncf_231_pacific')!;
    const x72500 = GAME_CONFIG.trains.find((t) => t.id === 'x72500')!;
    const tgvSudEst = GAME_CONFIG.trains.find((t) => t.id === 'tgv_sud_est')!;
    const tgvM = GAME_CONFIG.trains.find((t) => t.id === 'tgv_m')!;
    const velaro = GAME_CONFIG.trains.find((t) => t.id === 'velaro_e320')!;

    expect(cheapest.cost).toBe(26000);
    expect(pacific.speedKmh).toBe(130);
    expect(x72500.speedKmh).toBe(160);
    expect(x72500.capacity).toBe(228);
    expect(tgvSudEst.speedKmh).toBe(270);
    expect(tgvSudEst.capacity).toBe(345);
    expect(tgvM.cost).toBeGreaterThan(4_000_000);
    expect(velaro.cost).toBeGreaterThan(4_500_000);
  });

  it('enforces non-electrified track cost, speed cap, compatibility blocking, and electric-on-elec rules', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 1001, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 20_000_000;
    state.companies.player.autoBuyShortage = true;

    const pNon = engine.getTrackPreview(state, 'player', 'paris', 'orleans', 'nonelec_120')!;
    const pElec = engine.getTrackPreview(state, 'player', 'paris', 'orleans', 'classic_160')!;
    expect(pNon.allowed).toBe(true);
    expect(pNon.speedLimitKmh).toBe(120);
    expect(pNon.materials.electronics).toBe(0);
    expect(pNon.cashCost).toBeLessThan(pElec.cashCost);

    const bRes = engine.buildTrack(state, 'player', 'paris', 'orleans', 'nonelec_120');
    expect(bRes.ok).toBe(true);
    const seg = state.tracks[0];
    expect(seg.electrified).toBe(false);
    expect(seg.speedLimitKmh).toBe(120);

    const rRes = engine.createRoute(state, 'player', ['paris', 'orleans'], 'Rural Branch', 1.0);
    expect(rRes.ok).toBe(true);

    // Electric-only trains MUST be blocked with a clear explanation
    for (const electricId of ['agc_z27500', 'bb9200', 'tgv_sud_est', 'tgv_duplex']) {
      const t = engine.buyTrain(state, 'player', electricId, 'paris');
      expect(t.ok).toBe(true);
      const assign = engine.assignTrainToRoute(state, 'player', t.id!, rRes.id!);
      expect(assign.ok, `${electricId} should be blocked on non-electrified track`).toBe(false);
      expect(assign.reason?.toLowerCase()).toContain('non-electrified');
    }

    // Steam, diesel, and bi-mode MUST be allowed on non-electrified track
    for (const okId of ['sncf_141r', 'sncf_231_pacific', 'x73500', 'bb67400', 'x72500', 'regiolis_4']) {
      const t = engine.buyTrain(state, 'player', okId, 'paris');
      expect(t.ok).toBe(true);
      const assign = engine.assignTrainToRoute(state, 'player', t.id!, rRes.id!);
      expect(assign.ok, `${okId} should run on non-electrified track: ${assign.reason ?? ''}`).toBe(true);
    }

    // Pacific (130 km/h) and X 72500 (160 km/h) must be capped at 120 km/h on nonelec_120
    const pacificTr = state.trains.find((t) => t.modelId === 'sncf_231_pacific')!;
    const x72500Tr = state.trains.find((t) => t.modelId === 'x72500')!;
    state.speed = 4;
    let maxPac = 0;
    let maxX = 0;
    for (let i = 0; i < 60; i++) {
      engine.step(state, 0.25);
      maxPac = Math.max(maxPac, pacificTr.speedKmh);
      maxX = Math.max(maxX, x72500Tr.speedKmh);
    }
    expect(maxPac).toBeGreaterThan(80);
    expect(maxPac).toBeLessThanOrEqual(120.1);
    expect(maxX).toBeLessThanOrEqual(120.1);
  });

  it('upgrades tracks by paying exact difference and unlocks electric trains immediately', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 1002, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 30_000_000;
    state.companies.player.autoBuyShortage = true;

    const directLgv = engine.getTrackPreview(state, 'player', 'paris', 'lyon', 'lgv_320')!;
    const bNon = engine.buildTrack(state, 'player', 'paris', 'lyon', 'nonelec_120');
    expect(bNon.ok).toBe(true);
    const seg = state.tracks[0];
    const nonCost = seg.buildCost;

    const route = engine.createRoute(state, 'player', ['paris', 'lyon'], 'Paris-Lyon', 1.0);
    const bb9200 = engine.buyTrain(state, 'player', 'bb9200', 'paris');
    expect(engine.assignTrainToRoute(state, 'player', bb9200.id!, route.id!).ok).toBe(false);

    // Step upgrade nonelec_120 -> classic_160 -> intercity_200 -> lgv_320
    const u160Cost = engine.getTrackUpgradeCost(state, 'player', seg.id, 'classic_160');
    expect(u160Cost).toBeGreaterThan(0);
    const cashBefore160 = state.companies.player.cash;
    expect(engine.upgradeTrackLineClass(state, 'player', seg.id, 'classic_160').ok).toBe(true);
    expect(cashBefore160 - state.companies.player.cash).toBe(u160Cost);
    expect(seg.electrified).toBe(true);
    expect(seg.speedLimitKmh).toBe(160);

    // Electric BB 9200 can now run immediately, AND steam 141 R can also still run on electrified track!
    expect(engine.assignTrainToRoute(state, 'player', bb9200.id!, route.id!).ok).toBe(true);
    const steam = engine.buyTrain(state, 'player', 'sncf_141r', 'paris');
    expect(engine.assignTrainToRoute(state, 'player', steam.id!, route.id!).ok).toBe(true);

    const u200Cost = engine.getTrackUpgradeCost(state, 'player', seg.id, 'intercity_200');
    expect(engine.upgradeTrackLineClass(state, 'player', seg.id, 'intercity_200').ok).toBe(true);
    expect(seg.speedLimitKmh).toBe(200);

    const u320Cost = engine.getTrackUpgradeCost(state, 'player', seg.id, 'lgv_320');
    expect(engine.upgradeTrackLineClass(state, 'player', seg.id, 'lgv_320').ok).toBe(true);
    expect(seg.speedLimitKmh).toBe(320);

    // Total cost matches direct LGV build within rounding (~1%)
    const totalStepCost = nonCost + u160Cost + u200Cost + u320Cost;
    expect(Math.abs(totalStepCost - directLgv.cashCost)).toBeLessThan(directLgv.cashCost * 0.02 + 2000);

    // Direct skip upgrade nonelec_120 -> lgv_320 also charges exact difference
    const bNon2 = engine.buildTrack(state, 'player', 'paris', 'lille', 'nonelec_120');
    expect(bNon2.ok).toBe(true);
    const seg2 = state.tracks[1];
    const directLille = engine.getTrackPreview(state, 'player', 'paris', 'lille', 'lgv_320')!;
    // Compare after building; compute exact skip cost relative to baseline non-elec buildCost
    const baseNon = seg2.buildCost;
    const skipCost = engine.getTrackUpgradeCost(state, 'player', seg2.id, 'lgv_320');
    expect(engine.upgradeTrackLineClass(state, 'player', seg2.id, 'lgv_320').ok).toBe(true);
    expect(seg2.electrified).toBe(true);
    expect(seg2.speedLimitKmh).toBe(320);
    expect(baseNon + skipCost).toBeGreaterThan(baseNon * 3);
    void directLille;
  });

  it('gives rebalanced high-speed earnings advantage and migrates legacy track electrification with zero charges', () => {
    storageCleanup = installMemoryLocalStorage().restore;
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 1003, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 50_000_000;
    state.companies.player.autoBuyShortage = true;

    // Compare TGV M on LGV 320 vs 141 R on nonelec_120 on Paris-Lyon
    const runRevenue = (lineClass: LineClass, modelId: string) => {
      const s = engine.createNewGame({ seed: 1004, mode: 'sandbox', startingEra: 3, includeRivals: false });
      unlockAllTechs(s);
      s.companies.player.cash = 50_000_000;
      s.companies.player.autoBuyShortage = true;
      engine.buildTrack(s, 'player', 'paris', 'lyon', lineClass);
      const r = engine.createRoute(s, 'player', ['paris', 'lyon'], 'Test', 1.0);
      const t = engine.buyTrain(s, 'player', modelId, 'paris');
      engine.assignTrainToRoute(s, 'player', t.id!, r.id!);
      s.speed = 4;
      for (let i = 0; i < 400; i++) engine.step(s, 0.25);
      return s.routes[0].totalRevenue;
    };

    const steamRev = runRevenue('nonelec_120', 'sncf_141r');
    const tgvMRev = runRevenue('lgv_320', 'tgv_m');
    expect(tgvMRev).toBeGreaterThan(steamRev * 3);

    // Legacy track missing electrified flag hydrates safely with no cash deduction
    engine.buildTrack(state, 'player', 'paris', 'orleans', 'classic_160');
    const savedCash = state.companies.player.cash;
    delete (state.tracks[0] as { electrified?: boolean }).electrified;
    const saveRes = saveGameToSlot(1, state, engine.getNetWorth(state, 'player'));
    expect(saveRes.ok).toBe(true);
    const loaded = loadGameFromSlotDetailed(1).state!;
    engine.hydrateLoadedState(loaded);
    expect(loaded.tracks[0].electrified).toBe(true);
    expect(loaded.companies.player.cash).toBe(savedCash);
  });
});

describe('Improved AI Rivals & Network Filter Persistence', () => {
  it('assigns distinct teal/pink/brown colors and personalities to the 3 AI rivals', () => {
    const byId = new Map(GAME_CONFIG.rivals.map((r) => [r.id, r]));
    expect(byId.get('ironclad')?.color).toBe('#0D9488');
    expect(byId.get('ironclad')?.strategy).toBe('express');
    expect(byId.get('atlas')?.color).toBe('#DB2777');
    expect(byId.get('atlas')?.strategy).toBe('budget');
    expect(byId.get('emerald')?.color).toBe('#8B5A2B');
    expect(byId.get('emerald')?.strategy).toBe('international');
  });

  it('persists visibleCompanies map filter selection in settings across reload', () => {
    storageCleanup = installMemoryLocalStorage().restore;
    const s = loadSettings();
    expect(s.visibleCompanies.player).toBe(true);
    expect(s.visibleCompanies.ironclad).toBe(true);
    expect(s.visibleCompanies.atlas).toBe(true);
    expect(s.visibleCompanies.emerald).toBe(true);

    s.visibleCompanies.player = false;
    s.visibleCompanies.ironclad = false;
    saveSettings(s);

    const reloaded = loadSettings();
    expect(reloaded.visibleCompanies.player).toBe(false);
    expect(reloaded.visibleCompanies.ironclad).toBe(false);
    expect(reloaded.visibleCompanies.atlas).toBe(true);
    expect(reloaded.visibleCompanies.emerald).toBe(true);
  });

  it('enforces real player costs for rivals with no free cash grants and unlocks foreign regions over time', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 2026, difficulty: 'standard', includeRivals: true });
    const startCash: Record<string, number> = {
      ironclad: state.companies.ironclad.cash,
      atlas: state.companies.atlas.cash,
      emerald: state.companies.emerald.cash,
    };

    // Rivals pay exact starting track/train costs (never receive free unrecorded starting bonuses)
    for (const rid of ['ironclad', 'atlas', 'emerald'] as const) {
      const c = state.companies[rid];
      expect(c.cash).toBeLessThanOrEqual(startCash[rid]);
      expect(state.tracks.some((t) => t.companyId === rid)).toBe(true);
      expect(state.trains.some((t) => t.companyId === rid)).toBe(true);
    }

    stepPeriods(engine, state, 28);
    // At least one rival should adjust fares/upgrade/expand dynamically and stay solvent without infinite bankruptcy
    const intlCount = (['ironclad', 'atlas', 'emerald'] as const).reduce(
      (sum, rid) => sum + (state.companies[rid].unlockedRegions?.length ?? 0),
      0
    );
    expect(intlCount).toBeGreaterThanOrEqual(1);
    for (const rid of ['ironclad', 'atlas', 'emerald'] as const) {
      expect(Number.isFinite(state.companies[rid].cash)).toBe(true);
    }
  });
});

describe('TGV Heritage, International HSR Fleet & 580 LGV Record Track', () => {
  it('contains all 11 new trains + distinct Euroduplex/2N2 with no duplicate IDs and strictly ascending prices', () => {
    const ids = GAME_CONFIG.trains.map((t) => t.id);
    expect(new Set(ids).size).toBe(54);

    const mustHave = [
      'amtrak_acela',
      'tgv_001',
      'thalys_pba',
      'thalys_pbka',
      'tgv_pos',
      'tgv_dasye',
      'al_boraq',
      'tgv_euroduplex',
      'tgv_2n2',
      'eurostar_e300',
      'ktx_i',
      'tgv_v150',
    ];
    for (const id of mustHave) {
      const m = getTrainConfig(GAME_CONFIG, id);
      expect(m, `Missing train ${id}`).toBeDefined();
      expect(m!.sourceNote).toMatch(/https?:\/\//);
    }

    const tgv001 = getTrainConfig(GAME_CONFIG, 'tgv_001')!;
    expect(tgv001.powerType).toBe('turbine');
    expect(tgv001.speedKmh).toBe(318);
    expect(tgv001.maxSpeedOnNonElecKmh).toBe(220);

    const euroduplex = getTrainConfig(GAME_CONFIG, 'tgv_euroduplex')!;
    const tgv2n2 = getTrainConfig(GAME_CONFIG, 'tgv_2n2')!;
    expect(euroduplex.capacity).toBe(509);
    expect(tgv2n2.capacity).toBe(556);

    const v150 = getTrainConfig(GAME_CONFIG, 'tgv_v150')!;
    expect(v150.speedKmh).toBe(574);
    expect(v150.requiresLgv580).toBe(true);
    expect(v150.cost).toBe(11_500_000);
    expect(GAME_CONFIG.trains[GAME_CONFIG.trains.length - 1].id).toBe('scmaglev_l0');
  });

  it('allows TGV 001 on non-electrified track up to 220 km/h and up to 318 km/h on LGV 320', () => {
    const runTgv001 = (lineClass: LineClass) => {
      const engine = new RailEmpireEngine(GAME_CONFIG);
      const state = engine.createNewGame({ seed: 3001, mode: 'sandbox', startingEra: 3, includeRivals: false });
      unlockAllTechs(state);
      state.companies.player.cash = 30_000_000;
      state.companies.player.autoBuyShortage = true;

      expect(engine.buildTrack(state, 'player', 'paris', 'lyon', lineClass).ok).toBe(true);
      const rt = engine.createRoute(state, 'player', ['paris', 'lyon'], 'Turbine Test', 1.0);
      expect(rt.ok).toBe(true);
      const buy = engine.buyTrain(state, 'player', 'tgv_001', 'paris');
      expect(buy.ok, buy.reason).toBe(true);
      const assign = engine.assignTrainToRoute(state, 'player', buy.id!, rt.id!);
      expect(assign.ok, assign.reason).toBe(true);

      const tr = state.trains.find((t) => t.id === buy.id)!;
      state.speed = 4;
      let maxSpeed = 0;
      for (let i = 0; i < 200; i++) {
        engine.step(state, 0.25);
        maxSpeed = Math.max(maxSpeed, tr.speedKmh);
      }
      return maxSpeed;
    };

    const maxNonElec = runTgv001('nonelec_120');
    const maxLgv = runTgv001('lgv_320');

    expect(maxNonElec).toBeGreaterThan(175); // Clearly exceeds standard 120 km/h non-elec cap!
    expect(maxNonElec).toBeLessThanOrEqual(220.2);
    expect(maxLgv).toBeGreaterThan(290);
    expect(maxLgv).toBeLessThanOrEqual(318.2);
  });

  it('gates 580 LGV behind 31 kV research, upgrades by exact difference, and restricts >320 km/h solely to TGV V150', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 3002, mode: 'sandbox', startingEra: 3, includeRivals: false });
    state.companies.player.cash = 80_000_000;
    state.companies.player.autoBuyShortage = true;

    // Locked before catenary_31kv_v150 research
    state.companies.player.unlockedTechs = GAME_CONFIG.research
      .filter((n) => n.id !== 'catenary_31kv_v150')
      .map((n) => n.id);
    const blockedPreview = engine.getTrackPreview(state, 'player', 'paris', 'lyon', 'lgv_580');
    expect(blockedPreview?.allowed).toBe(false);
    expect(blockedPreview?.blockReason?.toLowerCase()).toContain('31 kv');

    const b320 = engine.buildTrack(state, 'player', 'paris', 'lyon', 'lgv_320');
    expect(b320.ok).toBe(true);
    const seg = state.tracks[0];
    const blockedUp = engine.upgradeTrackLineClass(state, 'player', seg.id, 'lgv_580');
    expect(blockedUp.ok).toBe(false);

    // Compute baseline direct 580 LGV build cost on a clean state before Paris-Lyon is built
    const refState = engine.createNewGame({ seed: 3002, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(refState);
    refState.companies.player.cash = 80_000_000;
    refState.companies.player.autoBuyShortage = true;
    const direct580 = engine.getTrackPreview(refState, 'player', 'paris', 'lyon', 'lgv_580')!;

    // Unlock 31 kV Catenary research and verify exact-difference upgrade from 320 -> 580
    unlockAllTechs(state);
    const base320Cost = seg.buildCost;
    const upCost = engine.getTrackUpgradeCost(state, 'player', seg.id, 'lgv_580');
    expect(upCost).toBeGreaterThan(0);
    const cashBefore = state.companies.player.cash;
    expect(engine.upgradeTrackLineClass(state, 'player', seg.id, 'lgv_580').ok).toBe(true);
    expect(cashBefore - state.companies.player.cash).toBe(upCost);
    expect(seg.lineClass).toBe('lgv_580');
    expect(seg.speedLimitKmh).toBe(580);
    expect(Math.abs(base320Cost + upCost - direct580.cashCost)).toBeLessThan(direct580.cashCost * 0.02 + 2000);

    // Run TGV V150 vs Velaro e320 vs TGV M vs TGV 001 on the same 580 LGV track
    const rt = engine.createRoute(state, 'player', ['paris', 'lyon'], 'Record Line', 1.0);
    expect(rt.ok).toBe(true);
    const testModels = ['tgv_v150', 'velaro_e320', 'tgv_m', 'tgv_001'] as const;
    const trainIds = new Map<string, string>();
    for (const modelId of testModels) {
      const b = engine.buyTrain(state, 'player', modelId, 'paris');
      expect(b.ok, `${modelId} buy failed: ${b.reason ?? ''}`).toBe(true);
      expect(engine.assignTrainToRoute(state, 'player', b.id!, rt.id!).ok).toBe(true);
      trainIds.set(modelId, b.id!);
    }

    const maxSpeeds = new Map<string, number>();
    state.speed = 4;
    for (let i = 0; i < 220; i++) {
      engine.step(state, 0.25);
      for (const modelId of testModels) {
        const tr = state.trains.find((t) => t.id === trainIds.get(modelId))!;
        maxSpeeds.set(modelId, Math.max(maxSpeeds.get(modelId) ?? 0, tr.speedKmh));
      }
    }

    expect(maxSpeeds.get('tgv_v150')!).toBeGreaterThan(520);
    expect(maxSpeeds.get('tgv_v150')!).toBeLessThanOrEqual(574.2);
    expect(maxSpeeds.get('velaro_e320')!).toBeLessThanOrEqual(320.2);
    expect(maxSpeeds.get('tgv_m')!).toBeLessThanOrEqual(320.2);
    expect(maxSpeeds.get('tgv_001')!).toBeLessThanOrEqual(318.2);
  });

  it('buys and assigns every newly added HSR model onto an electrified line', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 3003, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 100_000_000;
    state.companies.player.autoBuyShortage = true;

    expect(engine.buildTrack(state, 'player', 'paris', 'lyon', 'lgv_320').ok).toBe(true);
    const rt = engine.createRoute(state, 'player', ['paris', 'lyon'], 'Fleet Check', 1.0);
    expect(rt.ok).toBe(true);

    for (const id of [
      'amtrak_acela',
      'tgv_001',
      'thalys_pba',
      'thalys_pbka',
      'tgv_pos',
      'tgv_dasye',
      'al_boraq',
      'tgv_euroduplex',
      'tgv_2n2',
      'eurostar_e300',
      'ktx_i',
    ]) {
      const b = engine.buyTrain(state, 'player', id, 'paris');
      expect(b.ok, `${id} buy failed: ${b.reason ?? ''}`).toBe(true);
      const a = engine.assignTrainToRoute(state, 'player', b.id!, rt.id!);
      expect(a.ok, `${id} assign failed: ${a.reason ?? ''}`).toBe(true);
    }
  });
});

describe('9 New HSR/Maglev Trains, Updated 580 LGV & 620 MGV Maglev Guideway', () => {
  it('loads all 9 new trains with unique IDs, verified sources, ascending prices, and Velaro Novo lower energy use', () => {
    const mustHave = [
      'renfe_101',
      'renfe_100',
      'alstom_agv_575',
      'talgo_350',
      'velaro_e_s103',
      'talgo_avril',
      'velaro_novo',
      'transrapid_shanghai',
      'scmaglev_l0',
    ];
    for (const id of mustHave) {
      const m = getTrainConfig(GAME_CONFIG, id);
      expect(m, `Missing train ${id}`).toBeDefined();
      expect(m!.sourceNote).toMatch(/https?:\/\//);
    }

    const ids = GAME_CONFIG.trains.map((t) => t.id);
    expect(new Set(ids).size).toBe(54);
    for (let i = 1; i < GAME_CONFIG.trains.length; i++) {
      expect(GAME_CONFIG.trains[i].cost).toBeGreaterThanOrEqual(GAME_CONFIG.trains[i - 1].cost);
    }

    const velaroE = getTrainConfig(GAME_CONFIG, 'velaro_e_s103')!;
    const velaroNovo = getTrainConfig(GAME_CONFIG, 'velaro_novo')!;
    expect(velaroE.speedKmh).toBe(350);
    expect(velaroNovo.speedKmh).toBe(360);
    expect(velaroNovo.fuelUse).toBeLessThan(velaroE.fuelUse);

    const smt = getTrainConfig(GAME_CONFIG, 'transrapid_shanghai')!;
    const l0 = getTrainConfig(GAME_CONFIG, 'scmaglev_l0')!;
    expect(smt.powerType).toBe('maglev');
    expect(smt.speedKmh).toBe(431);
    expect(smt.requiresMgv620).toBe(true);
    expect(l0.powerType).toBe('maglev');
    expect(l0.speedKmh).toBe(603);
    expect(l0.requiresMgv620).toBe(true);
  });

  it('lets ANY normal train faster than 320 km/h hit full speed on 580 LGV while capping at 320 on LGV 320', () => {
    const runBatch = (lineClass: LineClass) => {
      const engine = new RailEmpireEngine(GAME_CONFIG);
      const state = engine.createNewGame({ seed: 4001, mode: 'sandbox', startingEra: 3, includeRivals: false });
      unlockAllTechs(state);
      state.companies.player.cash = 120_000_000;
      state.companies.player.autoBuyShortage = true;

      expect(engine.buildTrack(state, 'player', 'paris', 'lyon', lineClass).ok).toBe(true);
      const rt = engine.createRoute(state, 'player', ['paris', 'lyon'], 'HSR Test', 1.0);
      expect(rt.ok).toBe(true);

      const models = ['talgo_350', 'talgo_avril', 'velaro_e_s103', 'velaro_novo', 'tgv_v150'] as const;
      const ids = new Map<string, string>();
      for (const m of models) {
        const b = engine.buyTrain(state, 'player', m, 'paris');
        expect(b.ok, b.reason).toBe(true);
        expect(engine.assignTrainToRoute(state, 'player', b.id!, rt.id!).ok).toBe(true);
        ids.set(m, b.id!);
      }

      const maxSpeeds = new Map<string, number>();
      state.speed = 4;
      for (let i = 0; i < 240; i++) {
        engine.step(state, 0.25);
        for (const m of models) {
          const tr = state.trains.find((t) => t.id === ids.get(m))!;
          maxSpeeds.set(m, Math.max(maxSpeeds.get(m) ?? 0, tr.speedKmh));
        }
      }
      return maxSpeeds;
    };

    const on320 = runBatch('lgv_320');
    const on580 = runBatch('lgv_580');

    for (const m of ['talgo_350', 'talgo_avril', 'velaro_e_s103', 'velaro_novo', 'tgv_v150'] as const) {
      expect(on320.get(m)!, `${m} exceeded 320 on lgv_320`).toBeLessThanOrEqual(320.2);
    }

    expect(on580.get('talgo_350')!).toBeGreaterThan(322);
    expect(on580.get('talgo_350')!).toBeLessThanOrEqual(330.2);
    expect(on580.get('talgo_avril')!).toBeGreaterThan(322);
    expect(on580.get('talgo_avril')!).toBeLessThanOrEqual(330.2);
    expect(on580.get('velaro_e_s103')!).toBeGreaterThan(340);
    expect(on580.get('velaro_e_s103')!).toBeLessThanOrEqual(350.2);
    expect(on580.get('velaro_novo')!).toBeGreaterThan(350);
    expect(on580.get('velaro_novo')!).toBeLessThanOrEqual(360.2);
    expect(on580.get('tgv_v150')!).toBeGreaterThan(520);
    expect(on580.get('tgv_v150')!).toBeLessThanOrEqual(574.2);
  });

  it('enforces 620 MGV maglev exclusivity, blocks mixed routes, and runs maglevs at 431 and 603 km/h', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 4002, mode: 'sandbox', startingEra: 3, includeRivals: false });
    state.companies.player.cash = 150_000_000;
    state.companies.player.autoBuyShortage = true;

    // Locked before maglev_620_guideway research
    state.companies.player.unlockedTechs = GAME_CONFIG.research
      .filter((n) => n.id !== 'maglev_620_guideway')
      .map((n) => n.id);
    const blockedPreview = engine.getTrackPreview(state, 'player', 'paris', 'lyon', 'mgv_620');
    expect(blockedPreview?.allowed).toBe(false);
    expect(blockedPreview?.blockReason?.toLowerCase()).toContain('maglev');

    unlockAllTechs(state);
    expect(engine.buildTrack(state, 'player', 'paris', 'lyon', 'mgv_620').ok).toBe(true);
    expect(engine.buildTrack(state, 'player', 'lyon', 'marseille', 'lgv_580').ok).toBe(true);

    const mgvRoute = engine.createRoute(state, 'player', ['paris', 'lyon'], 'Maglev Line', 1.0);
    const railRoute = engine.createRoute(state, 'player', ['lyon', 'marseille'], 'Rail Line', 1.0);
    const mixedRoute = engine.createRoute(state, 'player', ['paris', 'lyon', 'marseille'], 'Mixed Line', 1.0);
    expect(mgvRoute.ok && railRoute.ok && mixedRoute.ok).toBe(true);

    const smt = engine.buyTrain(state, 'player', 'transrapid_shanghai', 'paris');
    const l0 = engine.buyTrain(state, 'player', 'scmaglev_l0', 'paris');
    const v150 = engine.buyTrain(state, 'player', 'tgv_v150', 'lyon');
    const steam = engine.buyTrain(state, 'player', 'sncf_141r', 'lyon');
    expect(smt.ok && l0.ok && v150.ok && steam.ok).toBe(true);

    // Maglevs MUST be blocked on rail & mixed routes
    expect(engine.assignTrainToRoute(state, 'player', smt.id!, railRoute.id!).ok).toBe(false);
    expect(engine.assignTrainToRoute(state, 'player', l0.id!, railRoute.id!).ok).toBe(false);
    expect(engine.assignTrainToRoute(state, 'player', smt.id!, mixedRoute.id!).ok).toBe(false);

    // Conventional trains (even V150 and steam) MUST be blocked on 620 MGV & mixed routes
    expect(engine.assignTrainToRoute(state, 'player', v150.id!, mgvRoute.id!).ok).toBe(false);
    expect(engine.assignTrainToRoute(state, 'player', steam.id!, mgvRoute.id!).ok).toBe(false);
    expect(engine.assignTrainToRoute(state, 'player', v150.id!, mixedRoute.id!).ok).toBe(false);

    // Maglevs succeed on 620 MGV and hit 431 / 603 km/h!
    expect(engine.assignTrainToRoute(state, 'player', smt.id!, mgvRoute.id!).ok).toBe(true);
    expect(engine.assignTrainToRoute(state, 'player', l0.id!, mgvRoute.id!).ok).toBe(true);

    const smtTr = state.trains.find((t) => t.id === smt.id)!;
    const l0Tr = state.trains.find((t) => t.id === l0.id)!;
    state.speed = 4;
    let maxSmt = 0;
    let maxL0 = 0;
    for (let i = 0; i < 240; i++) {
      engine.step(state, 0.25);
      maxSmt = Math.max(maxSmt, smtTr.speedKmh);
      maxL0 = Math.max(maxL0, l0Tr.speedKmh);
    }
    expect(maxSmt).toBeGreaterThan(400);
    expect(maxSmt).toBeLessThanOrEqual(431.2);
    expect(maxL0).toBeGreaterThan(560);
    expect(maxL0).toBeLessThanOrEqual(603.2);
  });

  it('upgrades existing track to 620 MGV by exact difference, warns on affected routes/trains, and moves displaced trains to storage without deleting them', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const refState = engine.createNewGame({ seed: 4003, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(refState);
    refState.companies.player.cash = 150_000_000;
    refState.companies.player.autoBuyShortage = true;
    const directMgv = engine.getTrackPreview(refState, 'player', 'paris', 'lyon', 'mgv_620')!;

    const state = engine.createNewGame({ seed: 4003, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 150_000_000;
    state.companies.player.autoBuyShortage = true;

    expect(engine.buildTrack(state, 'player', 'paris', 'lyon', 'classic_160').ok).toBe(true);
    const seg = state.tracks[0];
    const baseCost = seg.buildCost;
    const rt = engine.createRoute(state, 'player', ['paris', 'lyon'], 'Paris-Lyon Classic', 1.0);
    expect(rt.ok).toBe(true);
    const starterTrain = state.trains.find((t) => t.companyId === 'player')!;
    const velaro = engine.buyTrain(state, 'player', 'velaro_e_s103', 'paris');
    expect(velaro.ok).toBe(true);
    expect(engine.assignTrainToRoute(state, 'player', starterTrain.id, rt.id!).ok).toBe(true);
    expect(engine.assignTrainToRoute(state, 'player', velaro.id!, rt.id!).ok).toBe(true);

    // Pre-upgrade impact lists exact route and BOTH conventional trains
    const impact = engine.getMgvUpgradeImpact(state, 'player', seg.id);
    expect(impact.routes.length).toBe(1);
    expect(impact.routes[0].name).toBe('Paris-Lyon Classic');
    expect(impact.routes[0].trainCount).toBe(2);
    expect(impact.trains.map((t) => t.id).sort()).toEqual([starterTrain.id, velaro.id!].sort());

    const trainsBeforeCount = state.trains.length;
    const upCost = engine.getTrackUpgradeCost(state, 'player', seg.id, 'mgv_620');
    expect(Math.abs(baseCost + upCost - directMgv.cashCost)).toBeLessThan(directMgv.cashCost * 0.02 + 2000);

    const cashBefore = state.companies.player.cash;
    const upRes = engine.upgradeTrackLineClass(state, 'player', seg.id, 'mgv_620');
    expect(upRes.ok, upRes.reason).toBe(true);
    expect(cashBefore - state.companies.player.cash).toBe(upCost);
    expect(seg.lineClass).toBe('mgv_620');
    expect(seg.speedLimitKmh).toBe(620);

    // Displaced trains are NOT deleted — safely moved to depot storage!
    expect(state.trains.length).toBe(trainsBeforeCount);
    for (const id of [starterTrain.id, velaro.id!]) {
      const tr = state.trains.find((t) => t.id === id)!;
      expect(tr.routeId).toBeNull();
      expect(tr.motionPhase).toBe('depot');
      expect(tr.passengerCount).toBe(0);
    }
  });

  it('keeps rival AI maglev assignments strictly compliant with 620 MGV rules', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 4004, difficulty: 'tycoon', includeRivals: true });
    for (const rid of ['ironclad', 'atlas', 'emerald'] as const) {
      const c = state.companies[rid];
      c.unlockedTechs = GAME_CONFIG.research.map((n) => n.id);
      c.eraReached = 3;
      c.cash = 60_000_000;
    }

    stepPeriods(engine, state, 12);

    for (const tr of state.trains) {
      if (tr.companyId === 'player' || !tr.routeId) continue;
      const rt = state.routes.find((r) => r.id === tr.routeId);
      if (!rt) continue;
      const compat = engine.checkTrainRouteCompatibility(state, tr.companyId, tr.modelId, rt.cityIds, rt.loop);
      expect(compat.ok, `Rival ${tr.companyId} violated compat on ${tr.modelId}: ${compat.reason ?? ''}`).toBe(true);
    }
  });
});

describe('Europe Expansion (CH/LI, W. Austria, Germany, Italy to Naples/Bari, N. Spain, UK Midlands/North) & ICE / Swiss Fleet', () => {
  it('adds all 5 requested real-world trains (ETR 610, Giruno, ICE 1, ICE 4, ICE 3) with verified specs and ascending prices', () => {
    const expected = [
      { id: 'etr_610', speed: 250, cap: 430, cars: 7 },
      { id: 'sbb_giruno', speed: 250, cap: 405, cars: 11 },
      { id: 'ice_1', speed: 280, cap: 703, cars: 14 },
      { id: 'ice_4', speed: 265, cap: 918, cars: 13 },
      { id: 'ice_3', speed: 330, cap: 441, cars: 8 },
    ];
    for (const spec of expected) {
      const m = getTrainConfig(GAME_CONFIG, spec.id);
      expect(m, `Missing ${spec.id}`).toBeDefined();
      expect(m!.speedKmh).toBe(spec.speed);
      expect(m!.capacity).toBe(spec.cap);
      expect(m!.cars).toBe(spec.cars);
      expect(m!.sourceNote).toMatch(/https?:\/\//);
    }
    for (let i = 1; i < GAME_CONFIG.trains.length; i++) {
      expect(GAME_CONFIG.trains[i].cost).toBeGreaterThan(GAME_CONFIG.trains[i - 1].cost);
    }
  });

  it('lets ICE 3 hit 330 km/h on 580 LGV while capping at 320 km/h on LGV 320', () => {
    const maxSpeedOn = (lineClass: LineClass) => {
      const engine = new RailEmpireEngine(GAME_CONFIG);
      const state = engine.createNewGame({ seed: 5101, mode: 'sandbox', startingEra: 3, includeRivals: false });
      unlockAllTechs(state);
      state.companies.player.cash = 80_000_000;
      state.companies.player.autoBuyShortage = true;
      expect(engine.buildTrack(state, 'player', 'frankfurt', 'munich', lineClass).ok).toBe(true);
      const rt = engine.createRoute(state, 'player', ['frankfurt', 'munich'], 'ICE 3 Test', 1.0);
      expect(rt.ok).toBe(true);
      const buy = engine.buyTrain(state, 'player', 'ice_3', 'frankfurt');
      expect(buy.ok, buy.reason).toBe(true);
      expect(engine.assignTrainToRoute(state, 'player', buy.id!, rt.id!).ok).toBe(true);
      let peak = 0;
      for (let i = 0; i < 600; i++) {
        engine.step(state, 1);
        const tr = state.trains.find((t) => t.id === buy.id!)!;
        peak = Math.max(peak, tr.speedKmh);
      }
      return peak;
    };
    expect(maxSpeedOn('lgv_320')).toBeLessThanOrEqual(320.1);
    expect(maxSpeedOn('lgv_320')).toBeGreaterThan(315);
    expect(maxSpeedOn('lgv_580')).toBeGreaterThan(328);
    expect(maxSpeedOn('lgv_580')).toBeLessThanOrEqual(330.1);
  });

  it('routes UK Midlands & North cross-Channel corridors through Coquelles–Folkestone Channel Tunnel', () => {
    const paris = getCityById(GAME_CONFIG, 'paris')!;
    const manchester = getCityById(GAME_CONFIG, 'manchester')!;
    const birmingham = getCityById(GAME_CONFIG, 'birmingham')!;
    expect(isChannelTunnelPair(paris, manchester)).toBe(true);
    expect(isChannelTunnelPair(paris, birmingham)).toBe(true);
    expect(isChannelTunnelPair(birmingham, manchester)).toBe(false);

    const wps = buildSegmentWaypoints(paris, manchester, 0, GAME_CONFIG.world);
    const proj = GAME_CONFIG.world.projection;
    const chunnelX =
      proj.padX + ((1.5 - proj.lonMin) / (proj.lonMax - proj.lonMin)) * (GAME_CONFIG.world.width - 2 * proj.padX);
    const chunnelY =
      proj.padY + ((proj.latMax - 51.01) / (proj.latMax - proj.latMin)) * (GAME_CONFIG.world.height - 2 * proj.padY);
    const minDistToPortal = Math.min(...wps.map((p) => Math.hypot(p.x - chunnelX, p.y - chunnelY)));
    expect(minDistToPortal).toBeLessThan(35);

    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 5102, mode: 'campaign', startingEra: 3, includeRivals: false });
    state.companies.player.unlockedRegions = ['south_england', 'uk_midlands_north'];
    const blocked = engine.getTrackPreview(state, 'player', 'calais', 'birmingham', 'classic_160');
    expect(blocked?.allowed).toBe(false);
    expect(blocked?.blockReason).toMatch(/Channel Tunnel/i);
  });

  it('runs all 5 new trains smoothly across the newly added European international corridors', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 5103, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 150_000_000;
    state.companies.player.autoBuyShortage = true;

    const specs: Array<[string, string, LineClass, string]> = [
      ['paris', 'zurich', 'lgv_320', 'sbb_giruno'],
      ['zurich', 'milan', 'intercity_200', 'etr_610'],
      ['munich', 'innsbruck', 'intercity_200', 'sbb_giruno'],
      ['milan', 'rome', 'lgv_320', 'ice_3'],
      ['rome', 'naples', 'lgv_320', 'etr_610'],
      ['naples', 'bari', 'intercity_200', 'ice_1'],
      ['madrid', 'barcelona', 'lgv_320', 'ice_3'],
      ['frankfurt', 'berlin', 'lgv_320', 'ice_4'],
      ['frankfurt', 'hamburg', 'lgv_320', 'ice_1'],
      ['london', 'birmingham', 'lgv_320', 'ice_4'],
      ['birmingham', 'manchester', 'intercity_200', 'etr_610'],
      ['manchester', 'leeds', 'classic_160', 'sbb_giruno'],
    ];

    const ids: string[] = [];
    for (const [a, b, cls, modelId] of specs) {
      expect(engine.buildTrack(state, 'player', a, b, cls).ok, `${a}-${b} build`).toBe(true);
      const rt = engine.createRoute(state, 'player', [a, b], `${a}-${b}`, 1.0);
      expect(rt.ok, `${a}-${b} route`).toBe(true);
      const buy = engine.buyTrain(state, 'player', modelId, a);
      expect(buy.ok, `${modelId} buy: ${buy.reason ?? ''}`).toBe(true);
      expect(engine.assignTrainToRoute(state, 'player', buy.id!, rt.id!).ok).toBe(true);
      ids.push(buy.id!);
    }

    stepSeconds(engine, state, 240, 1);
    for (const id of ids) {
      const tr = state.trains.find((t) => t.id === id)!;
      expect(tr.distanceTraveledKm, `${tr.modelId} should move`).toBeGreaterThan(2);
    }
  });

  it('hydrates legacy pre-EU-expansion v2 saves cleanly onto the 2800×2160 projection without losing assets or Sète', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 5104, mode: 'campaign', startingEra: 1, includeRivals: true });
    state.companies.player.cash = 420_000;
    state.companies.player.rp = 80;
    expect(engine.buildTrack(state, 'player', 'montpellier', 'sete', 'classic_160').ok).toBe(true);
    const expectedCash = state.companies.player.cash;
    // Simulate stale 2400×2060 coordinates inside a saved v2 file
    const seg = state.tracks.find((t) => t.cityA === 'montpellier' || t.cityB === 'sete')!;
    seg.waypoints = [{ x: 100, y: 100 }, { x: 120, y: 120 }];
    state.trains[0].x = 50;
    state.trains[0].y = 50;
    state.companies.player.unlockedRegions = [];

    const json = exportSaveToJson(state);
    const parsed = JSON.parse(json);
    const loadedState = parsed.state as GameState;
    engine.hydrateLoadedState(loadedState);

    const sete = getCityById(GAME_CONFIG, 'sete')!;
    const endDist = Math.min(
      Math.hypot(seg.waypoints[0].x - sete.x, seg.waypoints[0].y - sete.y),
      Math.hypot(seg.waypoints[seg.waypoints.length - 1].x - sete.x, seg.waypoints[seg.waypoints.length - 1].y - sete.y)
    );
    const hydratedSeg = loadedState.tracks.find((t) => t.id === seg.id)!;
    const hEndDist = Math.min(
      Math.hypot(hydratedSeg.waypoints[0].x - sete.x, hydratedSeg.waypoints[0].y - sete.y),
      Math.hypot(
        hydratedSeg.waypoints[hydratedSeg.waypoints.length - 1].x - sete.x,
        hydratedSeg.waypoints[hydratedSeg.waypoints.length - 1].y - sete.y
      )
    );
    const seteSt = engine.getPrimaryStationInCity(loadedState, 'player', 'sete')!;
    const setePos = getStationWorldPos(GAME_CONFIG, seteSt);
    const hydratedEndStDist = Math.min(
      Math.hypot(hydratedSeg.waypoints[0].x - setePos.x, hydratedSeg.waypoints[0].y - setePos.y),
      Math.hypot(
        hydratedSeg.waypoints[hydratedSeg.waypoints.length - 1].x - setePos.x,
        hydratedSeg.waypoints[hydratedSeg.waypoints.length - 1].y - setePos.y
      )
    );
    expect(endDist).toBeGreaterThan(200); // stale coords really were off
    expect(hydratedEndStDist).toBeLessThan(1.0); // anchored strictly onto Sète's station!
    expect(hEndDist).toBeLessThan(6.0); // nudged slightly inland onto dry land
    expect(engine.terrainMap.isLand(setePos.x, setePos.y)).toBe(true);
    expect(loadedState.companies.player.cash).toBe(expectedCash);
    expect(loadedState.companies.player.rp).toBe(80);
    expect(loadedState.trains.length).toBeGreaterThanOrEqual(1);
    expect(loadedState.trains[0].x).not.toBe(50);
  });
});

describe('Italian Le Frecce Trio (ETR 500, ETR 485, ETR 600 374 km/h)', () => {
  it('adds ETR 485, ETR 500, and ETR 600 without duplicating Frecciarossa 1000 or ETR 610, priced along the curve', () => {
    const ids = GAME_CONFIG.trains.map((t) => t.id);
    expect(new Set(ids).size).toBe(54);

    const etr485 = getTrainConfig(GAME_CONFIG, 'etr_485')!;
    const etr500 = getTrainConfig(GAME_CONFIG, 'etr_500')!;
    const etr600 = getTrainConfig(GAME_CONFIG, 'etr_600')!;
    expect(etr485).toBeDefined();
    expect(etr500).toBeDefined();
    expect(etr600).toBeDefined();

    expect(etr485.speedKmh).toBe(250);
    expect(etr485.capacity).toBe(489);
    expect(etr485.cars).toBe(9);
    expect(etr500.speedKmh).toBe(300);
    expect(etr500.capacity).toBe(574);
    expect(etr500.cars).toBe(13);
    expect(etr600.speedKmh).toBe(374);
    expect(etr600.capacity).toBe(432);
    expect(etr600.cars).toBe(7);

    // Distinct from existing ETR 1000 and ETR 610
    expect(getTrainConfig(GAME_CONFIG, 'frecciarossa_1000')).toBeDefined();
    expect(getTrainConfig(GAME_CONFIG, 'etr_610')).toBeDefined();

    // ETR 600 priced above Velaro Novo (360 km/h) and below V150 (574 km/h)
    const novo = getTrainConfig(GAME_CONFIG, 'velaro_novo')!;
    const v150 = getTrainConfig(GAME_CONFIG, 'tgv_v150')!;
    expect(etr600.cost).toBeGreaterThan(novo.cost);
    expect(etr600.cost).toBeLessThan(v150.cost);
    for (const m of [etr485, etr500, etr600]) {
      expect(m.sourceNote).toMatch(/https?:\/\//);
    }
  });

  it('lets ETR 600 reach 374 km/h ONLY on 580 LGV while obeying track limits on classic_160, intercity_200, and lgv_320', () => {
    const peakOn = (lineClass: LineClass) => {
      const engine = new RailEmpireEngine(GAME_CONFIG);
      const state = engine.createNewGame({ seed: 6201, mode: 'sandbox', startingEra: 3, includeRivals: false });
      unlockAllTechs(state);
      state.companies.player.cash = 100_000_000;
      state.companies.player.autoBuyShortage = true;

      expect(engine.buildTrack(state, 'player', 'milan', 'rome', lineClass).ok).toBe(true);
      const rt = engine.createRoute(state, 'player', ['milan', 'rome'], 'ETR 600 Test', 1.0);
      expect(rt.ok).toBe(true);
      const buy = engine.buyTrain(state, 'player', 'etr_600', 'milan');
      expect(buy.ok, buy.reason).toBe(true);
      expect(engine.assignTrainToRoute(state, 'player', buy.id!, rt.id!).ok).toBe(true);

      let peak = 0;
      for (let i = 0; i < 650; i++) {
        engine.step(state, 1);
        const tr = state.trains.find((t) => t.id === buy.id!)!;
        peak = Math.max(peak, tr.speedKmh);
      }
      return peak;
    };

    expect(peakOn('classic_160')).toBeLessThanOrEqual(160.1);
    expect(peakOn('intercity_200')).toBeLessThanOrEqual(200.1);
    expect(peakOn('lgv_320')).toBeLessThanOrEqual(320.1);
    expect(peakOn('lgv_320')).toBeGreaterThan(315);
    expect(peakOn('lgv_580')).toBeGreaterThan(370);
    expect(peakOn('lgv_580')).toBeLessThanOrEqual(374.1);
  });

  it('buys and runs ETR 500, ETR 485, and ETR 600 cleanly on Italian routes', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 6202, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 120_000_000;
    state.companies.player.autoBuyShortage = true;

    const pairs: Array<[string, string, LineClass, string]> = [
      ['milan', 'rome', 'lgv_580', 'etr_600'],
      ['rome', 'naples', 'lgv_320', 'etr_500'],
      ['rome', 'bari', 'intercity_200', 'etr_485'],
    ];
    const boughtIds: string[] = [];
    for (const [a, b, cls, modelId] of pairs) {
      expect(engine.buildTrack(state, 'player', a, b, cls).ok, `${a}-${b} build`).toBe(true);
      const rt = engine.createRoute(state, 'player', [a, b], `${modelId} Line`, 1.0);
      expect(rt.ok, `${modelId} route`).toBe(true);
      const buy = engine.buyTrain(state, 'player', modelId, a);
      expect(buy.ok, `${modelId} buy: ${buy.reason ?? ''}`).toBe(true);
      expect(engine.assignTrainToRoute(state, 'player', buy.id!, rt.id!).ok).toBe(true);
      boughtIds.push(buy.id!);
    }
    stepSeconds(engine, state, 240, 1);
    for (const id of boughtIds) {
      const tr = state.trains.find((t) => t.id === id)!;
      expect(tr.distanceTraveledKm, `${tr.modelId} should move`).toBeGreaterThan(2);
    }
  });
});

describe('TGV M+ (390 km/h) & Updated .italo AGV 575 Icon', () => {
  it('keeps TGV M separate, adds TGV M+ priced along the curve, and keeps AGV 575 at 300 km/h with dark red/gold colors', () => {
    const ids = GAME_CONFIG.trains.map((t) => t.id);
    expect(new Set(ids).size).toBe(54);
    for (let i = 1; i < GAME_CONFIG.trains.length; i++) {
      expect(GAME_CONFIG.trains[i].cost).toBeGreaterThanOrEqual(GAME_CONFIG.trains[i - 1].cost);
    }

    const tgvM = getTrainConfig(GAME_CONFIG, 'tgv_m')!;
    const tgvMPlus = getTrainConfig(GAME_CONFIG, 'tgv_m_plus')!;
    const agv = getTrainConfig(GAME_CONFIG, 'alstom_agv_575')!;
    const etr600 = getTrainConfig(GAME_CONFIG, 'etr_600')!;
    const v150 = getTrainConfig(GAME_CONFIG, 'tgv_v150')!;

    expect(tgvM.speedKmh).toBe(320);
    expect(tgvM.cost).toBe(4_100_000);
    expect(tgvM.silhouette).toBe('tgv_m');

    expect(tgvMPlus.speedKmh).toBe(390);
    expect(tgvMPlus.capacity).toBe(740);
    expect(tgvMPlus.cars).toBe(11);
    expect(tgvMPlus.cost).toBe(8_200_000);
    expect(tgvMPlus.cost).toBeGreaterThan(etr600.cost);
    expect(tgvMPlus.cost).toBeLessThan(v150.cost);
    expect(tgvMPlus.silhouette).toBe('tgv_m_plus');
    expect(tgvMPlus.colorAccent).toBe('#111827');
    expect(tgvMPlus.liverySecondary).toBe('#F8FAFC');
    expect(tgvMPlus.liveryStripe).toBe('#D4AF37');

    expect(agv.speedKmh).toBe(300);
    expect(agv.capacity).toBe(460);
    expect(agv.cost).toBe(2_450_000);
    expect(agv.silhouette).toBe('agv_575');
    expect(agv.colorAccent).toBe('#7A0E1B');
    expect(agv.liverySecondary).toBe('#520812');
    expect(agv.liveryStripe).toBe('#F5C542');
  });

  it('lets TGV M+ reach 390 km/h ONLY on 580 LGV while obeying track limits on classic_160, intercity_200, and lgv_320', () => {
    const peakOn = (lineClass: LineClass) => {
      const engine = new RailEmpireEngine(GAME_CONFIG);
      const state = engine.createNewGame({ seed: 6301, mode: 'sandbox', startingEra: 3, includeRivals: false });
      unlockAllTechs(state);
      state.companies.player.cash = 100_000_000;
      state.companies.player.autoBuyShortage = true;

      expect(engine.buildTrack(state, 'player', 'paris', 'lyon', lineClass).ok).toBe(true);
      const rt = engine.createRoute(state, 'player', ['paris', 'lyon'], 'TGV M+ Test', 1.0);
      expect(rt.ok).toBe(true);
      const buy = engine.buyTrain(state, 'player', 'tgv_m_plus', 'paris');
      expect(buy.ok, buy.reason).toBe(true);
      expect(engine.assignTrainToRoute(state, 'player', buy.id!, rt.id!).ok).toBe(true);

      let peak = 0;
      for (let i = 0; i < 650; i++) {
        engine.step(state, 1);
        const tr = state.trains.find((t) => t.id === buy.id!)!;
        peak = Math.max(peak, tr.speedKmh);
      }
      return peak;
    };

    expect(peakOn('classic_160')).toBeLessThanOrEqual(160.1);
    expect(peakOn('intercity_200')).toBeLessThanOrEqual(200.1);
    expect(peakOn('lgv_320')).toBeGreaterThan(315);
    expect(peakOn('lgv_320')).toBeLessThanOrEqual(320.1);
    expect(peakOn('lgv_580')).toBeGreaterThan(385);
    expect(peakOn('lgv_580')).toBeLessThanOrEqual(390.1);
  });

  it('buys and runs both TGV M+ and Italo AGV 575 cleanly', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 6302, mode: 'sandbox', startingEra: 3, includeRivals: false });
    unlockAllTechs(state);
    state.companies.player.cash = 120_000_000;
    state.companies.player.autoBuyShortage = true;

    const pairs: Array<[string, string, LineClass, string]> = [
      ['paris', 'lyon', 'lgv_580', 'tgv_m_plus'],
      ['milan', 'rome', 'lgv_320', 'alstom_agv_575'],
    ];
    const boughtIds: string[] = [];
    for (const [a, b, cls, modelId] of pairs) {
      expect(engine.buildTrack(state, 'player', a, b, cls).ok, `${a}-${b} build`).toBe(true);
      const rt = engine.createRoute(state, 'player', [a, b], `${modelId} Line`, 1.0);
      expect(rt.ok, `${modelId} route`).toBe(true);
      const buy = engine.buyTrain(state, 'player', modelId, a);
      expect(buy.ok, `${modelId} buy: ${buy.reason ?? ''}`).toBe(true);
      expect(engine.assignTrainToRoute(state, 'player', buy.id!, rt.id!).ok).toBe(true);
      boughtIds.push(buy.id!);
    }
    stepSeconds(engine, state, 240, 1);
    for (const id of boughtIds) {
      const tr = state.trains.find((t) => t.id === id)!;
      expect(tr.distanceTraveledKm, `${tr.modelId} should move`).toBeGreaterThan(2);
    }
  });
});

describe('Detailed Stations (multi-station, through/terminus, levels, relocate, route transfer, migration)', () => {
  it('initializes one DetailedStation per company per served city and maps rival routes cleanly', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7101, mode: 'sandbox', startingEra: 1, includeRivals: true });

    expect(Array.isArray(state.stationNodes)).toBe(true);
    for (const cid of ['player', 'ironclad', 'atlas', 'emerald'] as const) {
      const served = Object.keys(state.companies[cid].stations);
      expect(served.length).toBeGreaterThanOrEqual(cid === 'player' ? 1 : 2);
      for (const cityId of served) {
        const list = engine.getStationsInCity(state, cityId, cid);
        expect(list.length, `${cid} station in ${cityId}`).toBeGreaterThanOrEqual(1);
        expect(list[0].platforms).toBeGreaterThanOrEqual(2);
        expect(list[0].stationType).toBe('through');
      }
    }

    for (const rt of state.routes) {
      expect(rt.stationIds?.length).toBe(rt.cityIds.length);
      for (let i = 0; i < rt.cityIds.length; i++) {
        const st = engine.getStationById(state, rt.stationIds![i]);
        expect(st).toBeDefined();
        expect(st!.companyId).toBe(rt.companyId);
        expect(st!.cityId).toBe(rt.cityIds[i]);
      }
    }
  });

  it('migrates an old v2 save without stationNodes or route.stationIds without losing levels, routes, or trains', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7102, mode: 'sandbox', startingEra: 2, includeRivals: true });
    state.companies.player.cash = 50_000_000;
    state.companies.player.autoBuyShortage = true;

    expect(engine.buildTrack(state, 'player', 'paris', 'orleans', 'classic_160').ok).toBe(true);
    expect(engine.upgradeStation(state, 'player', 'paris').ok).toBe(true); // Lv.2 -> Lv.3
    const rt = engine.createRoute(state, 'player', ['paris', 'orleans'], 'Legacy Express', 1.0);
    expect(rt.ok).toBe(true);
    const tr = state.trains.find((t) => t.companyId === 'player')!;
    expect(engine.assignTrainToRoute(state, 'player', tr.id, rt.id!).ok).toBe(true);

    const savedTracks = state.tracks.length;
    const savedTrains = state.trains.length;
    const savedCash = state.companies.player.cash;

    // Strip new fields to simulate pre-station legacy save JSON!
    const legacySave = JSON.parse(JSON.stringify(state)) as typeof state;
    delete legacySave.stationNodes;
    for (const r of legacySave.routes) delete r.stationIds;

    engine.hydrateLoadedState(legacySave);

    expect(legacySave.tracks.length).toBe(savedTracks);
    expect(legacySave.trains.length).toBe(savedTrains);
    expect(legacySave.companies.player.cash).toBe(savedCash);
    const parisStations = engine.getStationsInCity(legacySave, 'paris', 'player');
    expect(parisStations.length).toBe(1);
    expect(parisStations[0].level).toBe(3);
    expect(parisStations[0].platforms).toBe(6);
    const migratedRoute = legacySave.routes.find((r) => r.id === rt.id!)!;
    expect(migratedRoute.stationIds).toEqual([
      parisStations[0].id,
      engine.getStationsInCity(legacySave, 'orleans', 'player')[0].id,
    ]);
  });

  it('builds multiple stations in one city, upgrades size/platforms/running costs, and enforces max limit', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7103, mode: 'sandbox', startingEra: 2, includeRivals: false });
    state.companies.player.cash = 10_000_000;

    const throughCost = engine.getNewStationCost(state, 'player', 'paris', 'through');
    const termCost = engine.getNewStationCost(state, 'player', 'paris', 'terminus');
    expect(termCost).toBeLessThan(throughCost);

    const b1 = engine.buildStation(state, 'player', 'paris', { name: 'Paris-Nord', stationType: 'terminus' });
    expect(b1.ok, b1.reason).toBe(true);
    const cashAfterB1 = state.companies.player.cash;
    expect(cashAfterB1).toBe(10_000_000 - termCost);

    const nord = engine.getStationById(state, b1.id!)!;
    expect(nord.name).toBe('Paris-Nord');
    expect(nord.stationType).toBe('terminus');
    expect(nord.level).toBe(1);
    expect(nord.platforms).toBe(2);

    const lv1Upkeep = GAME_CONFIG.balance.stationLevels[0].monthlyUpkeep;
    const lv2Upkeep = GAME_CONFIG.balance.stationLevels[1].monthlyUpkeep;
    const lv3Upkeep = GAME_CONFIG.balance.stationLevels[2].monthlyUpkeep;
    expect(lv2Upkeep).toBeGreaterThan(lv1Upkeep);
    expect(lv3Upkeep).toBeGreaterThan(lv2Upkeep);

    expect(engine.upgradeDetailedStation(state, 'player', nord.id).ok).toBe(true);
    expect(nord.level).toBe(2);
    expect(nord.platforms).toBe(4);
    expect(engine.upgradeDetailedStation(state, 'player', nord.id).ok).toBe(true);
    expect(nord.level).toBe(3);
    expect(nord.platforms).toBe(6);
    expect(state.companies.player.stations.paris.level).toBe(3);

    // Fill up to max 4 stations, then confirm 5th is blocked
    expect(engine.buildStation(state, 'player', 'paris', { stationType: 'through' }).ok).toBe(true);
    expect(engine.buildStation(state, 'player', 'paris', { stationType: 'through' }).ok).toBe(true);
    expect(engine.getStationsInCity(state, 'paris', 'player').length).toBe(4);
    expect(engine.buildStation(state, 'player', 'paris', { stationType: 'through' }).ok).toBe(false);
  });

  it('converts between through and terminus for a cost and adds reversal dwell time at terminus', () => {
    const runAndMeasureDwell = (targetType: 'through' | 'terminus') => {
      const engine = new RailEmpireEngine(GAME_CONFIG);
      const state = engine.createNewGame({ seed: 7104, mode: 'sandbox', startingEra: 2, includeRivals: false });
      state.companies.player.cash = 10_000_000;
      state.companies.player.autoBuyShortage = true;

      expect(engine.buildTrack(state, 'player', 'paris', 'orleans', 'classic_160').ok).toBe(true);
      const orlSt = engine.getPrimaryStationInCity(state, 'player', 'orleans')!;
      if (targetType === 'terminus') {
        const cost = engine.getStationTypeChangeCost(state, 'player', orlSt.id, 'terminus');
        const before = state.companies.player.cash;
        expect(engine.changeStationType(state, 'player', orlSt.id, 'terminus').ok).toBe(true);
        expect(state.companies.player.cash).toBe(before - cost);
        expect(orlSt.stationType).toBe('terminus');
      }
      const rt = engine.createRoute(state, 'player', ['paris', 'orleans'], 'Dwell Check', 1.0);
      const tr = state.trains.find((t) => t.companyId === 'player')!;
      expect(engine.assignTrainToRoute(state, 'player', tr.id, rt.id!).ok).toBe(true);

      let arrivalDwell = 0;
      let sawReversing = false;
      for (let i = 0; i < 400; i++) {
        engine.step(state, 1);
        if (tr.currentCityId === 'orleans' && tr.dwellTimer > arrivalDwell) {
          arrivalDwell = tr.dwellTimer;
          if (tr.reversingAtStationId === orlSt.id) sawReversing = true;
        }
        if (arrivalDwell > 0 && tr.currentCityId === 'orleans' && tr.dwellTimer === 0) break;
      }
      return { arrivalDwell, sawReversing, cleared: tr.reversingAtStationId === null };
    };

    const throughRes = runAndMeasureDwell('through');
    const termRes = runAndMeasureDwell('terminus');
    expect(throughRes.arrivalDwell).toBeGreaterThan(0);
    expect(throughRes.sawReversing).toBe(false);
    expect(termRes.sawReversing).toBe(true);
    expect(termRes.cleared).toBe(true);
    expect(termRes.arrivalDwell).toBeGreaterThan(throughRes.arrivalDwell + 2.5);
  });

  it('relocates a station with exact itemized quote, preserves level/routes, reconnects tracks, and persists after reload', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7105, mode: 'sandbox', startingEra: 2, includeRivals: false });
    state.companies.player.cash = 10_000_000;
    state.companies.player.autoBuyShortage = true;

    expect(engine.buildTrack(state, 'player', 'paris', 'orleans', 'classic_160').ok).toBe(true);
    expect(engine.buildTrack(state, 'player', 'paris', 'chartres', 'classic_160').ok).toBe(true);
    const parisSt = engine.getPrimaryStationInCity(state, 'player', 'paris')!;
    const rt = engine.createRoute(state, 'player', ['paris', 'orleans'], 'Reloc Route', 1.0);
    const tr = state.trains.find((t) => t.companyId === 'player')!;
    expect(engine.assignTrainToRoute(state, 'player', tr.id, rt.id!).ok).toBe(true);

    const quote = engine.getStationRelocateQuote(state, 'player', parisSt.id, 18, -12);
    expect(quote.ok).toBe(true);
    expect(quote.trackCount).toBe(2);
    expect(quote.totalCost).toBe(quote.baseCost + quote.levelCost + quote.distanceCost + quote.reconnectCost);

    // An unserved 2nd station in the same city charges $0 track reconnection fee!
    const extraRes = engine.buildStation(state, 'player', 'paris', { name: 'Paris-Est', stationType: 'terminus' });
    expect(extraRes.ok).toBe(true);
    const extraQuote = engine.getStationRelocateQuote(state, 'player', extraRes.id!, -15, -14);
    expect(extraQuote.ok).toBe(true);
    expect(extraQuote.trackCount).toBe(0);
    expect(extraQuote.reconnectCost).toBe(0);

    const beforeCash = state.companies.player.cash;
    const prevLevel = parisSt.level;
    const prevPlatforms = parisSt.platforms;
    expect(engine.relocateStation(state, 'player', parisSt.id, 18, -12).ok).toBe(true);
    expect(state.companies.player.cash).toBe(beforeCash - quote.totalCost);
    expect(parisSt.level).toBe(prevLevel);
    expect(parisSt.platforms).toBe(prevPlatforms);
    expect(parisSt.offsetX).toBe(quote.clampedOffsetX);
    expect(parisSt.offsetY).toBe(quote.clampedOffsetY);
    expect(state.routes.find((r) => r.id === rt.id!)!.stationIds![0]).toBe(parisSt.id);

    const parisCity = GAME_CONFIG.world.cities.find((c) => c.id === 'paris')!;
    for (const seg of state.tracks.filter((t) => t.companyId === 'player' && (t.cityA === 'paris' || t.cityB === 'paris'))) {
      const end = seg.cityA === 'paris' ? seg.waypoints[0] : seg.waypoints[seg.waypoints.length - 1];
      expect(Math.hypot(end.x - (parisCity.x + parisSt.offsetX), end.y - (parisCity.y + parisSt.offsetY))).toBeLessThan(1.5);
    }

    // Confirm reload preserves relocated station and connected track endpoints
    const cloned = JSON.parse(JSON.stringify(state)) as typeof state;
    engine.hydrateLoadedState(cloned);
    const reParis = engine.getStationById(cloned, parisSt.id)!;
    expect(reParis.offsetX).toBe(quote.clampedOffsetX);
    expect(reParis.offsetY).toBe(quote.clampedOffsetY);
    for (const seg of cloned.tracks.filter((t) => t.companyId === 'player' && (t.cityA === 'paris' || t.cityB === 'paris'))) {
      const end = seg.cityA === 'paris' ? seg.waypoints[0] : seg.waypoints[seg.waypoints.length - 1];
      expect(Math.hypot(end.x - (parisCity.x + reParis.offsetX), end.y - (parisCity.y + reParis.offsetY))).toBeLessThan(1.5);
    }
  });

  it('adds, moves, and removes routes safely without ever deleting or stranding trains', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7106, mode: 'sandbox', startingEra: 2, includeRivals: false });
    state.companies.player.cash = 10_000_000;
    state.companies.player.autoBuyShortage = true;

    expect(engine.buildTrack(state, 'player', 'paris', 'orleans', 'classic_160').ok).toBe(true);
    expect(engine.buildTrack(state, 'player', 'orleans', 'tours', 'classic_160').ok).toBe(true);

    const paris1 = engine.getPrimaryStationInCity(state, 'player', 'paris')!;
    const paris2Res = engine.buildStation(state, 'player', 'paris', { name: 'Paris-Austerlitz', stationType: 'terminus' });
    expect(paris2Res.ok).toBe(true);
    const paris2 = engine.getStationById(state, paris2Res.id!)!;
    const toursSt = engine.getPrimaryStationInCity(state, 'player', 'tours')!;

    // Create route Orleans <-> Tours, then extend it to Paris-Austerlitz via addRouteToStation!
    const rt = engine.createRoute(state, 'player', ['orleans', 'tours'], 'Loire Express', 1.0);
    const tr = state.trains.find((t) => t.companyId === 'player')!;
    const totalTrainsBefore = state.trains.length;
    expect(engine.assignTrainToRoute(state, 'player', tr.id, rt.id!).ok).toBe(true);
    expect(engine.addRouteToStation(state, 'player', paris2.id, rt.id!, 'prepend').ok).toBe(true);
    const routeObj = state.routes.find((r) => r.id === rt.id!)!;
    expect(routeObj.cityIds).toEqual(['paris', 'orleans', 'tours']);
    expect(routeObj.stationIds![0]).toBe(paris2.id);

    // Move Paris stop from Paris-Austerlitz to Paris-Lyon
    expect(engine.moveRouteToStation(state, 'player', routeObj.id, 0, paris1.id).ok).toBe(true);
    expect(routeObj.stationIds![0]).toBe(paris1.id);
    expect(tr.routeId).toBe(routeObj.id);

    // Remove end stop Tours (3 -> 2 stops) — train keeps running!
    expect(engine.removeRouteFromStation(state, 'player', toursSt.id, routeObj.id).ok).toBe(true);
    expect(routeObj.cityIds).toEqual(['paris', 'orleans']);
    expect(tr.routeId).toBe(routeObj.id);
    expect(state.trains.length).toBe(totalTrainsBefore);

    // Remove 2-stop route from Paris-Lyon when Paris-Austerlitz exists -> safely transfers to sibling station!
    const remSibling = engine.removeRouteFromStation(state, 'player', paris1.id, routeObj.id);
    expect(remSibling.ok).toBe(true);
    expect(routeObj.stationIds![0]).toBe(paris2.id);
    expect(tr.routeId).toBe(routeObj.id);

    // Remove 2-stop route from Orleans (NO sibling station in Orleans) -> route removed, train parked in depot (NOT deleted!)
    const orlSt = engine.getPrimaryStationInCity(state, 'player', 'orleans')!;
    const remDepot = engine.removeRouteFromStation(state, 'player', orlSt.id, routeObj.id);
    expect(remDepot.ok).toBe(true);
    expect(state.routes.find((r) => r.id === routeObj.id)).toBeUndefined();
    expect(state.trains.length).toBe(totalTrainsBefore);
    expect(tr.routeId).toBeNull();
    expect(tr.motionPhase).toBe('depot');
  });

  it('keeps coastal stations on dry land including Sète, Marseille, Nice, Genoa, Venice, Naples, Bari, Dover, Brighton, and Barcelona', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7201, mode: 'sandbox', startingEra: 3, includeRivals: false });
    state.companies.player.cash = 100_000_000;
    state.companies.player.autoBuyShortage = true;
    unlockAllTechs(state);

    const coastalIds = [
      'sete',
      'marseille',
      'nice',
      'genoa',
      'venice',
      'naples',
      'bari',
      'dover',
      'brighton',
      'barcelona',
    ];
    for (const cid of coastalIds) {
      const city = getCityById(GAME_CONFIG, cid)!;
      expect(city, `Missing city ${cid}`).toBeDefined();
      const res = engine.buildStation(state, 'player', cid, { name: `${city.name} Port`, stationType: 'terminus' });
      expect(res.ok, `${cid} station failed: ${res.reason ?? ''}`).toBe(true);
      const st = engine.getStationById(state, res.id!)!;
      const pos = getStationWorldPos(GAME_CONFIG, st);
      expect(engine.terrainMap.isLand(pos.x, pos.y), `${cid} station placed in water at (${pos.x}, ${pos.y})`).toBe(true);
    }

    // Even if a pre-fix save had Sète offset slightly into the Mediterranean, hydrateLoadedState snaps it back onto dry land
    const sete = engine.getPrimaryStationInCity(state, 'player', 'sete')!;
    sete.offsetX = 12;
    sete.offsetY = 14;
    engine.hydrateLoadedState(state);
    const fixedPos = getStationWorldPos(GAME_CONFIG, sete);
    expect(engine.terrainMap.isLand(fixedPos.x, fixedPos.y)).toBe(true);
  });

  it('routes through stations out opposite portals and terminus stations out the same open throat', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7202, mode: 'sandbox', startingEra: 2, includeRivals: false });
    state.companies.player.cash = 10_000_000;
    state.companies.player.autoBuyShortage = true;

    expect(engine.buildTrack(state, 'player', 'lille', 'paris', 'classic_160').ok).toBe(true);
    expect(engine.buildTrack(state, 'player', 'paris', 'lyon', 'classic_160').ok).toBe(true);
    const parisSt = engine.getPrimaryStationInCity(state, 'player', 'paris')!;
    const lilleSt = engine.getPrimaryStationInCity(state, 'player', 'lille')!;
    const lyonSt = engine.getPrimaryStationInCity(state, 'player', 'lyon')!;

    expect(engine.createRoute(state, 'player', ['lille', 'paris', 'lyon'], 'North-South', 1.0).ok).toBe(true);

    // Through station: Lille and Lyon portals exit on OPPOSITE sides (dot product < -0.5)
    const lillePos = getStationWorldPos(GAME_CONFIG, lilleSt);
    const lyonPos = getStationWorldPos(GAME_CONFIG, lyonSt);
    const pNorth = getStationPortal(GAME_CONFIG, parisSt, lillePos);
    const pSouth = getStationPortal(GAME_CONFIG, parisSt, lyonPos);
    const throughDot = pNorth.tangent.x * pSouth.tangent.x + pNorth.tangent.y * pSouth.tangent.y;
    expect(throughDot).toBeLessThan(-0.5);

    // Convert Paris to terminus -> BOTH portals exit out the exact same +dir open throat (dot product > 0.99)
    expect(engine.changeStationType(state, 'player', parisSt.id, 'terminus').ok).toBe(true);
    const tNorth = getStationPortal(GAME_CONFIG, parisSt, lillePos);
    const tSouth = getStationPortal(GAME_CONFIG, parisSt, lyonPos);
    const termDot = tNorth.tangent.x * tSouth.tangent.x + tNorth.tangent.y * tSouth.tangent.y;
    expect(termDot).toBeGreaterThan(0.99);

    // Confirm track waypoints leave straight from the terminus open portal toward both neighbors
    const legToLyon = engine.getStationWaypointsForLeg(parisSt, lyonSt, 0);
    expect(Math.hypot(legToLyon[0].x - tSouth.center.x, legToLyon[0].y - tSouth.center.y)).toBeLessThan(0.1);
    expect(Math.hypot(legToLyon[1].x - tSouth.portal.x, legToLyon[1].y - tSouth.portal.y)).toBeLessThan(0.1);
  });

  it('produces distinct station-to-station route splines when multiple stations share the same city pair', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7203, mode: 'sandbox', startingEra: 2, includeRivals: false });
    state.companies.player.cash = 10_000_000;
    state.companies.player.autoBuyShortage = true;

    expect(engine.buildTrack(state, 'player', 'paris', 'orleans', 'classic_160').ok).toBe(true);
    const paris1 = engine.getPrimaryStationInCity(state, 'player', 'paris')!;
    const paris2Res = engine.buildStation(state, 'player', 'paris', { name: 'Paris-Nord', stationType: 'terminus' });
    expect(paris2Res.ok).toBe(true);
    const paris2 = engine.getStationById(state, paris2Res.id!)!;
    const orlSt = engine.getPrimaryStationInCity(state, 'player', 'orleans')!;

    expect(engine.createRoute(state, 'player', ['paris', 'orleans'], 'Route A', 1.0, false, [paris1.id, orlSt.id]).ok).toBe(true);
    expect(engine.createRoute(state, 'player', ['paris', 'orleans'], 'Route B', 1.0, false, [paris2.id, orlSt.id]).ok).toBe(true);

    const legA = engine.getStationWaypointsForLeg(paris1, orlSt, 0);
    const legB = engine.getStationWaypointsForLeg(paris2, orlSt, 0);
    const pos1 = getStationWorldPos(GAME_CONFIG, paris1);
    const pos2 = getStationWorldPos(GAME_CONFIG, paris2);

    // Each leg starts at its OWN station center, and legs diverge clearly at Paris
    expect(Math.hypot(legA[0].x - pos1.x, legA[0].y - pos1.y)).toBeLessThan(0.1);
    expect(Math.hypot(legB[0].x - pos2.x, legB[0].y - pos2.y)).toBeLessThan(0.1);
    expect(Math.hypot(legA[0].x - legB[0].x, legA[0].y - legB[0].y)).toBeGreaterThan(10);

    // Outbound and return directions share the exact same canonical curve
    const legARev = engine.getStationWaypointsForLeg(orlSt, paris1, 0);
    expect(Math.hypot(legARev[0].x - legA[legA.length - 1].x, legARev[0].y - legA[legA.length - 1].y)).toBeLessThan(0.1);
  });

  it('migrates legacy pre-station v2 saves onto dry land with intact tracks, routes, and trains', () => {
    const engine = new RailEmpireEngine(GAME_CONFIG);
    const state = engine.createNewGame({ seed: 7204, mode: 'sandbox', startingEra: 2, includeRivals: false });
    state.companies.player.cash = 10_000_000;
    state.companies.player.autoBuyShortage = true;

    expect(engine.buildTrack(state, 'player', 'montpellier', 'sete', 'classic_160').ok).toBe(true);
    const rt = engine.createRoute(state, 'player', ['montpellier', 'sete'], 'Coastal Local', 1.0);
    const tr = state.trains.find((t) => t.companyId === 'player')!;
    expect(engine.assignTrainToRoute(state, 'player', tr.id, rt.id!).ok).toBe(true);

    // Strip DetailedStation data to mimic an older v2 save
    const legacy = JSON.parse(JSON.stringify(state)) as GameState;
    legacy.stationNodes = [];
    delete legacy.routes[0].stationIds;

    engine.hydrateLoadedState(legacy);
    expect(legacy.tracks.length).toBe(state.tracks.length);
    expect(legacy.routes[0].stationIds?.length).toBe(2);
    expect(legacy.trains.length).toBe(state.trains.length);
    const seteSt = engine.getPrimaryStationInCity(legacy, 'player', 'sete')!;
    const setePos = getStationWorldPos(GAME_CONFIG, seteSt);
    expect(engine.terrainMap.isLand(setePos.x, setePos.y)).toBe(true);
  });
});


