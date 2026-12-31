import type {
  ActiveEvent,
  AchievementConfig,
  CampaignObjective,
  CompanyId,
  CompanyState,
  ContinentId,
  DetailedStation,
  DifficultyId,
  EraNumber,
  GameConfigBundle,
  GameMode,
  GameState,
  LineClass,
  MaterialId,
  Point2D,
  RouteState,
  SimVisualEvent,
  StaffRole,
  StartingRegionId,
  StationType,
  TerrainBreakdown,
  TrainState,
} from './types.ts';
import { hashSeed, nextRand, pickOne, weightedPick } from './rng.ts';
import {
  getCityById,
  getDifficultyConfig,
  getEraConfig,
  getResearchConfig,
  getRivalConfig,
  getTrainConfig,
} from './config.ts';
import {
  buildSegmentWaypoints,
  buildTerrainMap,
  distanceBetweenKm,
  evaluateTrackProposal,
  pointAlongWaypoints,
  type TerrainMap,
} from './terrain.ts';
import {
  findShortestPath,
  getCompanyConnectedCities,
  getCompanyConnectedContinents,
  getNextStopIndex,
  getTrackBetween,
} from './graph.ts';
import {
  MATERIAL_IDS,
  advanceMarketPrices,
  computeBaseDemand,
  computeNetWorth,
  getCompanyEra,
  getReferenceFare,
  getResearchEffects,
  getStaffBonuses,
  getStaffCountTotal,
  getTotalStoredMaterials,
  splitDemandByCompetition,
} from './economy.ts';
import {
  buildStationToStationWaypoints,
  clampStationOffset,
  computeStationAngleFromNeighbors,
  computeStationAngleFromTracks,
  createStationNode,
  findPrimaryStationInCity,
  findStationById,
  findStationsInCity,
  getStationNodes,
  getStationPlatformsForLevel,
  getStationWorldPos,
  snapOffsetToLand,
} from './stations.ts';
import { runRivalAiTurn } from './ai.ts';
import { SAVE_VERSION } from './storage.ts';

export type FxListener = (event: SimVisualEvent) => void;

export interface NewGameOptions {
  seed?: number | string;
  mode?: GameMode;
  difficulty?: DifficultyId;
  startingRegion?: StartingRegionId;
  includeRivals?: boolean;
  companyName?: string;
  tutorialEnabled?: boolean;
  startingEra?: EraNumber;
}

export interface ActionResult {
  ok: boolean;
  reason?: string;
  id?: string;
  note?: string;
}

export interface StationRelocateQuote {
  ok: boolean;
  reason?: string;
  baseCost: number;
  levelCost: number;
  distanceUnits: number;
  distanceCost: number;
  trackCount: number;
  reconnectCost: number;
  totalCost: number;
  clampedOffsetX: number;
  clampedOffsetY: number;
}

const MAX_NOTIFICATIONS = 40;
const MAX_HISTORY_PERIODS = 60;

export class RailEmpireEngine {
  readonly config: GameConfigBundle;
  readonly terrainMap: TerrainMap;
  private fxListener?: FxListener;
  private legWaypointsCache = new Map<string, Point2D[]>();

  constructor(config: GameConfigBundle, fxListener?: FxListener) {
    this.config = config;
    this.terrainMap = buildTerrainMap(config.world);
    this.fxListener = fxListener;
  }

  setFxListener(listener?: FxListener): void {
    this.fxListener = listener;
  }

  private emit(state: GameState, event: Omit<SimVisualEvent, 'id'>): void {
    const id = state.nextEventFxId++;
    if (this.fxListener) this.fxListener({ id, ...event });
  }

  private notify(
    state: GameState,
    text: string,
    tone: 'info' | 'good' | 'warn' | 'bad' = 'info'
  ): void {
    state.notifications.unshift({
      id: state.nextEntityId++,
      monthIndex: state.monthIndex,
      text,
      tone,
    });
    if (state.notifications.length > MAX_NOTIFICATIONS) {
      state.notifications.length = MAX_NOTIFICATIONS;
    }
  }

  createNewGame(options: NewGameOptions = {}): GameState {
    const seed = hashSeed(options.seed ?? 20260714);
    const mode: GameMode = options.mode ?? 'campaign';
    const difficulty: DifficultyId = options.difficulty ?? 'standard';
    const startingRegion: StartingRegionId = 'ile_de_france';
    const includeRivals = options.includeRivals ?? true;
    const diffCfg = getDifficultyConfig(this.config, difficulty);
    const region = this.config.world.startingRegions[0];
    const startEra: EraNumber = mode === 'sandbox' ? Math.min(3, options.startingEra ?? 1) as EraNumber : 1;

    const makeCompany = (
      id: CompanyId,
      name: string,
      cash: number,
      materials: Record<MaterialId, number>
    ): CompanyState => ({
      id,
      name,
      cash: Math.round(cash),
      materials: { ...materials },
      warehouseCapacity: this.config.balance.baseWarehouseCapacity,
      autoBuyShortage: id !== 'player',
      reputation: id === 'player' ? 66 : 60,
      rp: startEra > 1 ? startEra * 35 : 16,
      unlockedTechs: [],
      unlockedRegions: [],
      eraReached: startEra,
      staff: {
        engineer: 1,
        mechanic: 1,
        conductor: 0,
        dispatcher: 0,
      },
      maintenanceBudget: 1.0,
      researchBudget: id === 'player' ? 600 : 500,
      loans: [],
      bailoutCooldownMonths: 0,
      mailCharterActive: false,
      stations: {},
      monthlyRevenue: 0,
      monthlyExpenses: 0,
      monthlyPassengers: 0,
      lastMonthRevenue: 0,
      lastMonthExpenses: 0,
      lastMonthProfit: 0,
      lastMonthPassengers: 0,
      lastMonthBreakdown: {
        fares: 0,
        stationRent: 0,
        mailCharter: 0,
        contracts: 0,
        maintenance: 0,
        fuel: 0,
        salaries: 0,
        interest: 0,
        research: 0,
      },
      history: [],
      stats: {
        tracksBuilt: 0,
        lgvSegmentsBuilt: 0,
        bridgesBuilt: 0,
        tunnelsBuilt: 0,
        seaCrossingsBuilt: 0,
        materialsTraded: 0,
        marketProfit: 0,
        contractsCompleted: 0,
        breakdownsRepaired: 0,
        festivalsServed: 0,
        stormsWeathered: 0,
        totalPassengers: 0,
        totalRevenue: 0,
        totalExpenses: 0,
        cumulativeProfit: 0,
        longestRouteKm: 0,
        maxDebtRecovered: 0,
        usedRestructuring: false,
        hitNegativeCash: false,
        achieved4xProfit: false,
      },
      aiNextDecisionMonth: 2,
    });

    const marketPrices: Record<MaterialId, number> = {
      steel: 180,
      wood: 95,
      stone: 120,
      fuel: 140,
      electronics: 310,
    };
    const marketHistory: Record<MaterialId, number[]> = {
      steel: [],
      wood: [],
      stone: [],
      fuel: [],
      electronics: [],
    };
    for (const mat of this.config.materials) {
      marketPrices[mat.id] = mat.basePrice;
      marketHistory[mat.id] = [];
    }

    const cities: GameState['cities'] = {};
    for (const city of this.config.world.cities) {
      cities[city.id] = {
        cityId: city.id,
        waiting: [],
        servedTotal: 0,
        servedThisMonth: 0,
        festivalBoost: 1,
        prosperityMod: 1,
      };
    }

    const player = makeCompany(
      'player',
      options.companyName?.trim() || this.config.balance.playerCompany.name,
      diffCfg.startingCash,
      diffCfg.startingMaterials
    );

    const companies: Record<CompanyId, CompanyState> = {
      player,
      ironclad: makeCompany(
        'ironclad',
        getRivalConfig(this.config, 'ironclad')?.name ?? 'Flèche Sud',
        diffCfg.startingCash * diffCfg.rivalStartingCashMult,
        diffCfg.startingMaterials
      ),
      atlas: makeCompany(
        'atlas',
        getRivalConfig(this.config, 'atlas')?.name ?? 'RailLibre',
        diffCfg.startingCash * diffCfg.rivalStartingCashMult,
        diffCfg.startingMaterials
      ),
      emerald: makeCompany(
        'emerald',
        getRivalConfig(this.config, 'emerald')?.name ?? 'Horizon LGV',
        diffCfg.startingCash * diffCfg.rivalStartingCashMult,
        diffCfg.startingMaterials
      ),
    };

    const startMinuteOfDay = 8 * 60; // 08:00 crisp morning departure
    const state: GameState = {
      version: SAVE_VERSION,
      seed,
      rngState: seed,
      mode,
      difficulty,
      startingRegion,
      includeRivals,
      monthIndex: 0,
      monthProgress: 0,
      gameMinutesTotal: startMinuteOfDay,
      dayNumber: 1,
      minuteOfDay: startMinuteOfDay,
      year: this.config.balance.startYear,
      month: 6,
      dayOfYear: 165,
      timeOfDay: startMinuteOfDay / 1440,
      speed: 1,
      currentChapterIndex: 0,
      campaignComplete: false,
      unlockedAchievements: [],
      tutorialStep: options.tutorialEnabled === false || mode === 'sandbox' ? -1 : 0,
      companies,
      tracks: [],
      routes: [],
      trains: [],
      stationNodes: [],
      cities,
      market: {
        prices: marketPrices,
        history: marketHistory,
        activeMultipliers: { steel: 1, wood: 1, stone: 1, fuel: 1, electronics: 1 },
      },
      activeEvents: [],
      notifications: [],
      nextEntityId: 1,
      nextEventFxId: 1,
      totalElapsedRealSec: 0,
    };

    for (let i = 0; i < 12; i++) {
      advanceMarketPrices(state, this.config);
    }

    // In Sandbox higher-tier start, unlock earlier tier techs so InterCity/LGV are ready immediately!
    if (startEra > 1) {
      for (const node of this.config.research) {
        if (node.era < startEra || (startEra === 3 && node.effects.lgv320Unlock)) {
          if (!player.unlockedTechs.includes(node.id)) {
            player.unlockedTechs.push(node.id);
          }
        }
      }
      player.warehouseCapacity =
        this.config.balance.baseWarehouseCapacity +
        getResearchEffects(player, this.config).warehouseBonus;
    }

    // Starter hub in Paris (Île-de-France) with Lv.2 station & starter Alstom Coradia Régiolis (4-car)
    const hubId = region.hubCityId;
    player.stations[hubId] = { cityId: hubId, companyId: 'player', level: 2, builtMonth: 0 };

    const starterModel =
      this.config.trains.find((t) => t.id === (startEra === 3 ? 'tgv_duplex' : startEra === 2 ? 'regio2n_v200' : 'regiolis_4')) ??
      this.config.trains.find((t) => t.era === startEra && !t.unlockTechId) ??
      this.config.trains[0];

    const hubCity = getCityById(this.config, hubId);
    if (starterModel && hubCity) {
      state.trains.push({
        id: `tr_${state.nextEntityId++}`,
        companyId: 'player',
        modelId: starterModel.id,
        name: `${starterModel.name} #1`,
        routeId: null,
        stopIndex: 0,
        direction: 1,
        segmentProgress: 0,
        currentCityId: hubCity.id,
        targetCityId: hubCity.id,
        speedKmh: 0,
        lineSpeedLimitKmh: 160,
        targetSpeedKmh: 0,
        motionPhase: 'depot',
        distanceRemainingKm: 0,
        etaGameMinutes: 0,
        x: hubCity.x,
        y: hubCity.y,
        angle: 0,
        passengers: [],
        passengerCount: 0,
        condition: 100,
        brokenDown: false,
        repairProgress: 0,
        breakdownCount: 0,
        dwellTimer: 0,
        lifetimePassengers: 0,
        lifetimeRevenue: 0,
        distanceTraveledKm: 0,
        purchasedMonth: 0,
      });
    }

    // Seed bustling commuter queues around Paris
    this.seedWaitingPassengers(state, hubId, region.suggestedNeighborId, 140);
    this.seedWaitingPassengers(state, region.suggestedNeighborId, hubId, 110);
    for (const near of ['reims', 'chartres', 'rouen', 'amiens', 'tours']) {
      if (getCityById(this.config, near)) {
        this.seedWaitingPassengers(state, hubId, near, 80);
        this.seedWaitingPassengers(state, near, hubId, 75);
      }
    }

    // Place 3 AI modern French rival companies across France
    if (includeRivals) {
      const usedHubs = new Set<string>([hubId, region.suggestedNeighborId]);
      const rivalHubPairs: Record<Exclude<CompanyId, 'player'>, [string, string]> = {
        ironclad: ['lyon', 'marseille'],
        atlas: ['lille', 'amiens'],
        emerald: ['bordeaux', 'toulouse'],
      };
      for (const rival of this.config.rivals) {
        const [aId, bId] = rivalHubPairs[rival.id];
        const aCity = getCityById(this.config, aId);
        const bCity = getCityById(this.config, bId);
        if (!aCity || !bCity || usedHubs.has(aId)) continue;
        usedHubs.add(aId);
        const rc = state.companies[rival.id];
        rc.stations[aId] = { cityId: aId, companyId: rival.id, level: 1, builtMonth: 0 };
        rc.aiNextDecisionMonth = 2 + this.config.rivals.indexOf(rival);
        const prop = this.getTrackPreview(state, rival.id, aId, bId, 'classic_160');
        if (prop) {
          this.forceBuildInitialRivalLine(state, rival.id, aId, bId, prop);
        }
      }
    }

    this.ensureStationsInitialized(state);

    this.notify(
      state,
      `Welcome to ${region.name}! Build your first line from ${hubCity?.name ?? 'Paris'} and dispatch your ${starterModel?.name ?? 'train'}.`,
      'info'
    );
    return state;
  }

  private forceBuildInitialRivalLine(
    state: GameState,
    companyId: CompanyId,
    cityA: string,
    cityB: string,
    prop: TerrainBreakdown
  ): void {
    const rivalCfg = getRivalConfig(this.config, companyId);
    const company = state.companies[companyId];
    state.tracks.push({
      id: `trk_${state.nextEntityId++}`,
      companyId,
      cityA,
      cityB,
      distanceKm: prop.distanceKm,
      lineClass: prop.lineClass,
      speedLimitKmh: prop.speedLimitKmh,
      ratios: prop.ratios,
      structureType: prop.structureType,
      hasBridge: prop.hasBridge,
      hasTunnel: prop.hasTunnel,
      hasSeaCrossing: prop.hasSeaCrossing,
      waypoints: prop.waypoints,
      avgSpeedMult: prop.avgSpeedMult,
      condition: 100,
      electrified: true,
      builtMonth: 0,
      buildCost: prop.cashCost,
      monthlyPassengers: 0,
      monthlyRevenue: 0,
    });
    company.stations[cityB] = { cityId: cityB, companyId, level: 1, builtMonth: 0 };
    const routeId = `rt_${state.nextEntityId++}`;
    state.routes.push({
      id: routeId,
      companyId,
      name: `${rivalCfg?.shortName ?? companyId} Express`,
      cityIds: [cityA, cityB],
      loop: false,
      fareMultiplier: rivalCfg?.fareMultiplier ?? 1,
      active: true,
      monthlyPassengers: 0,
      monthlyRevenue: 0,
      monthlyFuelCost: 0,
      totalPassengers: 0,
      totalRevenue: 0,
      createdMonth: 0,
    });
    const model =
      this.config.trains.find((t) =>
        companyId === 'ironclad' ? t.id === 'regiolis_6' : companyId === 'atlas' ? t.id === 'agc_z27500' : t.id === 'regio2n_160'
      ) ?? this.config.trains[0];
    const aObj = getCityById(this.config, cityA)!;
    state.trains.push({
      id: `tr_${state.nextEntityId++}`,
      companyId,
      modelId: model.id,
      name: `${rivalCfg?.shortName ?? 'Rival'} ${model.name.split(' ')[1] ?? ''}`.trim(),
      routeId,
      stopIndex: 0,
      direction: 1,
      segmentProgress: 0,
      currentCityId: cityA,
      targetCityId: cityB,
      speedKmh: 0,
      lineSpeedLimitKmh: prop.speedLimitKmh,
      targetSpeedKmh: Math.min(model.speedKmh, prop.speedLimitKmh),
      motionPhase: 'stopped',
      distanceRemainingKm: prop.distanceKm,
      etaGameMinutes: 0,
      x: aObj.x,
      y: aObj.y,
      angle: 0,
      passengers: [],
      passengerCount: 0,
      condition: 100,
      brokenDown: false,
      repairProgress: 0,
      breakdownCount: 0,
      dwellTimer: 0.4,
      lifetimePassengers: 0,
      lifetimeRevenue: 0,
      distanceTraveledKm: 0,
      purchasedMonth: 0,
    });
    this.seedWaitingPassengers(state, cityA, cityB, 110);
    this.seedWaitingPassengers(state, cityB, cityA, 95);
  }

  private seedWaitingPassengers(
    state: GameState,
    originId: string,
    destId: string,
    count: number
  ): void {
    const cs = state.cities[originId];
    if (!cs) return;
    const existing = cs.waiting.find((w) => w.destinationId === destId);
    if (existing) {
      existing.count = Math.min(950, existing.count + count);
    } else {
      cs.waiting.push({ destinationId: destId, count: Math.min(950, count), avgWaitMonths: 0 });
    }
  }

  // -------------------------------------------------------------------------
  // Query Helpers
  // -------------------------------------------------------------------------

  isTrackElectrified(seg: GameState['tracks'][number]): boolean {
    if (seg.lineClass === 'nonelec_120') return false;
    return seg.electrified !== false;
  }

  getRouteElectrificationIssues(
    state: GameState,
    companyId: CompanyId,
    cityIds: string[],
    loop = false
  ): Array<{ fromCityId: string; toCityId: string; label: string }> {
    const issues: Array<{ fromCityId: string; toCityId: string; label: string }> = [];
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < cityIds.length - 1; i++) {
      pairs.push([cityIds[i], cityIds[i + 1]]);
    }
    if (loop && cityIds.length >= 3) {
      pairs.push([cityIds[cityIds.length - 1], cityIds[0]]);
    }
    for (const [aId, bId] of pairs) {
      const seg = getTrackBetween(state, companyId, aId, bId);
      if (seg && !this.isTrackElectrified(seg)) {
        const aName = getCityById(this.config, aId)?.name ?? aId;
        const bName = getCityById(this.config, bId)?.name ?? bId;
        issues.push({ fromCityId: aId, toCityId: bId, label: `${aName}–${bName}` });
      }
    }
    return issues;
  }

  private routeUsesTrack(route: GameState['routes'][number], cityA: string, cityB: string): boolean {
    const ids = route.cityIds;
    for (let i = 0; i < ids.length - 1; i++) {
      if ((ids[i] === cityA && ids[i + 1] === cityB) || (ids[i] === cityB && ids[i + 1] === cityA)) {
        return true;
      }
    }
    if (route.loop && ids.length >= 3) {
      const first = ids[0];
      const last = ids[ids.length - 1];
      if ((last === cityA && first === cityB) || (last === cityB && first === cityA)) {
        return true;
      }
    }
    return false;
  }

  /** Returns routes and conventional trains that will be moved to storage if a track is upgraded to 620 MGV maglev. */
  getMgvUpgradeImpact(
    state: GameState,
    companyId: CompanyId,
    trackId: string
  ): {
    routes: Array<{ id: string; name: string; trainCount: number }>;
    trains: Array<{ id: string; name: string; modelName: string; routeId: string; routeName: string }>;
  } {
    const seg = state.tracks.find((t) => t.id === trackId && t.companyId === companyId);
    if (!seg || seg.lineClass === 'mgv_620') return { routes: [], trains: [] };

    const affectedRoutes = state.routes.filter(
      (r) => r.companyId === companyId && this.routeUsesTrack(r, seg.cityA, seg.cityB)
    );
    const affectedTrains: Array<{
      id: string;
      name: string;
      modelName: string;
      routeId: string;
      routeName: string;
    }> = [];
    const routeSummary: Array<{ id: string; name: string; trainCount: number }> = [];

    for (const rt of affectedRoutes) {
      const onRoute = state.trains.filter((t) => t.companyId === companyId && t.routeId === rt.id);
      let displacedOnRoute = 0;
      for (const tr of onRoute) {
        const m = getTrainConfig(this.config, tr.modelId);
        if (m?.powerType === 'maglev') continue;
        displacedOnRoute++;
        affectedTrains.push({
          id: tr.id,
          name: tr.name,
          modelName: m?.name ?? tr.modelId,
          routeId: rt.id,
          routeName: rt.name,
        });
      }
      routeSummary.push({ id: rt.id, name: rt.name, trainCount: displacedOnRoute });
    }
    return { routes: routeSummary, trains: affectedTrains };
  }

  getRouteMaglevStatus(
    state: GameState,
    companyId: CompanyId,
    cityIds: string[],
    loop = false
  ): { hasMaglev: boolean; hasNonMaglev: boolean; maglevLegs: string[]; railLegs: string[] } {
    const maglevLegs: string[] = [];
    const railLegs: string[] = [];
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < cityIds.length - 1; i++) pairs.push([cityIds[i], cityIds[i + 1]]);
    if (loop && cityIds.length >= 3) pairs.push([cityIds[cityIds.length - 1], cityIds[0]]);
    for (const [aId, bId] of pairs) {
      const seg = getTrackBetween(state, companyId, aId, bId);
      if (!seg) continue;
      const aName = getCityById(this.config, aId)?.name ?? aId;
      const bName = getCityById(this.config, bId)?.name ?? bId;
      if (seg.lineClass === 'mgv_620') maglevLegs.push(`${aName}–${bName}`);
      else railLegs.push(`${aName}–${bName}`);
    }
    return {
      hasMaglev: maglevLegs.length > 0,
      hasNonMaglev: railLegs.length > 0,
      maglevLegs,
      railLegs,
    };
  }

  checkTrainRouteCompatibility(
    state: GameState,
    companyId: CompanyId,
    modelId: string,
    cityIds: string[],
    loop = false
  ): { ok: boolean; reason?: string; nonElecLegs: string[] } {
    const model = getTrainConfig(this.config, modelId);
    const issues = this.getRouteElectrificationIssues(state, companyId, cityIds, loop);
    const nonElecLegs = issues.map((x) => x.label);
    if (!model) return { ok: false, reason: 'Unknown train model.', nonElecLegs };

    const mgv = this.getRouteMaglevStatus(state, companyId, cityIds, loop);
    if (mgv.hasMaglev && mgv.hasNonMaglev) {
      return {
        ok: false,
        nonElecLegs,
        reason: 'This route mixes 620 MGV maglev guideway and conventional rail track. Keep maglev and rail routes separate.',
      };
    }
    if (model.powerType === 'maglev' && mgv.hasNonMaglev) {
      const legsText = mgv.railLegs.slice(0, 2).join(', ') + (mgv.railLegs.length > 2 ? ` +${mgv.railLegs.length - 2} more` : '');
      return {
        ok: false,
        nonElecLegs,
        reason: `${model.name} is a maglev train and can ONLY run on 620 MGV maglev guideway (incompatible track: ${legsText}).`,
      };
    }
    if (model.powerType !== 'maglev' && mgv.hasMaglev) {
      const legsText = mgv.maglevLegs.slice(0, 2).join(', ') + (mgv.maglevLegs.length > 2 ? ` +${mgv.maglevLegs.length - 2} more` : '');
      return {
        ok: false,
        nonElecLegs,
        reason: `${model.name} cannot run on 620 MGV maglev guideway (${legsText}). Only Transrapid Shanghai and L0 Series maglevs can use 620 MGV track.`,
      };
    }

    if (model.powerType === 'electric' && issues.length > 0) {
      const legsText = nonElecLegs.slice(0, 2).join(', ') + (nonElecLegs.length > 2 ? ` +${nonElecLegs.length - 2} more` : '');
      return {
        ok: false,
        nonElecLegs,
        reason: `${model.name} is electric-only and cannot run on non-electrified track (${legsText}, max 120 km/h). Upgrade the line to 160+ electrified, or use a steam, diesel, gas turbine, or bi-mode train.`,
      };
    }
    return { ok: true, nonElecLegs };
  }

  getTrackUpgradeCost(
    state: GameState,
    companyId: CompanyId,
    trackId: string,
    targetClass: LineClass
  ): number {
    const seg = state.tracks.find((t) => t.id === trackId && t.companyId === companyId);
    if (!seg) return 0;
    const curSpec = this.config.balance.lineClasses[seg.lineClass];
    const tgtSpec = this.config.balance.lineClasses[targetClass];
    if (!curSpec || !tgtSpec || tgtSpec.speedLimitKmh <= curSpec.speedLimitKmh) return 0;
    const deltaMult = tgtSpec.costMult - curSpec.costMult;
    return Math.max(
      500,
      Math.round((seg.buildCost * (deltaMult / Math.max(0.1, curSpec.costMult))) / 100) * 100
    );
  }

  isRegionUnlocked(state: GameState, companyId: CompanyId, regionId: ContinentId): boolean {
    const reg = this.config.world.continents.find((c) => c.id === regionId);
    if (!reg || !reg.lockedByDefault) return true;
    if (state.mode === 'sandbox') return true;
    const company = state.companies[companyId];
    return Boolean(company?.unlockedRegions?.includes(regionId));
  }

  getRegionUnlockStatus(
    state: GameState,
    companyId: CompanyId,
    regionId: ContinentId
  ): {
    unlocked: boolean;
    cashHave: number;
    cashReq: number;
    rpHave: number;
    rpReq: number;
    citiesHave: number;
    citiesReq: number;
    techId?: string;
    techName?: string;
    techDone: boolean;
    pct: number;
    canUnlock: boolean;
    reason?: string;
  } {
    const reg = this.config.world.continents.find((c) => c.id === regionId);
    const company = state.companies[companyId];
    const unlocked = this.isRegionUnlocked(state, companyId, regionId);
    const cashReq = reg?.unlockCostCash ?? 0;
    const rpReq = reg?.unlockCostRp ?? 0;
    const citiesReq = reg?.unlockMinCities ?? 0;
    const cashHave = Math.max(0, Math.round(company?.cash ?? 0));
    const rpHave = Math.max(0, Math.floor(company?.rp ?? 0));
    const citiesHave = getCompanyConnectedCities(state, companyId).length;
    const techId = reg?.unlockTechId;
    const techDone = !techId || Boolean(company?.unlockedTechs.includes(techId));
    const techName = techId ? getResearchConfig(this.config, techId)?.name ?? techId : undefined;

    if (unlocked) {
      return { unlocked: true, cashHave, cashReq, rpHave, rpReq, citiesHave, citiesReq, techId, techName, techDone: true, pct: 100, canUnlock: false };
    }

    const parts: number[] = [];
    if (cashReq > 0) parts.push(Math.min(1, cashHave / cashReq));
    if (rpReq > 0) parts.push(Math.min(1, rpHave / rpReq));
    if (citiesReq > 0) parts.push(Math.min(1, citiesHave / citiesReq));
    if (techId) parts.push(techDone ? 1 : 0);
    const pct = parts.length > 0 ? Math.min(99, Math.round((parts.reduce((s, v) => s + v, 0) / parts.length) * 100)) : 100;

    let reason: string | undefined;
    if (!techDone) reason = `Research ${techName} first`;
    else if (citiesHave < citiesReq) reason = `Connect ${citiesReq} cities (${citiesHave}/${citiesReq})`;
    else if (rpHave < rpReq) reason = `Need ${rpReq} RP (${rpHave}/${rpReq})`;
    else if (cashHave < cashReq) reason = `Need $${cashReq.toLocaleString()}`;

    return {
      unlocked: false,
      cashHave,
      cashReq,
      rpHave,
      rpReq,
      citiesHave,
      citiesReq,
      techId,
      techName,
      techDone,
      pct: reason ? pct : 100,
      canUnlock: !reason,
      reason,
    };
  }

  unlockRegion(state: GameState, companyId: CompanyId, regionId: ContinentId): ActionResult {
    const reg = this.config.world.continents.find((c) => c.id === regionId);
    if (!reg) return { ok: false, reason: 'Unknown region' };
    const status = this.getRegionUnlockStatus(state, companyId, regionId);
    if (status.unlocked) return { ok: true };
    if (!status.canUnlock) return { ok: false, reason: status.reason ?? 'Requirements not met' };

    const company = state.companies[companyId];
    company.cash -= status.cashReq;
    company.rp = Math.max(0, company.rp - status.rpReq);
    if (!Array.isArray(company.unlockedRegions)) company.unlockedRegions = [];
    company.unlockedRegions.push(regionId);

    if (companyId === 'player') {
      this.notify(state, `Unlocked ${reg.name}! Cross-border tracks are now open.`, 'good');
      this.emit(state, { type: 'era_unlock', label: `Unlocked ${reg.name}`, soundCue: 'upgrade' });
    }
    return { ok: true };
  }

  /**
   * Computes canonical tangent-matched waypoints connecting two specific stations' platforms & portals.
   * Sign of `lateralOffset` is canonicalized by city order so outbound and return directions trace the same curve.
   */
  getStationWaypointsForLeg(
    stA: DetailedStation,
    stB: DetailedStation,
    lateralOffset = 0
  ): Point2D[] {
    const flip = stA.cityId <= stB.cityId ? 1 : -1;
    const lat = lateralOffset * flip;
    const key = `${stA.id}|${stB.id}|${stA.offsetX.toFixed(1)},${stA.offsetY.toFixed(1)},${stA.angle.toFixed(3)},${stA.stationType},${stA.level}|${stB.offsetX.toFixed(1)},${stB.offsetY.toFixed(1)},${stB.angle.toFixed(3)},${stB.stationType},${stB.level}|${Math.round(lat * 10)}`;
    const cached = this.legWaypointsCache.get(key);
    if (cached) return cached;
    const pts = buildStationToStationWaypoints(this.config, stA, stB, this.terrainMap, lat);
    if (this.legWaypointsCache.size > 4000) this.legWaypointsCache.clear();
    this.legWaypointsCache.set(key, pts);
    return pts;
  }

  /**
   * Recomputes station orientation angles from the actual route legs stopping at each station
   * (falling back to company track neighbors when no route serves the station yet).
   * Through stations align along the average rail axis; terminus stations face their open throat (+dir)
   * toward their connected approaches so buffers stay cleanly behind the bays.
   */
  private recomputeStationAngles(state: GameState, companyId?: CompanyId, cityId?: string): void {
    const nodes = getStationNodes(state);
    for (const st of nodes) {
      if (companyId && st.companyId !== companyId) continue;
      if (cityId && st.cityId !== cityId) continue;

      const stPos = getStationWorldPos(this.config, st);
      const neighborPts: Point2D[] = [];

      // First prefer exact station positions of routes stopping at this station
      for (const rt of state.routes) {
        if (rt.companyId !== st.companyId || !rt.stationIds || rt.stationIds.length !== rt.cityIds.length) continue;
        for (let i = 0; i < rt.cityIds.length; i++) {
          if (rt.stationIds[i] !== st.id) continue;
          if (i > 0) {
            const prevSt = findStationById(state, rt.stationIds[i - 1]);
            if (prevSt) neighborPts.push(getStationWorldPos(this.config, prevSt));
          } else if (rt.loop && rt.cityIds.length >= 3) {
            const wrapSt = findStationById(state, rt.stationIds[rt.stationIds.length - 1]);
            if (wrapSt) neighborPts.push(getStationWorldPos(this.config, wrapSt));
          }
          if (i < rt.cityIds.length - 1) {
            const nextSt = findStationById(state, rt.stationIds[i + 1]);
            if (nextSt) neighborPts.push(getStationWorldPos(this.config, nextSt));
          } else if (rt.loop && rt.cityIds.length >= 3) {
            const wrapSt = findStationById(state, rt.stationIds[0]);
            if (wrapSt) neighborPts.push(getStationWorldPos(this.config, wrapSt));
          }
        }
      }

      // Fall back to company tracks touching this city when no route stops at this station yet
      if (neighborPts.length === 0) {
        for (const seg of state.tracks) {
          if (seg.companyId !== st.companyId) continue;
          if (seg.cityA !== st.cityId && seg.cityB !== st.cityId) continue;
          const otherCityId = seg.cityA === st.cityId ? seg.cityB : seg.cityA;
          const otherSt = this.getStationForTrackEndpoint(state, st.companyId, otherCityId, st.cityId);
          if (otherSt) {
            neighborPts.push(getStationWorldPos(this.config, otherSt));
          } else {
            const otherCity = getCityById(this.config, otherCityId);
            if (otherCity) neighborPts.push({ x: otherCity.x, y: otherCity.y });
          }
        }
      }

      if (neighborPts.length > 0) {
        st.angle = computeStationAngleFromNeighbors(st, stPos, neighborPts);
      }
    }
  }

  private getLegStationsForTrain(
    state: GameState,
    tr: TrainState
  ): { fromSt?: DetailedStation; toSt?: DetailedStation } {
    if (!tr.routeId) return {};
    const route = state.routes.find((r) => r.id === tr.routeId);
    if (!route || !route.stationIds || route.stationIds.length !== route.cityIds.length) {
      return {
        fromSt: findPrimaryStationInCity(state, tr.companyId, tr.currentCityId),
        toSt: findPrimaryStationInCity(state, tr.companyId, tr.targetCityId),
      };
    }
    const fromSt =
      findStationById(state, route.stationIds[tr.stopIndex]) ??
      findPrimaryStationInCity(state, tr.companyId, tr.currentCityId);
    const upcoming = getNextStopIndex(route.cityIds.length, tr.stopIndex, tr.direction, route.loop);
    const toIdx = route.cityIds[upcoming.nextIndex] === tr.targetCityId
      ? upcoming.nextIndex
      : route.cityIds.indexOf(tr.targetCityId);
    const toSt =
      (toIdx >= 0 ? findStationById(state, route.stationIds[toIdx]) : undefined) ??
      findPrimaryStationInCity(state, tr.companyId, tr.targetCityId);
    return { fromSt, toSt };
  }

  private reprojectTrainToRouteLeg(state: GameState, tr: TrainState, seg?: GameState['tracks'][number]): void {
    const { fromSt, toSt } = this.getLegStationsForTrain(state, tr);
    if (tr.segmentProgress < 0.005) {
      if (fromSt) {
        const pos = getStationWorldPos(this.config, fromSt);
        tr.x = pos.x;
        tr.y = pos.y;
        tr.angle = fromSt.angle;
        return;
      }
    }
    if (fromSt && toSt) {
      const legPts = this.getStationWaypointsForLeg(fromSt, toSt, 0);
      if (legPts.length >= 2) {
        const pt = pointAlongWaypoints(legPts, Math.max(0, Math.min(1, tr.segmentProgress)));
        tr.x = pt.x;
        tr.y = pt.y;
        tr.angle = pt.angle;
        return;
      }
    }
    if (seg && seg.waypoints.length >= 2) {
      const forward = seg.cityA === tr.currentCityId;
      const wT = forward ? tr.segmentProgress : 1 - tr.segmentProgress;
      const pt = pointAlongWaypoints(seg.waypoints, wT);
      tr.x = pt.x;
      tr.y = pt.y;
      tr.angle = forward ? pt.angle : pt.angle + Math.PI;
      return;
    }
    const curCity = getCityById(this.config, tr.currentCityId);
    if (curCity) {
      tr.x = curCity.x;
      tr.y = curCity.y;
    }
  }

  /**
   * Re-projects saved track waypoints and train positions onto the current world.json
   * canvas projection so pre-expansion v2 saves load with 100% accurate geometry and zero data loss.
   */
  hydrateLoadedState(state: GameState): void {
    const offsetMap: Record<CompanyId, number> = {
      player: 0,
      ironclad: -9,
      atlas: 9,
      emerald: 17,
    };
    const segByPair = new Map<string, GameState['tracks'][number]>();

    for (const seg of state.tracks) {
      const a = getCityById(this.config, seg.cityA);
      const b = getCityById(this.config, seg.cityB);
      if (a && b) {
        seg.waypoints = buildSegmentWaypoints(a, b, offsetMap[seg.companyId] ?? 0, this.config.world);
      }
      if (typeof seg.electrified !== 'boolean') {
        seg.electrified = seg.lineClass !== 'nonelec_120';
      }
      segByPair.set(`${seg.companyId}|${seg.cityA}|${seg.cityB}`, seg);
      segByPair.set(`${seg.companyId}|${seg.cityB}|${seg.cityA}`, seg);
    }

    this.ensureStationsInitialized(state);

    // Rebuild all track waypoints directly between exact station platform centers & portals
    for (const seg of state.tracks) {
      const stA = this.getStationForTrackEndpoint(state, seg.companyId, seg.cityA, seg.cityB);
      const stB = this.getStationForTrackEndpoint(state, seg.companyId, seg.cityB, seg.cityA);
      if (stA && stB) {
        seg.waypoints = this.getStationWaypointsForLeg(stA, stB, 0);
      }
      segByPair.set(`${seg.companyId}|${seg.cityA}|${seg.cityB}`, seg);
      segByPair.set(`${seg.companyId}|${seg.cityB}|${seg.cityA}`, seg);
    }

    for (const tr of state.trains) {
      const seg = tr.routeId ? segByPair.get(`${tr.companyId}|${tr.currentCityId}|${tr.targetCityId}`) : undefined;
      this.reprojectTrainToRouteLeg(state, tr, seg);
    }

    // Ensure every company has unlockedRegions initialized and owns access to any region with existing assets
    for (const cid of ['player', 'ironclad', 'atlas', 'emerald'] as CompanyId[]) {
      const company = state.companies[cid];
      if (!company) continue;
      if (!Array.isArray(company.unlockedRegions)) company.unlockedRegions = [];
      for (const cityId of getCompanyConnectedCities(state, cid)) {
        const city = getCityById(this.config, cityId);
        if (!city) continue;
        const reg = this.config.world.continents.find((c) => c.id === city.continent);
        if (reg?.lockedByDefault && !company.unlockedRegions.includes(reg.id)) {
          company.unlockedRegions.push(reg.id);
        }
      }
    }
  }

  /**
   * Ensures every company (player & rivals) owns at least one DetailedStation in every city
   * its network serves, keeps coastal stations on dry land, and migrates existing routes cleanly.
   */
  ensureStationsInitialized(state: GameState): void {
    const nodes = getStationNodes(state);
    const companyIds: CompanyId[] = ['player', 'ironclad', 'atlas', 'emerald'];
    const maxOffset = this.config.balance.stationOps.maxOffsetRadius;

    for (const cid of companyIds) {
      const company = state.companies[cid];
      if (!company) continue;
      const servedCities = new Set<string>(Object.keys(company.stations));
      for (const seg of state.tracks) {
        if (seg.companyId === cid) {
          servedCities.add(seg.cityA);
          servedCities.add(seg.cityB);
        }
      }
      for (const rt of state.routes) {
        if (rt.companyId === cid) {
          for (const cityId of rt.cityIds) servedCities.add(cityId);
        }
      }

      for (const cityId of servedCities) {
        const city = getCityById(this.config, cityId);
        if (!city) continue;
        const legacy = company.stations[cityId];
        const existing = findStationsInCity(state, cityId, cid);
        if (existing.length === 0) {
          const level = Math.max(1, Math.min(5, legacy?.level ?? 1));
          const created = createStationNode(
            state,
            this.config,
            cid,
            cityId,
            {
              level,
              stationType: 'through',
              builtMonth: legacy?.builtMonth ?? state.monthIndex,
            },
            this.terrainMap
          );
          if (!legacy) {
            company.stations[cityId] = { cityId, companyId: cid, level: created.level, builtMonth: created.builtMonth };
          }
        } else {
          for (const st of existing) {
            st.level = Math.max(1, Math.min(5, st.level || 1));
            st.platforms = getStationPlatformsForLevel(this.config, st.level);
            if (st.stationType !== 'through' && st.stationType !== 'terminus') {
              st.stationType = 'through';
            }
            if (!Number.isFinite(st.offsetX) || !Number.isFinite(st.offsetY)) {
              st.offsetX = 0;
              st.offsetY = 0;
            }
            // Gently snap any station grazing water onto dry land (leaves already-dry relocated stations untouched)
            const snapped = snapOffsetToLand(city, st.offsetX, st.offsetY, this.terrainMap, maxOffset);
            st.offsetX = snapped.x;
            st.offsetY = snapped.y;
            if (!Number.isFinite(st.angle)) {
              st.angle = computeStationAngleFromTracks(
                this.config,
                state.tracks,
                cid,
                cityId,
                { x: st.offsetX, y: st.offsetY },
                st.stationType
              );
            }
          }
          // If legacy station record was upgraded higher than existing node, carry level forward without downgrading
          if (legacy && legacy.level > Math.max(...existing.map((s) => s.level))) {
            existing[0].level = Math.max(1, Math.min(5, legacy.level));
            existing[0].platforms = getStationPlatformsForLevel(this.config, existing[0].level);
          }
          this.syncCityStationSummary(state, cid, cityId);
        }
      }
    }

    // Remove any orphaned duplicate references safely & migrate every route's stationIds array
    for (const rt of state.routes) {
      if (!Array.isArray(rt.stationIds) || rt.stationIds.length !== rt.cityIds.length) {
        rt.stationIds = rt.cityIds.map((cityId) => {
          const primary = findPrimaryStationInCity(state, rt.companyId, cityId);
          if (primary) return primary.id;
          const created = createStationNode(
            state,
            this.config,
            rt.companyId,
            cityId,
            { level: 1, stationType: 'through' },
            this.terrainMap
          );
          this.syncCityStationSummary(state, rt.companyId, cityId);
          return created.id;
        });
      } else {
        for (let i = 0; i < rt.cityIds.length; i++) {
          const cityId = rt.cityIds[i];
          const cur = findStationById(state, rt.stationIds[i]);
          if (!cur || cur.companyId !== rt.companyId || cur.cityId !== cityId) {
            const primary =
              findPrimaryStationInCity(state, rt.companyId, cityId) ??
              createStationNode(
                state,
                this.config,
                rt.companyId,
                cityId,
                { level: 1, stationType: 'through' },
                this.terrainMap
              );
            rt.stationIds[i] = primary.id;
            this.syncCityStationSummary(state, rt.companyId, cityId);
          }
        }
      }
    }

    // Recompute station angles from connected route/track geometry so terminus throats & through axes align
    if (nodes.length > 0) {
      this.recomputeStationAngles(state);
    }
  }

  private syncCityStationSummary(state: GameState, companyId: CompanyId, cityId: string): void {
    const company = state.companies[companyId];
    if (!company) return;
    const list = findStationsInCity(state, cityId, companyId);
    if (list.length === 0) return;
    const maxLevel = Math.max(...list.map((s) => s.level));
    const minBuilt = Math.min(...list.map((s) => s.builtMonth));
    company.stations[cityId] = { cityId, companyId, level: maxLevel, builtMonth: minBuilt };
  }

  getStationForTrackEndpoint(
    state: GameState,
    companyId: CompanyId,
    cityId: string,
    otherCityId: string
  ): DetailedStation | undefined {
    // Prefer a station used by a route actually running between cityId and otherCityId
    for (const rt of state.routes) {
      if (rt.companyId !== companyId || !rt.stationIds || rt.stationIds.length !== rt.cityIds.length) continue;
      for (let i = 0; i < rt.cityIds.length; i++) {
        const nextIdx = (i + 1) % rt.cityIds.length;
        const canWrap = rt.loop && i === rt.cityIds.length - 1;
        if (i === rt.cityIds.length - 1 && !canWrap) continue;
        const a = rt.cityIds[i];
        const b = rt.cityIds[nextIdx];
        if (a === cityId && b === otherCityId) {
          const st = findStationById(state, rt.stationIds[i]);
          if (st) return st;
        }
        if (b === cityId && a === otherCityId) {
          const st = findStationById(state, rt.stationIds[nextIdx]);
          if (st) return st;
        }
      }
    }
    return findPrimaryStationInCity(state, companyId, cityId);
  }

  getStationsInCity(state: GameState, cityId: string, companyId?: CompanyId): DetailedStation[] {
    return findStationsInCity(state, cityId, companyId);
  }

  getStationById(state: GameState, stationId: string | null | undefined): DetailedStation | undefined {
    return findStationById(state, stationId);
  }

  getPrimaryStationInCity(state: GameState, companyId: CompanyId, cityId: string): DetailedStation | undefined {
    return findPrimaryStationInCity(state, companyId, cityId);
  }

  getRoutesAtStation(state: GameState, stationId: string): Array<{ route: RouteState; stopIndices: number[] }> {
    const st = findStationById(state, stationId);
    if (!st) return [];
    const out: Array<{ route: RouteState; stopIndices: number[] }> = [];
    for (const rt of state.routes) {
      if (rt.companyId !== st.companyId) continue;
      const indices: number[] = [];
      for (let i = 0; i < rt.cityIds.length; i++) {
        const mappedId = rt.stationIds?.[i];
        if (mappedId === stationId) indices.push(i);
      }
      if (indices.length > 0) out.push({ route: rt, stopIndices: indices });
    }
    return out;
  }

  getNewStationCost(state: GameState, companyId: CompanyId, cityId: string, stationType: StationType = 'through'): number {
    const ops = this.config.balance.stationOps;
    const diff = getDifficultyConfig(this.config, state.difficulty);
    const existingCount = findStationsInCity(state, cityId, companyId).length;
    const base = ops.newStationBaseCost + existingCount * ops.newStationPerExistingCost;
    const typeMult = stationType === 'terminus' ? ops.terminusCostMult : 1.0;
    return Math.round(base * typeMult * diff.buildCostMult);
  }

  getStationTypeChangeCost(
    state: GameState,
    companyId: CompanyId,
    stationId: string,
    targetType: StationType
  ): number {
    const st = findStationById(state, stationId);
    if (!st || st.companyId !== companyId || st.stationType === targetType) return 0;
    const ops = this.config.balance.stationOps;
    const diff = getDifficultyConfig(this.config, state.difficulty);
    return Math.round((ops.typeChangeCostBase + st.level * ops.typeChangeCostPerLevel) * diff.buildCostMult);
  }

  getStationRelocateQuote(
    state: GameState,
    companyId: CompanyId,
    stationId: string,
    newOffsetX: number,
    newOffsetY: number
  ): StationRelocateQuote {
    const st = findStationById(state, stationId);
    if (!st || st.companyId !== companyId) {
      return {
        ok: false,
        reason: 'Station not found',
        baseCost: 0,
        levelCost: 0,
        distanceUnits: 0,
        distanceCost: 0,
        trackCount: 0,
        reconnectCost: 0,
        totalCost: 0,
        clampedOffsetX: 0,
        clampedOffsetY: 0,
      };
    }
    const ops = this.config.balance.stationOps;
    const diff = getDifficultyConfig(this.config, state.difficulty);
    const city = getCityById(this.config, st.cityId);
    const clamped = city
      ? snapOffsetToLand(city, newOffsetX, newOffsetY, this.terrainMap, ops.maxOffsetRadius)
      : clampStationOffset(newOffsetX, newOffsetY, ops.maxOffsetRadius);
    const distanceUnits = Math.hypot(clamped.x - st.offsetX, clamped.y - st.offsetY);
    if (distanceUnits < 1.5) {
      return {
        ok: false,
        reason: 'Pick a new location at least a short distance away',
        baseCost: 0,
        levelCost: 0,
        distanceUnits: 0,
        distanceCost: 0,
        trackCount: 0,
        reconnectCost: 0,
        totalCost: 0,
        clampedOffsetX: clamped.x,
        clampedOffsetY: clamped.y,
      };
    }
    // Count only tracks actually anchored to this specific station that must be realigned
    const trackCount = state.tracks.filter((t) => {
      if (t.companyId !== companyId) return false;
      if (t.cityA !== st.cityId && t.cityB !== st.cityId) return false;
      const otherId = t.cityA === st.cityId ? t.cityB : t.cityA;
      return this.getStationForTrackEndpoint(state, companyId, st.cityId, otherId)?.id === st.id;
    }).length;
    const baseCost = Math.round(ops.relocateBaseCost * diff.buildCostMult);
    const levelCost = Math.round(st.level * ops.relocateCostPerLevel * diff.buildCostMult);
    const distanceCost = Math.round(distanceUnits * ops.relocateCostPerUnit * diff.buildCostMult);
    const reconnectCost = Math.round(trackCount * ops.relocateCostPerTrack * diff.buildCostMult);
    const totalCost = baseCost + levelCost + distanceCost + reconnectCost;
    return {
      ok: true,
      baseCost,
      levelCost,
      distanceUnits: Math.round(distanceUnits * 10) / 10,
      distanceCost,
      trackCount,
      reconnectCost,
      totalCost,
      clampedOffsetX: clamped.x,
      clampedOffsetY: clamped.y,
    };
  }

  private getCompanyStationDemandMult(state: GameState, companyId: CompanyId, cityId: string): number {
    const stations = findStationsInCity(state, cityId, companyId);
    if (stations.length === 0) return 1.0;
    let bestBonus = 0;
    for (const st of stations) {
      const spec = this.config.balance.stationLevels.find((s) => s.level === st.level);
      bestBonus = Math.max(bestBonus, spec?.demandBonus ?? 0);
    }
    const extraStationBonus = Math.min(0.6, (stations.length - 1) * 0.16);
    return 1 + Math.min(1.5, bestBonus + extraStationBonus);
  }

  private rebuildCompanyCityTrackGeometry(state: GameState, companyId: CompanyId, cityId: string): void {
    const affected = state.tracks.filter(
      (t) => t.companyId === companyId && (t.cityA === cityId || t.cityB === cityId)
    );
    const touchedCities = new Set<string>([cityId]);
    for (const seg of affected) {
      touchedCities.add(seg.cityA);
      touchedCities.add(seg.cityB);
    }
    for (const cid of touchedCities) {
      this.recomputeStationAngles(state, companyId, cid);
    }

    const touchedIds = new Set<string>();
    for (const seg of affected) {
      const stA = this.getStationForTrackEndpoint(state, companyId, seg.cityA, seg.cityB);
      const stB = this.getStationForTrackEndpoint(state, companyId, seg.cityB, seg.cityA);
      if (stA && stB) {
        seg.waypoints = this.getStationWaypointsForLeg(stA, stB, 0);
      }
      touchedIds.add(seg.id);
    }

    // Smoothly re-project any train on affected tracks or parked at this city's stations (never stranded!)
    for (const tr of state.trains) {
      if (tr.companyId !== companyId) continue;
      if (tr.routeId) {
        const seg = state.tracks.find(
          (t) =>
            touchedIds.has(t.id) &&
            ((t.cityA === tr.currentCityId && t.cityB === tr.targetCityId) ||
              (t.cityA === tr.targetCityId && t.cityB === tr.currentCityId))
        );
        if (seg || tr.currentCityId === cityId || tr.targetCityId === cityId) {
          this.reprojectTrainToRouteLeg(state, tr, seg);
          continue;
        }
      }
      if (tr.currentCityId === cityId) {
        const st = findPrimaryStationInCity(state, companyId, cityId);
        if (st) {
          const pos = getStationWorldPos(this.config, st);
          tr.x = pos.x;
          tr.y = pos.y;
          tr.angle = st.angle;
        }
      }
    }
  }

  getTrackPreview(
    state: GameState,
    companyId: CompanyId,
    cityAId: string,
    cityBId: string,
    lineClass: LineClass = 'classic_160'
  ): (TerrainBreakdown & { allowed: boolean; blockReason?: string }) | null {
    if (cityAId === cityBId) return null;
    const a = getCityById(this.config, cityAId);
    const b = getCityById(this.config, cityBId);
    if (!a || !b) return null;
    if (getTrackBetween(state, companyId, cityAId, cityBId)) return null;

    const company = state.companies[companyId];
    const techFx = getResearchEffects(company, this.config);
    const diff = getDifficultyConfig(this.config, state.difficulty);
    const offsetMap: Record<CompanyId, number> = {
      player: 0,
      ironclad: -9,
      atlas: 9,
      emerald: 17,
    };

    const breakdown = evaluateTrackProposal(a, b, this.terrainMap, this.config, {
      era: company.eraReached,
      lineClass,
      techCostMult: techFx.trackCostMult,
      mountainSpeedBonus: techFx.mountainSpeedBonus,
      bridgeSpeedBonus: techFx.bridgeSpeedBonus,
      difficulty: diff,
      companyTrackOffset: offsetMap[companyId] ?? 0,
    });

    for (const endCity of [a, b]) {
      if (!this.isRegionUnlocked(state, companyId, endCity.continent)) {
        const reg = this.config.world.continents.find((c) => c.id === endCity.continent);
        return {
          ...breakdown,
          allowed: false,
          blockReason: `Unlock ${reg?.name ?? endCity.continent} in World → Regions first`,
        };
      }
    }

    if (lineClass === 'intercity_200' && !techFx.intercity200Unlock && company.eraReached < 2) {
      return {
        ...breakdown,
        allowed: false,
        blockReason: 'Research 200 km/h Corridor Upgrade (Tier 2) first',
      };
    }

    if (lineClass === 'lgv_320' && !techFx.lgv320Unlock && company.eraReached < 3) {
      return {
        ...breakdown,
        allowed: false,
        blockReason: 'Research LGV 320 High-Speed Track (Tier 3) first',
      };
    }

    if (lineClass === 'lgv_580' && !techFx.lgv580Unlock) {
      return {
        ...breakdown,
        allowed: false,
        blockReason: 'Research 31 kV High-Tension Catenary (580 LGV) first',
      };
    }

    if (lineClass === 'mgv_620' && !techFx.mgv620Unlock) {
      return {
        ...breakdown,
        allowed: false,
        blockReason: 'Research Superconducting Maglev Guideway (620 MGV) first',
      };
    }

    const eraCfg = getEraConfig(this.config, company.eraReached);
    const maxKm = Math.min(eraCfg.maxTrackKm + techFx.maxTrackRangeBonus, this.config.balance.maxIntercontinentalKm);
    if (breakdown.distanceKm > maxKm) {
      return {
        ...breakdown,
        allowed: false,
        blockReason: `Exceeds line span (${maxKm} km)`,
      };
    }

    if (breakdown.hasSeaCrossing && !techFx.seaTunnelUnlock) {
      const isChunnel =
        a.continent === 'south_england' ||
        b.continent === 'south_england' ||
        a.continent === 'uk_midlands_north' ||
        b.continent === 'uk_midlands_north';
      return {
        ...breakdown,
        allowed: false,
        blockReason: isChunnel
          ? 'Cross-Channel line requires Channel Tunnel Link research'
          : 'Corsica link requires Mediterranean Tunnel / Ferry research',
      };
    }

    return { ...breakdown, allowed: true };
  }

  getNetWorth(state: GameState, companyId: CompanyId): number {
    return computeNetWorth(state, companyId, this.config);
  }

  getObjectiveProgress(
    state: GameState,
    obj: CampaignObjective,
    companyId: CompanyId = 'player'
  ): { current: number; target: number; done: boolean } {
    const c = state.companies[companyId];
    let current = 0;
    switch (obj.type) {
      case 'tracks_built':
        current = c.stats.tracksBuilt;
        break;
      case 'lgv_built':
        current = state.tracks.filter(
          (t) =>
            t.companyId === companyId &&
            (t.lineClass === 'lgv_320' || t.lineClass === 'lgv_580' || t.lineClass === 'mgv_620')
        ).length;
        break;
      case 'trains_owned':
        current = state.trains.filter((t) => t.companyId === companyId).length;
        break;
      case 'passengers_carried':
        current = Math.floor(c.stats.totalPassengers);
        break;
      case 'cumulative_profit':
        current = Math.floor(c.stats.cumulativeProfit);
        break;
      case 'bridges_or_tunnels':
        current = c.stats.bridgesBuilt + c.stats.tunnelsBuilt + c.stats.seaCrossingsBuilt;
        break;
      case 'cities_connected':
        current = getCompanyConnectedCities(state, companyId).length;
        break;
      case 'station_level':
        current = Math.max(0, ...Object.values(c.stations).map((s) => s.level));
        break;
      case 'techs_researched':
        current = c.unlockedTechs.length;
        break;
      case 'materials_traded':
        current = Math.floor(c.stats.materialsTraded);
        break;
      case 'staff_hired':
        current = getStaffCountTotal(c);
        break;
      case 'contracts_completed':
        current = c.stats.contractsCompleted;
        break;
      case 'net_worth':
        current = this.getNetWorth(state, companyId);
        break;
      case 'era_train_owned':
        current = state.trains.some((t) => {
          if (t.companyId !== companyId) return false;
          const cfg = getTrainConfig(this.config, t.modelId);
          return cfg ? cfg.era >= (obj.era ?? 3) : false;
        })
          ? 1
          : 0;
        break;
      case 'continents_connected':
        current = getCompanyConnectedContinents(state, companyId, this.config).length;
        break;
      case 'contested_route_share': {
        const playerRoutes = state.routes.filter((r) => r.companyId === companyId && r.active);
        for (const pr of playerRoutes) {
          const rivals = state.routes.filter(
            (rr) => rr.companyId !== companyId && rr.active && rr.cityIds.some((id) => pr.cityIds.includes(id))
          );
          if (rivals.length > 0) {
            const rivalRev = rivals.reduce((s, r) => s + r.monthlyRevenue, 0);
            const share = pr.monthlyRevenue / Math.max(1, pr.monthlyRevenue + rivalRev);
            current = Math.max(current, Math.round(share * 100));
          }
        }
        break;
      }
    }
    return { current, target: obj.target, done: current >= obj.target };
  }

  getAchievementValue(state: GameState, ach: AchievementConfig): number {
    const c = state.companies.player;
    switch (ach.metric) {
      case 'tracks_built': return c.stats.tracksBuilt;
      case 'lgv_built': return state.tracks.filter((t) => t.companyId === 'player' && (t.lineClass === 'lgv_320' || t.lineClass === 'lgv_580' || t.lineClass === 'mgv_620')).length;
      case 'cities_connected': return getCompanyConnectedCities(state, 'player').length;
      case 'passengers_carried': return Math.floor(c.stats.totalPassengers);
      case 'cumulative_profit': return Math.floor(c.stats.cumulativeProfit);
      case 'net_worth': return this.getNetWorth(state, 'player');
      case 'bridges_built': return c.stats.bridgesBuilt;
      case 'tunnels_built': return c.stats.tunnelsBuilt;
      case 'sea_crossings': return c.stats.seaCrossingsBuilt;
      case 'station_max_level': return Math.max(0, ...Object.values(c.stations).map((s) => s.level));
      case 'techs_researched': return c.unlockedTechs.length;
      case 'materials_traded': return Math.floor(c.stats.materialsTraded);
      case 'market_profit': return Math.floor(c.stats.marketProfit);
      case 'contracts_completed': return c.stats.contractsCompleted;
      case 'staff_hired': return getStaffCountTotal(c);
      case 'trains_owned': return state.trains.filter((t) => t.companyId === 'player').length;
      case 'era_reached': return c.eraReached;
      case 'continents_connected': return getCompanyConnectedContinents(state, 'player', this.config).length;
      case 'debt_recovered': return Math.round(c.stats.maxDebtRecovered);
      case 'debt_free_net_worth': return c.loans.length === 0 ? this.getNetWorth(state, 'player') : 0;
      case 'campaign_chapter': return state.currentChapterIndex;
      case 'campaign_complete': return state.campaignComplete ? 1 : 0;
      case 'breakdowns_repaired': return c.stats.breakdownsRepaired;
      case 'festival_served': return c.stats.festivalsServed;
      case 'storms_weathered': return c.stats.stormsWeathered;
      case 'routes_active': return state.routes.filter((r) => r.companyId === 'player' && r.active).length;
      case 'longest_route_km': return Math.round(c.stats.longestRouteKm);
      case 'rival_share_lead': {
        const pNet = this.getNetWorth(state, 'player');
        const maxRival = Math.max(
          this.getNetWorth(state, 'ironclad'),
          this.getNetWorth(state, 'atlas'),
          this.getNetWorth(state, 'emerald')
        );
        return pNet > maxRival && state.monthIndex >= 3 ? 1 : 0;
      }
      case 'speed_4x_profit': return c.stats.achieved4xProfit ? 1 : 0;
    }
  }

  // -------------------------------------------------------------------------
  // Player & AI Commands
  // -------------------------------------------------------------------------

  buyMaterial(state: GameState, companyId: CompanyId, materialId: MaterialId, qty: number): ActionResult {
    const amount = Math.floor(qty);
    if (amount <= 0) return { ok: false, reason: 'Invalid quantity' };
    const company = state.companies[companyId];
    const spaceLeft = company.warehouseCapacity - getTotalStoredMaterials(company);
    if (amount > spaceLeft) return { ok: false, reason: `Warehouse full (${spaceLeft} free)` };
    const cost = Math.round(state.market.prices[materialId] * amount);
    if (company.cash < cost) return { ok: false, reason: `Need $${cost.toLocaleString()}` };
    company.cash -= cost;
    company.materials[materialId] = (company.materials[materialId] ?? 0) + amount;
    company.stats.materialsTraded += amount;
    if (companyId === 'player') {
      this.emit(state, { type: 'build_station', label: `Bought ${amount} ${materialId}`, soundCue: 'click' });
      if (state.tutorialStep === 0) state.tutorialStep = 1;
    }
    return { ok: true };
  }

  sellMaterial(state: GameState, companyId: CompanyId, materialId: MaterialId, qty: number): ActionResult {
    const amount = Math.floor(qty);
    const company = state.companies[companyId];
    const owned = company.materials[materialId] ?? 0;
    if (amount <= 0 || amount > owned) return { ok: false, reason: 'Insufficient stock' };
    const unitSell = state.market.prices[materialId] * this.config.balance.sellSpread;
    const revenue = Math.round(unitSell * amount);
    const matCfg = this.config.materials.find((m) => m.id === materialId);
    const estProfit = Math.max(0, (unitSell - (matCfg?.basePrice ?? unitSell)) * amount);
    company.materials[materialId] = owned - amount;
    company.cash += revenue;
    company.stats.materialsTraded += amount;
    company.stats.marketProfit += Math.round(estProfit);
    if (companyId === 'player') {
      this.emit(state, { type: 'fare_popup', amount: revenue, label: `Sold ${amount} ${materialId}`, soundCue: 'coin' });
    }
    return { ok: true };
  }

  buildTrack(
    state: GameState,
    companyId: CompanyId,
    cityAId: string,
    cityBId: string,
    lineClass: LineClass = 'classic_160'
  ): ActionResult {
    const preview = this.getTrackPreview(state, companyId, cityAId, cityBId, lineClass);
    if (!preview) return { ok: false, reason: 'Track already exists or invalid cities' };
    if (!preview.allowed) return { ok: false, reason: preview.blockReason ?? 'Cannot build here' };

    const company = state.companies[companyId];
    let autoMatCost = 0;
    const shortages: Partial<Record<MaterialId, number>> = {};
    for (const mat of MATERIAL_IDS) {
      const need = preview.materials[mat] ?? 0;
      const have = company.materials[mat] ?? 0;
      if (need > have) {
        shortages[mat] = need - have;
        autoMatCost += (need - have) * state.market.prices[mat];
      }
    }

    const totalCash = preview.cashCost + (company.autoBuyShortage ? autoMatCost : 0);
    if (Object.keys(shortages).length > 0 && !company.autoBuyShortage) {
      const list = Object.entries(shortages).map(([k, v]) => `${v} ${k}`).join(', ');
      return { ok: false, reason: `Missing materials: ${list}` };
    }
    if (company.cash < totalCash) return { ok: false, reason: `Need $${totalCash.toLocaleString()}` };

    company.cash -= totalCash;
    for (const mat of MATERIAL_IDS) {
      const need = preview.materials[mat] ?? 0;
      company.materials[mat] = Math.max(0, (company.materials[mat] ?? 0) - need);
      if (shortages[mat]) company.stats.materialsTraded += shortages[mat]!;
    }

    const segId = `trk_${state.nextEntityId++}`;
    state.tracks.push({
      id: segId,
      companyId,
      cityA: cityAId,
      cityB: cityBId,
      distanceKm: preview.distanceKm,
      lineClass: preview.lineClass,
      speedLimitKmh: preview.speedLimitKmh,
      ratios: preview.ratios,
      structureType: preview.structureType,
      hasBridge: preview.hasBridge,
      hasTunnel: preview.hasTunnel,
      hasSeaCrossing: preview.hasSeaCrossing,
      waypoints: preview.waypoints,
      avgSpeedMult: preview.avgSpeedMult,
      condition: 100,
      electrified: preview.lineClass !== 'nonelec_120',
      builtMonth: state.monthIndex,
      buildCost: preview.cashCost,
      monthlyPassengers: 0,
      monthlyRevenue: 0,
    });

    for (const cid of [cityAId, cityBId]) {
      if (!company.stations[cid]) {
        company.stations[cid] = { cityId: cid, companyId, level: 1, builtMonth: state.monthIndex };
      }
      if (findStationsInCity(state, cid, companyId).length === 0) {
        createStationNode(
          state,
          this.config,
          companyId,
          cid,
          {
            level: company.stations[cid].level,
            stationType: 'through',
            builtMonth: state.monthIndex,
          },
          this.terrainMap
        );
      }
      this.syncCityStationSummary(state, companyId, cid);
    }
    this.rebuildCompanyCityTrackGeometry(state, companyId, cityAId);
    this.rebuildCompanyCityTrackGeometry(state, companyId, cityBId);

    this.seedWaitingPassengers(state, cityAId, cityBId, 110);
    this.seedWaitingPassengers(state, cityBId, cityAId, 100);

    company.stats.tracksBuilt++;
    if (lineClass === 'lgv_320' || lineClass === 'lgv_580' || lineClass === 'mgv_620') company.stats.lgvSegmentsBuilt++;
    if (preview.hasBridge && !preview.hasSeaCrossing) company.stats.bridgesBuilt++;
    if (preview.hasTunnel) company.stats.tunnelsBuilt++;
    if (preview.hasSeaCrossing) company.stats.seaCrossingsBuilt++;

    if (companyId === 'player') {
      this.checkContractOnBuild(state, cityAId, cityBId, preview.hasBridge || preview.hasSeaCrossing);
      const mid = preview.waypoints[Math.floor(preview.waypoints.length / 2)];
      const aName = getCityById(this.config, cityAId)?.name ?? cityAId;
      const bName = getCityById(this.config, cityBId)?.name ?? cityBId;
      const spec = this.config.balance.lineClasses[lineClass];
      this.notify(
        state,
        `Built ${spec.shortName} (${preview.speedLimitKmh} km/h): ${aName} – ${bName} (${preview.distanceKm} km).`,
        'good'
      );
      this.emit(state, {
        type: 'build_track',
        x: mid.x,
        y: mid.y,
        label: `${aName}–${bName} (${preview.speedLimitKmh})`,
        companyId,
        soundCue: 'build',
      });
      if (state.tutorialStep === 0 || state.tutorialStep === 1) state.tutorialStep = 2;
    }

    return { ok: true, id: segId };
  }

  /** Upgrade an existing track segment (120 → 160 → 200 → 320 → 580 → 620 MGV) by paying the cost difference. */
  upgradeTrackLineClass(
    state: GameState,
    companyId: CompanyId,
    trackId: string,
    targetClass: LineClass
  ): ActionResult {
    const seg = state.tracks.find((t) => t.id === trackId && t.companyId === companyId);
    if (!seg) return { ok: false, reason: 'Track not found' };
    const company = state.companies[companyId];
    const techFx = getResearchEffects(company, this.config);
    const curSpec = this.config.balance.lineClasses[seg.lineClass];
    const tgtSpec = this.config.balance.lineClasses[targetClass];
    if (tgtSpec.speedLimitKmh <= curSpec.speedLimitKmh) {
      return { ok: false, reason: 'Line already meets or exceeds this speed limit' };
    }
    if (targetClass === 'intercity_200' && !techFx.intercity200Unlock && company.eraReached < 2) {
      return { ok: false, reason: 'Requires 200 km/h Corridor Upgrade research' };
    }
    if (targetClass === 'lgv_320' && !techFx.lgv320Unlock && company.eraReached < 3) {
      return { ok: false, reason: 'Requires LGV 320 High-Speed research' };
    }
    if (targetClass === 'lgv_580' && !techFx.lgv580Unlock) {
      return { ok: false, reason: 'Requires 31 kV High-Tension Catenary (580 LGV) research' };
    }
    if (targetClass === 'mgv_620' && !techFx.mgv620Unlock) {
      return { ok: false, reason: 'Requires Superconducting Maglev Guideway (620 MGV) research' };
    }
    const cost = this.getTrackUpgradeCost(state, companyId, trackId, targetClass);
    if (company.cash < cost) return { ok: false, reason: `Need $${cost.toLocaleString()}` };

    // Before converting to 620 MGV, move any affected non-maglev trains safely into storage (depot) without deleting them!
    let displacedCount = 0;
    if (targetClass === 'mgv_620') {
      const impact = this.getMgvUpgradeImpact(state, companyId, trackId);
      const cityAObj = getCityById(this.config, seg.cityA);
      for (const info of impact.trains) {
        const tr = state.trains.find((t) => t.id === info.id && t.companyId === companyId);
        if (!tr) continue;
        tr.routeId = null;
        tr.speedKmh = 0;
        tr.targetSpeedKmh = 0;
        tr.motionPhase = 'depot';
        tr.segmentProgress = 0;
        tr.passengers = [];
        tr.passengerCount = 0;
        tr.distanceRemainingKm = 0;
        tr.etaGameMinutes = 0;
        tr.currentCityId = seg.cityA;
        tr.targetCityId = seg.cityA;
        if (cityAObj) {
          tr.x = cityAObj.x;
          tr.y = cityAObj.y;
        }
        displacedCount++;
      }
    }

    company.cash -= cost;
    seg.lineClass = targetClass;
    seg.speedLimitKmh = tgtSpec.speedLimitKmh;
    seg.electrified = targetClass !== 'nonelec_120';
    seg.buildCost += cost;
    if (targetClass === 'lgv_320' || targetClass === 'lgv_580' || targetClass === 'mgv_620') {
      company.stats.lgvSegmentsBuilt++;
    }

    if (companyId === 'player') {
      const aName = getCityById(this.config, seg.cityA)?.name ?? seg.cityA;
      const bName = getCityById(this.config, seg.cityB)?.name ?? seg.cityB;
      const extra = displacedCount > 0 ? ` (${displacedCount} train${displacedCount === 1 ? '' : 's'} moved to storage)` : '';
      this.notify(state, `Upgraded ${aName}–${bName} to ${tgtSpec.name} (${tgtSpec.speedLimitKmh} km/h)!${extra}`, 'good');
      const mid = seg.waypoints[Math.floor(seg.waypoints.length / 2)];
      this.emit(state, { type: 'build_station', x: mid.x, y: mid.y, label: `${tgtSpec.speedLimitKmh} km/h!`, soundCue: 'upgrade' });
    }
    return { ok: true };
  }

  buildStation(
    state: GameState,
    companyId: CompanyId,
    cityId: string,
    opts: { name?: string; stationType?: StationType; offsetX?: number; offsetY?: number } = {}
  ): ActionResult {
    const city = getCityById(this.config, cityId);
    if (!city) return { ok: false, reason: 'City not found' };
    if (!this.isRegionUnlocked(state, companyId, city.continent)) {
      return { ok: false, reason: 'Unlock this region first' };
    }
    const existing = findStationsInCity(state, cityId, companyId);
    const maxStations = this.config.balance.stationOps.maxStationsPerCityPerCompany;
    if (existing.length >= maxStations) {
      return { ok: false, reason: `Maximum ${maxStations} stations per company in ${city.name}` };
    }
    const stationType: StationType = opts.stationType === 'terminus' ? 'terminus' : 'through';
    const cost = this.getNewStationCost(state, companyId, cityId, stationType);
    const company = state.companies[companyId];
    if (company.cash < cost) return { ok: false, reason: `Need $${cost.toLocaleString()}` };

    company.cash -= cost;
    const node = createStationNode(
      state,
      this.config,
      companyId,
      cityId,
      {
        name: opts.name,
        stationType,
        level: 1,
        offsetX: opts.offsetX,
        offsetY: opts.offsetY,
        builtMonth: state.monthIndex,
      },
      this.terrainMap
    );
    this.syncCityStationSummary(state, companyId, cityId);
    const pos = getStationWorldPos(this.config, node);
    if (companyId === 'player') {
      const typeLabel = stationType === 'terminus' ? 'Terminus' : 'Through';
      this.notify(
        state,
        `Opened ${node.name} (${typeLabel}, ${node.platforms} platforms) in ${city.name} for $${cost.toLocaleString()}.`,
        'good'
      );
      this.emit(state, {
        type: 'build_station',
        x: pos.x,
        y: pos.y,
        label: `New: ${node.name}`,
        companyId,
        soundCue: 'build',
      });
    }
    return { ok: true, id: node.id };
  }

  upgradeDetailedStation(state: GameState, companyId: CompanyId, stationId: string): ActionResult {
    this.ensureStationsInitialized(state);
    const company = state.companies[companyId];
    const st = findStationById(state, stationId);
    if (!st || st.companyId !== companyId) return { ok: false, reason: 'Station not found' };
    if (st.level >= 5) return { ok: false, reason: 'Already max level (5)' };
    const nextSpec = this.config.balance.stationLevels.find((s) => s.level === st.level + 1);
    if (!nextSpec) return { ok: false, reason: 'Unavailable upgrade' };
    if (company.cash < nextSpec.upgradeCost) return { ok: false, reason: `Need $${nextSpec.upgradeCost.toLocaleString()}` };
    company.cash -= nextSpec.upgradeCost;
    st.level += 1;
    st.platforms = nextSpec.platforms;
    this.syncCityStationSummary(state, companyId, st.cityId);
    this.rebuildCompanyCityTrackGeometry(state, companyId, st.cityId);
    const pos = getStationWorldPos(this.config, st);
    if (companyId === 'player') {
      this.notify(
        state,
        `${st.name} upgraded to ${nextSpec.name} (Lv.${st.level}, ${st.platforms} platforms).`,
        'good'
      );
      this.emit(state, {
        type: 'build_station',
        x: pos.x,
        y: pos.y,
        label: `Lv.${st.level} · ${st.platforms}P`,
        companyId,
        soundCue: 'upgrade',
      });
    }
    return { ok: true, id: st.id };
  }

  upgradeStation(state: GameState, companyId: CompanyId, cityId: string): ActionResult {
    this.ensureStationsInitialized(state);
    const primary = findPrimaryStationInCity(state, companyId, cityId);
    if (!primary) return { ok: false, reason: 'No station in this city yet' };
    return this.upgradeDetailedStation(state, companyId, primary.id);
  }

  changeStationType(
    state: GameState,
    companyId: CompanyId,
    stationId: string,
    targetType: StationType
  ): ActionResult {
    this.ensureStationsInitialized(state);
    const st = findStationById(state, stationId);
    if (!st || st.companyId !== companyId) return { ok: false, reason: 'Station not found' };
    if (st.stationType === targetType) return { ok: false, reason: `Station is already a ${targetType}` };
    const cost = this.getStationTypeChangeCost(state, companyId, stationId, targetType);
    const company = state.companies[companyId];
    if (company.cash < cost) return { ok: false, reason: `Need $${cost.toLocaleString()}` };
    company.cash -= cost;
    st.stationType = targetType;
    this.rebuildCompanyCityTrackGeometry(state, companyId, st.cityId);
    const pos = getStationWorldPos(this.config, st);
    if (companyId === 'player') {
      const lbl = targetType === 'terminus' ? 'Terminus (trains reverse)' : 'Through (trains continue)';
      this.notify(state, `Converted ${st.name} to ${lbl} for $${cost.toLocaleString()}.`, 'good');
      this.emit(state, {
        type: 'build_station',
        x: pos.x,
        y: pos.y,
        label: targetType === 'terminus' ? 'Terminus' : 'Through',
        companyId,
        soundCue: 'upgrade',
      });
    }
    return { ok: true, id: st.id };
  }

  relocateStation(
    state: GameState,
    companyId: CompanyId,
    stationId: string,
    newOffsetX: number,
    newOffsetY: number
  ): ActionResult {
    this.ensureStationsInitialized(state);
    const quote = this.getStationRelocateQuote(state, companyId, stationId, newOffsetX, newOffsetY);
    if (!quote.ok) return { ok: false, reason: quote.reason ?? 'Cannot relocate station' };
    const st = findStationById(state, stationId)!;
    const company = state.companies[companyId];
    if (company.cash < quote.totalCost) return { ok: false, reason: `Need $${quote.totalCost.toLocaleString()}` };

    company.cash -= quote.totalCost;
    st.offsetX = quote.clampedOffsetX;
    st.offsetY = quote.clampedOffsetY;
    st.relocatedCount = (st.relocatedCount ?? 0) + 1;
    this.rebuildCompanyCityTrackGeometry(state, companyId, st.cityId);

    const pos = getStationWorldPos(this.config, st);
    if (companyId === 'player') {
      this.notify(
        state,
        `Relocated ${st.name} (Lv.${st.level}, ${quote.trackCount} track${quote.trackCount === 1 ? '' : 's'} reconnected) for $${quote.totalCost.toLocaleString()}.`,
        'good'
      );
      this.emit(state, {
        type: 'build_station',
        x: pos.x,
        y: pos.y,
        label: `Relocated ${st.name}`,
        companyId,
        soundCue: 'upgrade',
      });
    }
    return { ok: true, id: st.id };
  }

  moveRouteToStation(
    state: GameState,
    companyId: CompanyId,
    routeId: string,
    stopIndex: number,
    targetStationId: string
  ): ActionResult {
    this.ensureStationsInitialized(state);
    const route = state.routes.find((r) => r.id === routeId && r.companyId === companyId);
    if (!route) return { ok: false, reason: 'Route not found' };
    if (stopIndex < 0 || stopIndex >= route.cityIds.length) return { ok: false, reason: 'Invalid route stop' };
    const target = findStationById(state, targetStationId);
    if (!target || target.companyId !== companyId) return { ok: false, reason: 'Target station not found' };
    if (target.cityId !== route.cityIds[stopIndex]) {
      return { ok: false, reason: 'Destination station must be in the same city' };
    }
    if (!route.stationIds) route.stationIds = [];
    route.stationIds[stopIndex] = target.id;
    this.rebuildCompanyCityTrackGeometry(state, companyId, target.cityId);

    // Move parked trains waiting at this stop to the new station seamlessly
    const pos = getStationWorldPos(this.config, target);
    for (const tr of state.trains) {
      if (tr.routeId === route.id && tr.stopIndex === stopIndex && tr.segmentProgress < 0.02) {
        tr.x = pos.x;
        tr.y = pos.y;
        tr.angle = target.angle;
      }
    }
    if (companyId === 'player') {
      this.notify(state, `Moved ${route.name} to ${target.name}.`, 'info');
    }
    return { ok: true, id: target.id };
  }

  addRouteToStation(
    state: GameState,
    companyId: CompanyId,
    stationId: string,
    routeId: string,
    insertMode: 'auto' | 'prepend' | 'append' = 'auto'
  ): ActionResult {
    this.ensureStationsInitialized(state);
    const st = findStationById(state, stationId);
    if (!st || st.companyId !== companyId) return { ok: false, reason: 'Station not found' };
    const route = state.routes.find((r) => r.id === routeId && r.companyId === companyId);
    if (!route) return { ok: false, reason: 'Route not found' };
    if (!Array.isArray(route.stationIds)) {
      route.stationIds = route.cityIds.map((cid) => findPrimaryStationInCity(state, companyId, cid)?.id ?? '');
    }

    // If route already stops in this city, seamlessly move it to this station!
    const existingStopIdx = route.cityIds.indexOf(st.cityId);
    if (existingStopIdx >= 0) {
      if (route.stationIds[existingStopIdx] === st.id) {
        return { ok: false, reason: `${route.name} already stops at ${st.name}` };
      }
      return this.moveRouteToStation(state, companyId, route.id, existingStopIdx, st.id);
    }

    const firstCity = route.cityIds[0];
    const lastCity = route.cityIds[route.cityIds.length - 1];
    const canAppend = Boolean(getTrackBetween(state, companyId, lastCity, st.cityId));
    const canPrepend = Boolean(getTrackBetween(state, companyId, st.cityId, firstCity));

    let chosen: 'append' | 'prepend' | null = null;
    if (insertMode === 'append' && canAppend) chosen = 'append';
    else if (insertMode === 'prepend' && canPrepend) chosen = 'prepend';
    else if (insertMode === 'auto') {
      if (canAppend) chosen = 'append';
      else if (canPrepend) chosen = 'prepend';
    }
    if (!chosen) {
      const cityName = getCityById(this.config, st.cityId)?.name ?? st.cityId;
      return { ok: false, reason: `Build a track connecting ${cityName} to an end of ${route.name} first` };
    }

    const candidateCities =
      chosen === 'append' ? [...route.cityIds, st.cityId] : [st.cityId, ...route.cityIds];
    const candidateLoop = route.loop && chosen === 'append'
      ? Boolean(getTrackBetween(state, companyId, st.cityId, candidateCities[0]))
      : route.loop && chosen === 'prepend'
      ? Boolean(getTrackBetween(state, companyId, candidateCities[candidateCities.length - 1], st.cityId))
      : route.loop;

    // Validate compatibility for every assigned train so none become stranded!
    const assignedTrains = state.trains.filter((t) => t.routeId === route.id && t.companyId === companyId);
    for (const tr of assignedTrains) {
      const compat = this.checkTrainRouteCompatibility(state, companyId, tr.modelId, candidateCities, candidateLoop);
      if (!compat.ok) {
        return { ok: false, reason: `${tr.name}: ${compat.reason ?? 'incompatible with new track leg'}` };
      }
    }

    if (chosen === 'append') {
      route.cityIds.push(st.cityId);
      route.stationIds.push(st.id);
    } else {
      route.cityIds.unshift(st.cityId);
      route.stationIds.unshift(st.id);
      for (const tr of assignedTrains) tr.stopIndex += 1;
    }
    route.loop = candidateLoop;
    this.rebuildCompanyCityTrackGeometry(state, companyId, st.cityId);
    if (companyId === 'player') {
      this.notify(state, `Added ${route.name} to ${st.name}.`, 'good');
    }
    return { ok: true, id: route.id, note: chosen };
  }

  removeRouteFromStation(
    state: GameState,
    companyId: CompanyId,
    stationId: string,
    routeId: string
  ): ActionResult {
    this.ensureStationsInitialized(state);
    const st = findStationById(state, stationId);
    if (!st || st.companyId !== companyId) return { ok: false, reason: 'Station not found' };
    const routeIdx = state.routes.findIndex((r) => r.id === routeId && r.companyId === companyId);
    if (routeIdx === -1) return { ok: false, reason: 'Route not found' };
    const route = state.routes[routeIdx];
    const stopIdx = (route.stationIds ?? []).indexOf(stationId);
    if (stopIdx === -1) return { ok: false, reason: 'Route does not stop at this station' };

    const assignedTrains = state.trains.filter((t) => t.routeId === route.id && t.companyId === companyId);
    const siblingStations = findStationsInCity(state, st.cityId, companyId).filter((s) => s.id !== st.id);

    // Case 1: If route has >= 3 stops and removing this stop keeps remaining stops track-connected, drop the stop cleanly
    if (route.cityIds.length >= 3) {
      const nextCities = route.cityIds.filter((_, i) => i !== stopIdx);
      const nextStations = (route.stationIds ?? []).filter((_, i) => i !== stopIdx);
      let connectedOk = true;
      for (let i = 0; i < nextCities.length - 1; i++) {
        if (!getTrackBetween(state, companyId, nextCities[i], nextCities[i + 1])) {
          connectedOk = false;
          break;
        }
      }
      if (connectedOk) {
        const nextLoop =
          route.loop &&
          nextCities.length >= 3 &&
          Boolean(getTrackBetween(state, companyId, nextCities[nextCities.length - 1], nextCities[0]));
        route.cityIds = nextCities;
        route.stationIds = nextStations;
        route.loop = nextLoop;

        // Re-anchor any train affected by the removed stop so none are deleted or stranded
        for (const tr of assignedTrains) {
          if (tr.stopIndex === stopIdx || tr.currentCityId === st.cityId || tr.targetCityId === st.cityId) {
            const safeIdx = Math.min(Math.max(0, stopIdx === 0 ? 0 : stopIdx - 1), nextCities.length - 1);
            tr.stopIndex = safeIdx;
            tr.direction = safeIdx >= nextCities.length - 1 ? -1 : 1;
            const nextStep = getNextStopIndex(nextCities.length, tr.stopIndex, tr.direction, route.loop);
            tr.currentCityId = nextCities[safeIdx];
            tr.targetCityId = nextCities[nextStep.nextIndex] ?? nextCities[safeIdx];
            tr.segmentProgress = 0;
            tr.speedKmh = 0;
            tr.motionPhase = 'stopped';
            tr.dwellTimer = 0.6;
            const anchorSt = findStationById(state, nextStations[safeIdx]);
            if (anchorSt) {
              const p = getStationWorldPos(this.config, anchorSt);
              tr.x = p.x;
              tr.y = p.y;
            }
          } else if (tr.stopIndex > stopIdx) {
            tr.stopIndex -= 1;
          }
          // Safely disembark/reassign onboard passengers whose destination was removed
          tr.passengers = tr.passengers.filter((g) => nextCities.includes(g.destinationId));
          tr.passengerCount = tr.passengers.reduce((s, g) => s + g.count, 0);
        }
        this.rebuildCompanyCityTrackGeometry(state, companyId, st.cityId);
        const note = `Removed stop at ${st.name} from ${route.name} (${assignedTrains.length} train${assignedTrains.length === 1 ? '' : 's'} kept running).`;
        if (companyId === 'player') this.notify(state, note, 'info');
        return { ok: true, id: route.id, note };
      }
    }

    // Case 2: Route cannot shrink (only 2 stops or disconnecting middle stop). If another station exists in the city, reroute there!
    if (siblingStations.length > 0) {
      const target = siblingStations[0];
      const moveRes = this.moveRouteToStation(state, companyId, route.id, stopIdx, target.id);
      if (moveRes.ok) {
        return {
          ok: true,
          id: target.id,
          note: `Moved ${route.name} to ${target.name} to keep trains running.`,
        };
      }
    }

    // Case 3: No sibling station & cannot shrink -> park all trains safely in depot storage and remove the route (NEVER delete trains!)
    const pos = getStationWorldPos(this.config, st);
    for (const tr of assignedTrains) {
      tr.routeId = null;
      tr.speedKmh = 0;
      tr.targetSpeedKmh = 0;
      tr.motionPhase = 'depot';
      tr.segmentProgress = 0;
      tr.passengers = [];
      tr.passengerCount = 0;
      tr.distanceRemainingKm = 0;
      tr.etaGameMinutes = 0;
      tr.currentCityId = st.cityId;
      tr.targetCityId = st.cityId;
      tr.x = pos.x;
      tr.y = pos.y;
    }
    state.routes.splice(routeIdx, 1);
    const note =
      assignedTrains.length > 0
        ? `Removed ${route.name}; ${assignedTrains.length} train${assignedTrains.length === 1 ? '' : 's'} parked safely in storage at ${st.name}.`
        : `Removed ${route.name} from ${st.name}.`;
    if (companyId === 'player') this.notify(state, note, 'warn');
    return { ok: true, note };
  }

  buyTrain(state: GameState, companyId: CompanyId, modelId: string, homeCityId: string): ActionResult {
    const model = getTrainConfig(this.config, modelId);
    if (!model) return { ok: false, reason: 'Unknown train model' };
    const company = state.companies[companyId];
    if (model.era > company.eraReached) {
      return { ok: false, reason: `Unlocks in Tier ${model.era} (${model.tierLabel})` };
    }
    if (model.unlockTechId && !company.unlockedTechs.includes(model.unlockTechId)) {
      const tech = getResearchConfig(this.config, model.unlockTechId);
      return { ok: false, reason: `Requires ${tech?.name ?? model.unlockTechId}` };
    }

    let autoMatCost = 0;
    const missingMats: Partial<Record<MaterialId, number>> = {};
    for (const [m, amt] of Object.entries(model.materials)) {
      const mat = m as MaterialId;
      const need = amt ?? 0;
      const have = company.materials[mat] ?? 0;
      if (need > have) {
        missingMats[mat] = need - have;
        autoMatCost += (need - have) * state.market.prices[mat];
      }
    }
    if (Object.keys(missingMats).length > 0 && !company.autoBuyShortage) {
      return { ok: false, reason: 'Missing required materials for rolling stock' };
    }
    const totalCost = model.cost + (company.autoBuyShortage ? autoMatCost : 0);
    if (company.cash < totalCost) return { ok: false, reason: `Need $${totalCost.toLocaleString()}` };

    const connected = getCompanyConnectedCities(state, companyId);
    const spawnCityId = connected.includes(homeCityId) ? homeCityId : connected[0];
    const spawnCity = getCityById(this.config, spawnCityId);
    if (!spawnCity) return { ok: false, reason: 'No connected station to deploy train' };

    company.cash -= totalCost;
    for (const [m, amt] of Object.entries(model.materials)) {
      const mat = m as MaterialId;
      company.materials[mat] = Math.max(0, (company.materials[mat] ?? 0) - (amt ?? 0));
    }

    const trId = `tr_${state.nextEntityId++}`;
    const num = state.trains.filter((t) => t.companyId === companyId).length + 1;
    state.trains.push({
      id: trId,
      companyId,
      modelId: model.id,
      name: `${model.name} #${num}`,
      routeId: null,
      stopIndex: 0,
      direction: 1,
      segmentProgress: 0,
      currentCityId: spawnCity.id,
      targetCityId: spawnCity.id,
      speedKmh: 0,
      lineSpeedLimitKmh: 160,
      targetSpeedKmh: 0,
      motionPhase: 'depot',
      distanceRemainingKm: 0,
      etaGameMinutes: 0,
      x: spawnCity.x,
      y: spawnCity.y,
      angle: 0,
      passengers: [],
      passengerCount: 0,
      condition: 100,
      brokenDown: false,
      repairProgress: 0,
      breakdownCount: 0,
      dwellTimer: 0,
      lifetimePassengers: 0,
      lifetimeRevenue: 0,
      distanceTraveledKm: 0,
      purchasedMonth: state.monthIndex,
    });

    if (companyId === 'player') {
      this.notify(state, `Delivered ${model.name} (${model.speedKmh} km/h, ${model.cars} cars) to ${spawnCity.name}.`, 'good');
      this.emit(state, { type: 'buy_train', x: spawnCity.x, y: spawnCity.y, label: model.name, companyId, soundCue: 'whistle' });
    }
    return { ok: true, id: trId };
  }

  sellTrain(state: GameState, companyId: CompanyId, trainId: string): ActionResult {
    const idx = state.trains.findIndex((t) => t.id === trainId && t.companyId === companyId);
    if (idx === -1) return { ok: false, reason: 'Train not found' };
    const tr = state.trains[idx];
    const cfg = getTrainConfig(this.config, tr.modelId);
    const refund = Math.round((cfg?.cost ?? 25000) * this.config.balance.trainResaleFactor * (0.5 + 0.5 * (tr.condition / 100)));
    state.trains.splice(idx, 1);
    state.companies[companyId].cash += refund;
    if (companyId === 'player') {
      this.notify(state, `Sold ${tr.name} for $${refund.toLocaleString()}.`, 'info');
      this.emit(state, { type: 'fare_popup', amount: refund, label: `Sold ${tr.name}`, soundCue: 'coin' });
    }
    return { ok: true };
  }

  createRoute(
    state: GameState,
    companyId: CompanyId,
    cityIds: string[],
    name: string,
    fareMultiplier = 1.0,
    loop = false,
    stationIds?: string[]
  ): ActionResult {
    if (cityIds.length < 2) return { ok: false, reason: 'Route needs at least 2 cities' };
    for (let i = 0; i < cityIds.length - 1; i++) {
      if (!getTrackBetween(state, companyId, cityIds[i], cityIds[i + 1])) {
        return { ok: false, reason: `No track between ${cityIds[i]} and ${cityIds[i + 1]}` };
      }
    }
    if (loop && cityIds.length >= 3 && !getTrackBetween(state, companyId, cityIds[cityIds.length - 1], cityIds[0])) {
      return { ok: false, reason: 'Loop requires track returning to start city' };
    }

    this.ensureStationsInitialized(state);
    const resolvedStationIds = cityIds.map((cid, idx) => {
      const requested = stationIds?.[idx];
      if (requested) {
        const st = findStationById(state, requested);
        if (st && st.companyId === companyId && st.cityId === cid) return st.id;
      }
      const primary =
        findPrimaryStationInCity(state, companyId, cid) ??
        createStationNode(state, this.config, companyId, cid, { level: 1, stationType: 'through' }, this.terrainMap);
      this.syncCityStationSummary(state, companyId, cid);
      return primary.id;
    });

    const id = `rt_${state.nextEntityId++}`;
    state.routes.push({
      id,
      companyId,
      name: name.trim() || `Line ${state.routes.filter((r) => r.companyId === companyId).length + 1}`,
      cityIds: [...cityIds],
      stationIds: resolvedStationIds,
      loop,
      fareMultiplier: Math.max(0.5, Math.min(2.0, fareMultiplier)),
      active: true,
      monthlyPassengers: 0,
      monthlyRevenue: 0,
      monthlyFuelCost: 0,
      totalPassengers: 0,
      totalRevenue: 0,
      createdMonth: state.monthIndex,
    });

    // Align station angles & track geometry to the new route's actual station assignments
    for (const cid of new Set(cityIds)) {
      this.rebuildCompanyCityTrackGeometry(state, companyId, cid);
    }

    let totalKm = 0;
    for (let i = 0; i < cityIds.length - 1; i++) {
      const seg = getTrackBetween(state, companyId, cityIds[i], cityIds[i + 1]);
      if (seg) totalKm += seg.distanceKm;
    }
    if (totalKm > state.companies[companyId].stats.longestRouteKm) {
      state.companies[companyId].stats.longestRouteKm = totalKm;
    }
    return { ok: true, id };
  }

  updateRouteFare(state: GameState, companyId: CompanyId, routeId: string, fareMultiplier: number): ActionResult {
    const r = state.routes.find((rt) => rt.id === routeId && rt.companyId === companyId);
    if (!r) return { ok: false, reason: 'Route not found' };
    r.fareMultiplier = Math.max(0.5, Math.min(2.0, Math.round(fareMultiplier * 20) / 20));
    return { ok: true };
  }

  toggleRouteActive(state: GameState, companyId: CompanyId, routeId: string): ActionResult {
    const r = state.routes.find((rt) => rt.id === routeId && rt.companyId === companyId);
    if (!r) return { ok: false, reason: 'Route not found' };
    r.active = !r.active;
    return { ok: true };
  }

  deleteRoute(state: GameState, companyId: CompanyId, routeId: string): ActionResult {
    const idx = state.routes.findIndex((rt) => rt.id === routeId && rt.companyId === companyId);
    if (idx === -1) return { ok: false, reason: 'Route not found' };
    state.routes.splice(idx, 1);
    for (const tr of state.trains) {
      if (tr.routeId === routeId) {
        tr.routeId = null;
        tr.speedKmh = 0;
        tr.motionPhase = 'depot';
      }
    }
    return { ok: true };
  }

  assignTrainToRoute(state: GameState, companyId: CompanyId, trainId: string, routeId: string | null): ActionResult {
    const tr = state.trains.find((t) => t.id === trainId && t.companyId === companyId);
    if (!tr) return { ok: false, reason: 'Train not found' };
    if (!routeId) {
      tr.routeId = null;
      tr.speedKmh = 0;
      tr.motionPhase = 'depot';
      return { ok: true };
    }
    const route = state.routes.find((r) => r.id === routeId && r.companyId === companyId);
    if (!route) return { ok: false, reason: 'Route not found' };

    const compat = this.checkTrainRouteCompatibility(state, companyId, tr.modelId, route.cityIds, route.loop);
    if (!compat.ok) {
      return { ok: false, reason: compat.reason ?? 'Train cannot run on non-electrified track.' };
    }

    tr.routeId = route.id;
    tr.stopIndex = 0;
    tr.direction = 1;
    tr.segmentProgress = 0;
    tr.currentCityId = route.cityIds[0];
    tr.targetCityId = route.cityIds[1] ?? route.cityIds[0];
    tr.speedKmh = 0;
    tr.dwellTimer = 0.6;
    tr.motionPhase = 'stopped';
    const seg = getTrackBetween(state, companyId, tr.currentCityId, tr.targetCityId);
    tr.lineSpeedLimitKmh = seg?.speedLimitKmh ?? 160;
    tr.distanceRemainingKm = seg?.distanceKm ?? 0;
    const startSt =
      findStationById(state, route.stationIds?.[0]) ??
      findPrimaryStationInCity(state, companyId, tr.currentCityId);
    if (startSt) {
      const pos = getStationWorldPos(this.config, startSt);
      tr.x = pos.x;
      tr.y = pos.y;
      tr.angle = startSt.angle;
    } else {
      const startCity = getCityById(this.config, tr.currentCityId);
      if (startCity) {
        tr.x = startCity.x;
        tr.y = startCity.y;
      }
    }

    if (companyId === 'player') {
      this.emit(state, { type: 'buy_train', x: tr.x, y: tr.y, label: `Dispatched on ${route.name}`, companyId, soundCue: 'whistle' });
      if (state.tutorialStep === 2) state.tutorialStep = 3;
    }
    return { ok: true };
  }

  repairTrain(state: GameState, companyId: CompanyId, trainId: string): ActionResult {
    const tr = state.trains.find((t) => t.id === trainId && t.companyId === companyId);
    if (!tr) return { ok: false, reason: 'Train not found' };
    const company = state.companies[companyId];
    const cost = tr.brokenDown ? 3500 : Math.round((100 - tr.condition) * 45);
    if (cost <= 0) return { ok: false, reason: 'Train is already in top condition' };
    if (company.cash < cost) return { ok: false, reason: `Need $${cost.toLocaleString()}` };
    company.cash -= cost;
    tr.brokenDown = false;
    tr.repairProgress = 0;
    tr.condition = 100;
    tr.motionPhase = tr.routeId ? 'stopped' : 'depot';
    company.stats.breakdownsRepaired++;
    if (companyId === 'player') {
      this.emit(state, { type: 'repair', x: tr.x, y: tr.y, label: 'Repaired!', companyId, soundCue: 'repair' });
    }
    return { ok: true };
  }

  hireStaff(state: GameState, companyId: CompanyId, role: StaffRole): ActionResult {
    const company = state.companies[companyId];
    const spec = this.config.balance.staffRoles[role];
    if ((company.staff[role] ?? 0) >= spec.maxCount) return { ok: false, reason: `Max ${spec.name}s hired` };
    if (company.cash < spec.hireCost) return { ok: false, reason: `Need $${spec.hireCost.toLocaleString()}` };
    company.cash -= spec.hireCost;
    company.staff[role] = (company.staff[role] ?? 0) + 1;
    if (companyId === 'player') {
      this.emit(state, { type: 'build_station', label: `Hired ${spec.name}`, soundCue: 'click' });
    }
    return { ok: true };
  }

  fireStaff(state: GameState, companyId: CompanyId, role: StaffRole): ActionResult {
    const company = state.companies[companyId];
    if ((company.staff[role] ?? 0) <= 0) return { ok: false, reason: 'None to release' };
    company.staff[role] -= 1;
    return { ok: true };
  }

  takeLoan(state: GameState, companyId: CompanyId, loanTemplateId: string): ActionResult {
    const company = state.companies[companyId];
    if (company.loans.some((l) => l.id === loanTemplateId)) return { ok: false, reason: 'Loan already active' };
    const spec = this.config.balance.loans.find((l) => l.id === loanTemplateId);
    if (!spec) return { ok: false, reason: 'Unknown loan' };
    const diff = getDifficultyConfig(this.config, state.difficulty);
    const techFx = getResearchEffects(company, this.config);
    const apr = Math.max(0.03, diff.loanApr + spec.aprOffset - techFx.loanRateBonus);
    company.loans.push({
      id: spec.id,
      name: spec.name,
      principal: spec.principal,
      remaining: spec.principal,
      apr,
      graceMonthsLeft: 0,
    });
    company.cash += spec.principal;
    if (companyId === 'player') {
      this.notify(state, `Took ${spec.name}: +$${spec.principal.toLocaleString()} (${(apr * 100).toFixed(1)}% APR).`, 'warn');
      this.emit(state, { type: 'fare_popup', amount: spec.principal, label: spec.name, soundCue: 'coin' });
    }
    return { ok: true };
  }

  repayLoan(state: GameState, companyId: CompanyId, loanId: string, amount?: number): ActionResult {
    const company = state.companies[companyId];
    const idx = company.loans.findIndex((l) => l.id === loanId);
    if (idx === -1) return { ok: false, reason: 'Loan not found' };
    const loan = company.loans[idx];
    const pay = Math.min(loan.remaining, Math.max(0, Math.round(amount ?? loan.remaining)));
    if (pay <= 0 || company.cash < pay) return { ok: false, reason: `Need $${pay.toLocaleString()}` };
    company.cash -= pay;
    loan.remaining -= pay;
    company.stats.maxDebtRecovered += pay;
    if (loan.remaining <= 1) {
      company.loans.splice(idx, 1);
      if (companyId === 'player') this.notify(state, `Paid off ${loan.name}!`, 'good');
    }
    return { ok: true };
  }

  triggerBailout(state: GameState, companyId: CompanyId = 'player'): ActionResult {
    const company = state.companies[companyId];
    const bCfg = this.config.balance.bailout;
    const trainCount = state.trains.filter((t) => t.companyId === companyId).length;
    const eligible = company.cash < 0 || (company.cash < 18000 && trainCount === 0);
    if (!eligible) return { ok: false, reason: 'Only available during financial crisis' };
    if (company.bailoutCooldownMonths > 0) return { ok: false, reason: `Available in ${company.bailoutCooldownMonths} periods.` };

    const grant = Math.max(bCfg.bondCash, Math.round(-company.cash + 25000));
    company.cash += grant;
    company.bailoutCooldownMonths = bCfg.cooldownMonths;
    company.mailCharterActive = true;
    company.stats.usedRestructuring = true;
    company.stats.hitNegativeCash = true;
    for (const loan of company.loans) {
      loan.graceMonthsLeft = Math.max(loan.graceMonthsLeft, bCfg.graceMonths);
    }
    company.loans.push({
      id: `bond_${state.nextEntityId++}`,
      name: 'Mobility Restructuring Bond',
      principal: grant,
      remaining: grant,
      apr: 0.02,
      graceMonthsLeft: bCfg.graceMonths,
      isRestructuring: true,
    });
    if (companyId === 'player') {
      this.notify(
        state,
        `Restructuring approved! +$${grant.toLocaleString()} working capital, ${bCfg.graceMonths}-period interest pause & Public Service Charter active.`,
        'warn'
      );
      this.emit(state, { type: 'bailout', amount: grant, label: 'Public Service Charter Active', soundCue: 'alert' });
    }
    return { ok: true };
  }

  researchTech(state: GameState, companyId: CompanyId, techId: string): ActionResult {
    const node = getResearchConfig(this.config, techId);
    if (!node) return { ok: false, reason: 'Unknown technology' };
    const company = state.companies[companyId];
    if (company.unlockedTechs.includes(techId)) return { ok: false, reason: 'Already researched' };
    if (!node.requires.every((r) => company.unlockedTechs.includes(r))) return { ok: false, reason: 'Requires prerequisite research' };
    if (company.rp < node.costRp) return { ok: false, reason: `Need ${node.costRp} RP` };
    if (company.cash < node.costCash) return { ok: false, reason: `Need $${node.costCash.toLocaleString()}` };
    company.rp -= node.costRp;
    company.cash -= node.costCash;
    company.unlockedTechs.push(techId);

    const fx = getResearchEffects(company, this.config);
    company.warehouseCapacity = this.config.balance.baseWarehouseCapacity + fx.warehouseBonus;

    const prevEra = company.eraReached;
    const nextEra = getCompanyEra(company, state, this.config);
    if (nextEra > prevEra) {
      company.eraReached = nextEra;
      if (companyId === 'player') {
        const eCfg = getEraConfig(this.config, nextEra);
        this.notify(state, `TIER ${nextEra} UNLOCKED: ${eCfg.name}! New trains & lines available.`, 'good');
        this.emit(state, { type: 'era_unlock', label: `Tier ${nextEra}: ${eCfg.name}`, soundCue: 'era' });
      }
    } else if (companyId === 'player') {
      this.notify(state, `Researched ${node.name}!`, 'good');
      this.emit(state, { type: 'build_station', label: node.name, soundCue: 'upgrade' });
    }
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // Main Fixed-Timestep Simulation Step (1x: 1 real second = 1 game minute!)
  // -------------------------------------------------------------------------

  step(state: GameState, dtRealSeconds: number): void {
    const dtClamped = Math.min(0.25, Math.max(0, dtRealSeconds));
    state.totalElapsedRealSec += dtClamped;
    if (state.speed === 0) return;

    // 1x speed => 1 real second = 1 game minute
    const dtGameMinutes = dtClamped * state.speed;
    state.gameMinutesTotal += dtGameMinutes;
    state.dayNumber = 1 + Math.floor(state.gameMinutesTotal / 1440);
    state.minuteOfDay = state.gameMinutesTotal % 1440;
    state.timeOfDay = state.minuteOfDay / 1440;

    // Advance accounting period (default 180 game minutes = 3 game hours)
    const minPerPeriod = this.config.balance.secondsPerPeriodAt1x;
    state.monthProgress += dtGameMinutes / minPerPeriod;

    // Update true train physics (acceleration, braking, line limits, stops)
    this.updateTrainsPhysics(state, dtGameMinutes);

    while (state.monthProgress >= 1.0 - 1e-9) {
      state.monthProgress = Math.max(0, state.monthProgress - 1.0);
      this.processPeriodRollover(state);
    }
  }

  private getWeatherModsForTrain(
    state: GameState,
    x: number,
    y: number
  ): { speedMult: number; fuelMult: number } {
    let speedMult = 1;
    let fuelMult = 1;
    for (const ev of state.activeEvents) {
      if (ev.completed || ev.failed || ev.kind !== 'storm' || !ev.continent) continue;
      const reg = this.config.world.continents.find((c) => c.id === ev.continent);
      if (!reg) continue;
      const dx = x - reg.labelPos.x;
      const dy = y - reg.labelPos.y;
      if (dx * dx + dy * dy < 280 * 280) {
        speedMult *= ev.speedMult ?? 0.78;
        fuelMult *= ev.fuelMult ?? 1.2;
      }
    }
    return { speedMult, fuelMult };
  }

  private updateTrainsPhysics(state: GameState, dtGameMinutes: number): void {
    const dtGameSec = dtGameMinutes * 60;
    const baseStopMin = this.config.balance.stationStopGameMinutes;

    for (const tr of state.trains) {
      const company = state.companies[tr.companyId];
      const model = getTrainConfig(this.config, tr.modelId);
      if (!model || !company) continue;

      if (tr.brokenDown) {
        tr.speedKmh = 0;
        tr.motionPhase = 'broken';
        const staffBonus = getStaffBonuses(company, this.config);
        tr.repairProgress += (dtGameMinutes / 18) * (1 + staffBonus.repairSpeedBonus);
        if (tr.repairProgress >= 1) {
          tr.brokenDown = false;
          tr.repairProgress = 0;
          tr.condition = Math.max(60, tr.condition);
          tr.motionPhase = tr.routeId ? 'stopped' : 'depot';
          company.stats.breakdownsRepaired++;
          if (tr.companyId === 'player') {
            this.emit(state, { type: 'repair', x: tr.x, y: tr.y, label: `${tr.name} repaired`, companyId: tr.companyId, soundCue: 'repair' });
          }
        }
        continue;
      }

      if (!tr.routeId) {
        tr.speedKmh = 0;
        tr.motionPhase = 'depot';
        continue;
      }

      const route = state.routes.find((r) => r.id === tr.routeId && r.active);
      if (!route || route.cityIds.length < 2) {
        tr.speedKmh = 0;
        tr.motionPhase = 'stopped';
        continue;
      }

      // Station stop dwell (in real game minutes!)
      if (tr.dwellTimer > 0) {
        tr.speedKmh = 0;
        tr.motionPhase = 'stopped';
        tr.dwellTimer -= dtGameMinutes;
        if (tr.dwellTimer <= 0) {
          tr.dwellTimer = 0;
          tr.reversingAtStationId = null;
          const dwellFrom = route.cityIds[tr.stopIndex];
          const dwellNext = getNextStopIndex(
            route.cityIds.length,
            tr.stopIndex,
            tr.direction,
            route.loop
          );
          const dwellTo = route.cityIds[dwellNext.nextIndex];
          const dwellSeg = getTrackBetween(state, tr.companyId, dwellFrom, dwellTo);
          if (dwellSeg) {
            this.boardPassengersAtStation(state, tr, route, dwellSeg, model.capacity);
          }
        }
        continue;
      }

      const fromCityId = route.cityIds[tr.stopIndex];
      const { nextIndex, nextDirection } = getNextStopIndex(
        route.cityIds.length,
        tr.stopIndex,
        tr.direction,
        route.loop
      );
      const toCityId = route.cityIds[nextIndex];
      const seg = getTrackBetween(state, tr.companyId, fromCityId, toCityId);
      if (!seg) continue;

      const isMaglevTrain = model.powerType === 'maglev';
      const isMaglevSeg = seg.lineClass === 'mgv_620';
      if (isMaglevTrain !== isMaglevSeg) {
        tr.speedKmh = 0;
        tr.motionPhase = 'stopped';
        tr.lineSpeedLimitKmh = seg.speedLimitKmh;
        continue;
      }

      if (model.powerType === 'electric' && !this.isTrackElectrified(seg)) {
        tr.speedKmh = 0;
        tr.motionPhase = 'stopped';
        tr.lineSpeedLimitKmh = seg.speedLimitKmh;
        continue;
      }

      const techFx = getResearchEffects(company, this.config);
      const staffBonus = getStaffBonuses(company, this.config);
      const weather = this.getWeatherModsForTrain(state, tr.x, tr.y);

      // Strict speed limit: slower of train's top speed AND line's limit.
      // Exceptions:
      // 1) TGV 001 gas-turbine prototype runs up to 220 km/h on non-electrified 120 km/h lines.
      // 2) On 580 LGV, ANY normal (non-maglev) train faster than 320 km/h can use its full speed (up to 580 km/h).
      // 3) On 620 MGV, ONLY maglev trains (Transrapid Shanghai & L0 Series) run, up to 620 km/h.
      const trainTop = model.speedKmh * (1 + techFx.trainSpeedBonus * 0.25);
      const isNonElecSeg = seg.lineClass === 'nonelec_120' || seg.electrified === false;
      const lineLimit = isNonElecSeg
        ? Math.max(seg.speedLimitKmh, model.maxSpeedOnNonElecKmh ?? seg.speedLimitKmh)
        : seg.speedLimitKmh;
      const terrainCap = isMaglevSeg
        ? seg.ratios.mountain >= 0.3
          ? lineLimit * 0.92
          : lineLimit
        : seg.lineClass === 'lgv_320' || seg.lineClass === 'lgv_580'
        ? seg.ratios.mountain >= 0.25
          ? lineLimit * 0.88
          : lineLimit
        : isNonElecSeg && model.maxSpeedOnNonElecKmh
        ? lineLimit * Math.max(0.85, seg.avgSpeedMult)
        : lineLimit * Math.max(0.72, seg.avgSpeedMult);
      const condCap = tr.condition < 40 ? lineLimit * 0.85 : Infinity;
      const targetKmh = Math.min(
        model.speedKmh, // never exceed real nameplate speed!
        Math.min(trainTop, lineLimit, terrainCap, condCap) * weather.speedMult
      );

      tr.lineSpeedLimitKmh = lineLimit;
      tr.targetSpeedKmh = targetKmh;
      tr.currentCityId = fromCityId;
      tr.targetCityId = toCityId;

      const distKm = Math.max(15, seg.distanceKm);
      const remainingKm = Math.max(0, (1 - tr.segmentProgress) * distKm);

      // True kinematics in m/s and m/s² using dtGameSec (60 game sec per real sec at 1×)
      // Sub-step long frames cleanly so acceleration/braking curves remain exact at 4×!
      const subSteps = Math.max(1, Math.ceil(dtGameSec / 4));
      const h = dtGameSec / subSteps;
      let vMs = Math.max(0, tr.speedKmh / 3.6);
      const vTargetMs = targetKmh / 3.6;
      const aAccel = model.accelMs2 * (1 + staffBonus.speedBonus * 0.4);
      const aBrake = model.brakeMs2;
      let distTraveledStepKm = 0;

      for (let s = 0; s < subSteps; s++) {
        const remM = Math.max(0, (remainingKm - distTraveledStepKm) * 1000);
        const stopDistM = (vMs * vMs) / (2 * Math.max(0.3, aBrake)) + 120;

        if (remM <= stopDistM) {
          tr.motionPhase = 'braking';
          vMs = Math.max(4, vMs - aBrake * h);
        } else if (vMs < vTargetMs - 0.3) {
          tr.motionPhase = 'accelerating';
          vMs = Math.min(vTargetMs, vMs + aAccel * h);
        } else if (vMs > vTargetMs + 0.5) {
          tr.motionPhase = 'braking';
          vMs = Math.max(vTargetMs, vMs - aBrake * h);
        } else {
          tr.motionPhase = 'cruising';
          vMs = vTargetMs;
        }

        const stepDistKm = (vMs * h) / 1000;
        distTraveledStepKm += stepDistKm;
        if (distTraveledStepKm >= remainingKm) {
          distTraveledStepKm = remainingKm;
          vMs = 0;
          break;
        }
      }

      tr.speedKmh = vMs * 3.6;
      tr.segmentProgress += distTraveledStepKm / distKm;
      tr.distanceTraveledKm += distTraveledStepKm;
      tr.distanceRemainingKm = Math.max(0, (1 - tr.segmentProgress) * distKm);
      const etaKmh = Math.max(30, tr.speedKmh > 25 ? tr.speedKmh : targetKmh * 0.6);
      tr.etaGameMinutes = (tr.distanceRemainingKm / etaKmh) * 60;

      const wearScale = (1.5 - company.maintenanceBudget * 0.8) * dtGameMinutes * 0.015;
      if (wearScale > 0) {
        tr.condition = Math.max(20, tr.condition - wearScale);
        seg.condition = Math.max(30, seg.condition - wearScale * 0.25);
      }

      const forward = seg.cityA === fromCityId;
      if (tr.segmentProgress >= 1.0 - 1e-5) {
        tr.segmentProgress = 0;
        tr.speedKmh = 0;
        tr.motionPhase = 'stopped';
        tr.distanceRemainingKm = 0;
        tr.etaGameMinutes = 0;
        tr.stopIndex = nextIndex;
        tr.direction = nextDirection;
        const arrivedCityId = toCityId;
        const arrivedSt =
          findStationById(state, route.stationIds?.[nextIndex]) ??
          findPrimaryStationInCity(state, tr.companyId, arrivedCityId);
        if (arrivedSt) {
          const stPos = getStationWorldPos(this.config, arrivedSt);
          tr.x = stPos.x;
          tr.y = stPos.y;
          tr.angle = arrivedSt.angle;
        } else {
          const arrivedCity = getCityById(this.config, arrivedCityId);
          if (arrivedCity) {
            tr.x = arrivedCity.x;
            tr.y = arrivedCity.y;
          }
        }
        tr.currentCityId = arrivedCityId;
        const upcoming = getNextStopIndex(route.cityIds.length, tr.stopIndex, tr.direction, route.loop);
        tr.targetCityId = route.cityIds[upcoming.nextIndex] ?? arrivedCityId;
        const nextSeg = getTrackBetween(state, tr.companyId, arrivedCityId, tr.targetCityId);
        tr.lineSpeedLimitKmh = nextSeg?.speedLimitKmh ?? seg.speedLimitKmh;
        this.disembarkAtStation(state, tr, route, seg, arrivedCityId);
        const stLevel = arrivedSt?.level ?? company.stations[arrivedCityId]?.level ?? 1;
        const baseDwell = Math.max(1.2, baseStopMin - (stLevel - 1) * 0.2 - techFx.boardingSpeedBonus * 0.4);
        const isTerminusStop = arrivedSt?.stationType === 'terminus';
        const reverseExtra = isTerminusStop ? this.config.balance.stationOps.terminusReverseExtraMinutes : 0;
        tr.dwellTimer = baseDwell + reverseExtra;
        tr.reversingAtStationId = isTerminusStop && arrivedSt ? arrivedSt.id : null;

        const fuelPerUnit =
          (seg.distanceKm / 100) *
          model.fuelUse *
          weather.fuelMult *
          Math.max(0.45, 1 - techFx.fuelEfficiencyBonus - staffBonus.fuelEfficiencyBonus);
        this.consumeFuel(state, company, route, fuelPerUnit);
      } else {
        const fromSt =
          findStationById(state, route.stationIds?.[tr.stopIndex]) ??
          findPrimaryStationInCity(state, tr.companyId, fromCityId);
        const toSt =
          findStationById(state, route.stationIds?.[nextIndex]) ??
          findPrimaryStationInCity(state, tr.companyId, toCityId);
        if (fromSt && toSt) {
          const legPts = this.getStationWaypointsForLeg(fromSt, toSt, 0);
          const pt = pointAlongWaypoints(legPts, Math.max(0, Math.min(1, tr.segmentProgress)));
          tr.x = pt.x;
          tr.y = pt.y;
          tr.angle = pt.angle;
        } else {
          const wT = forward ? tr.segmentProgress : 1 - tr.segmentProgress;
          const pt = pointAlongWaypoints(seg.waypoints, wT);
          tr.x = pt.x;
          tr.y = pt.y;
          tr.angle = forward ? pt.angle : pt.angle + Math.PI;
        }
      }

      if (tr.dwellTimer <= 0 && tr.passengerCount === 0 && tr.segmentProgress < 0.02) {
        this.boardPassengersAtStation(state, tr, route, seg, model.capacity);
      }
    }
  }

  private consumeFuel(state: GameState, company: CompanyState, route: RouteState, units: number): void {
    const qty = Math.max(0, units);
    if (qty <= 0) return;
    if (company.materials.fuel >= qty) {
      company.materials.fuel -= qty;
      route.monthlyFuelCost += qty * state.market.prices.fuel * 0.35;
    } else {
      const shortage = qty - company.materials.fuel;
      company.materials.fuel = 0;
      const cost = shortage * Math.max(20, state.market.prices.fuel * 0.5);
      company.cash -= cost;
      company.monthlyExpenses += cost;
      company.lastMonthBreakdown.fuel += cost;
      route.monthlyFuelCost += cost;
    }
  }

  private disembarkAtStation(
    state: GameState,
    tr: TrainState,
    route: RouteState,
    seg: GameState['tracks'][number],
    cityId: string
  ): void {
    const company = state.companies[tr.companyId];
    const diff = getDifficultyConfig(this.config, state.difficulty);
    const city = getCityById(this.config, cityId);
    const stState = state.cities[cityId];

    let totalRevenue = 0;
    let totalPax = 0;
    const remaining: TrainState['passengers'] = [];

    for (const grp of tr.passengers) {
      if (grp.destinationId === cityId || !route.cityIds.includes(grp.destinationId)) {
        totalRevenue += grp.count * grp.farePerPassenger * diff.revenueMult;
        totalPax += grp.count;
        if (stState) {
          stState.servedTotal += grp.count;
          stState.servedThisMonth += grp.count;
          if (stState.festivalBoost > 1.2 && tr.companyId === 'player') {
            company.stats.festivalsServed += grp.count;
          }
        }
      } else {
        remaining.push(grp);
      }
    }

    tr.passengers = remaining;
    tr.passengerCount = remaining.reduce((s, g) => s + g.count, 0);

    if (totalPax > 0) {
      const roundedRev = Math.round(totalRevenue);
      company.cash += roundedRev;
      company.monthlyRevenue += roundedRev;
      company.monthlyPassengers += totalPax;
      company.stats.totalPassengers += totalPax;
      company.stats.totalRevenue += roundedRev;
      company.lastMonthBreakdown.fares += roundedRev;
      tr.lifetimePassengers += totalPax;
      tr.lifetimeRevenue += roundedRev;
      route.monthlyPassengers += totalPax;
      route.monthlyRevenue += roundedRev;
      route.totalPassengers += totalPax;
      route.totalRevenue += roundedRev;
      seg.monthlyPassengers += totalPax;
      seg.monthlyRevenue += roundedRev;
      company.rp += totalPax * 0.04;

      if (tr.companyId === 'player') {
        if (state.speed === 4 && company.lastMonthProfit > 0) company.stats.achieved4xProfit = true;
        for (const ev of state.activeEvents) {
          if (
            !ev.completed &&
            !ev.failed &&
            ev.kind === 'contract' &&
            ev.contractGoalType === 'carry_from_city' &&
            ev.cityId === cityId
          ) {
            ev.progressCount = (ev.progressCount ?? 0) + totalPax;
            if ((ev.progressCount ?? 0) >= (ev.targetCount ?? 400)) this.completeContract(state, ev);
          }
        }
        this.emit(state, {
          type: 'fare_popup',
          x: city?.x ?? tr.x,
          y: (city?.y ?? tr.y) - 12,
          amount: roundedRev,
          label: `+$${roundedRev.toLocaleString()}`,
          companyId: tr.companyId,
          soundCue: 'coin',
        });
        if (state.tutorialStep === 3 && company.stats.totalPassengers >= 30) state.tutorialStep = 4;
      }
    }
  }

  private boardPassengersAtStation(
    state: GameState,
    tr: TrainState,
    route: RouteState,
    seg: GameState['tracks'][number],
    capacity: number
  ): void {
    const company = state.companies[tr.companyId];
    const cityState = state.cities[tr.currentCityId];
    if (!cityState) return;
    const room = capacity - tr.passengerCount;
    if (room <= 0) return;

    const techFx = getResearchEffects(company, this.config);
    const staffBonus = getStaffBonuses(company, this.config);
    const model = getTrainConfig(this.config, tr.modelId);
    const originCity = getCityById(this.config, tr.currentCityId);
    if (!originCity) return;

    // Higher-comfort & faster high-speed trains command premium ticket yield when matched to fast track
    const comfortMult = 1 + Math.max(0, ((model?.comfort ?? 70) - 65) * 0.012);
    const trainSpeed = model?.speedKmh ?? 120;
    const speedPremiumMult =
      model?.powerType === 'maglev' && seg.lineClass === 'mgv_620'
        ? trainSpeed >= 550
          ? 3.8
          : 2.95
        : trainSpeed >= 500 && seg.lineClass === 'lgv_580'
        ? 2.85
        : trainSpeed >= 330 && seg.lineClass === 'lgv_580'
        ? 1.85
        : trainSpeed >= 270 && seg.speedLimitKmh >= 270
        ? 1.45
        : trainSpeed >= 200 && seg.speedLimitKmh >= 200
        ? 1.2
        : 1.0;

    let free = room;
    for (let i = cityState.waiting.length - 1; i >= 0 && free > 0; i--) {
      const w = cityState.waiting[i];
      if (!route.cityIds.includes(w.destinationId) || w.destinationId === tr.currentCityId) continue;
      const destCity = getCityById(this.config, w.destinationId);
      if (!destCity) continue;
      const take = Math.min(free, Math.ceil(w.count));
      if (take <= 0) continue;
      w.count -= take;
      if (w.count <= 0.1) cityState.waiting.splice(i, 1);

      const dKm = distanceBetweenKm(originCity, destCity, this.config.world);
      const refFare = getReferenceFare(dKm, company.eraReached, this.config);
      const stLevel = company.stations[tr.currentCityId]?.level ?? 1;
      const farePerPax =
        refFare *
        route.fareMultiplier *
        comfortMult *
        speedPremiumMult *
        (1 + techFx.fareYieldBonus + staffBonus.fareYieldBonus + (stLevel - 1) * 0.04);

      const existing = tr.passengers.find(
        (p) => p.destinationId === w.destinationId && p.originId === tr.currentCityId
      );
      if (existing) existing.count += take;
      else {
        tr.passengers.push({
          originId: tr.currentCityId,
          destinationId: w.destinationId,
          count: take,
          farePerPassenger: farePerPax,
        });
      }
      free -= take;
    }
    tr.passengerCount = tr.passengers.reduce((s, g) => s + g.count, 0);
  }

  // -------------------------------------------------------------------------
  // Period Rollover (Every 3 game hours = 180 real sec @ 1x, 45 sec @ 4x)
  // -------------------------------------------------------------------------

  private processPeriodRollover(state: GameState): void {
    state.monthIndex += 1;
    this.updateEvents(state);
    advanceMarketPrices(state, this.config);
    this.generateMonthlyPassengers(state);

    const companyIds: CompanyId[] = state.includeRivals
      ? ['player', 'ironclad', 'atlas', 'emerald']
      : ['player'];
    const diff = getDifficultyConfig(this.config, state.difficulty);

    for (const cid of companyIds) {
      const c = state.companies[cid];
      const techFx = getResearchEffects(c, this.config);
      const staffBonus = getStaffBonuses(c, this.config);
      if (c.bailoutCooldownMonths > 0) c.bailoutCooldownMonths -= 1;

      let stationRent = 0;
      let stationUpkeep = 0;
      const detailedList = (state.stationNodes ?? []).filter((s) => s.companyId === cid);
      const stationIter = detailedList.length > 0 ? detailedList : Object.values(c.stations);
      for (const st of stationIter) {
        const spec = this.config.balance.stationLevels.find((s) => s.level === st.level);
        if (spec) {
          stationRent += spec.monthlyRent * (1 + techFx.stationRentBonus);
          stationUpkeep += spec.monthlyUpkeep;
        }
      }

      let mailCharter = 0;
      if (c.mailCharterActive) {
        if (c.cash >= this.config.balance.bailout.mailCharterExitCash) {
          c.mailCharterActive = false;
          if (cid === 'player') this.notify(state, 'Financial recovery complete! Public Service Charter concluded.', 'good');
        } else {
          mailCharter =
            this.config.balance.bailout.mailCharterBase +
            Object.keys(c.stations).length * this.config.balance.bailout.mailCharterPerStation;
        }
      }

      let trackMaint = 0;
      for (const t of state.tracks) {
        if (t.companyId === cid) {
          const lineFactor =
            t.lineClass === 'mgv_620'
              ? 2.75
              : t.lineClass === 'lgv_580'
              ? 2.1
              : t.lineClass === 'lgv_320'
              ? 1.55
              : t.lineClass === 'intercity_200'
              ? 1.25
              : t.lineClass === 'nonelec_120'
              ? 0.72
              : 1.0;
          trackMaint += (120 + t.distanceKm * 0.9) * lineFactor * c.maintenanceBudget * techFx.maintenanceCostMult * diff.maintenanceMult;
        }
      }
      let trainMaint = 0;
      for (const tr of state.trains) {
        if (tr.companyId === cid) {
          const model = getTrainConfig(this.config, tr.modelId);
          trainMaint += (model?.maintenancePerMonth ?? 600) * c.maintenanceBudget * techFx.maintenanceCostMult * diff.maintenanceMult;
        }
      }

      let interest = 0;
      for (const loan of c.loans) {
        if (loan.graceMonthsLeft > 0) loan.graceMonthsLeft -= 1;
        else interest += (loan.remaining * loan.apr) / 12;
      }

      const researchSpend = !c.mailCharterActive && c.cash > c.researchBudget * 2 ? c.researchBudget : 0;
      const baseRp = 9.0 + getCompanyConnectedCities(state, cid).length * 1.4 + techFx.rpMonthlyBonus;
      c.rp += baseRp + researchSpend / 450;

      const incomes = Math.round(stationRent + mailCharter);
      const expenses = Math.round(
        stationUpkeep + trackMaint + trainMaint + staffBonus.totalSalaries + interest + researchSpend
      );

      c.cash += incomes - expenses;
      c.monthlyRevenue += incomes;
      c.monthlyExpenses += expenses;
      c.stats.totalRevenue += incomes;
      c.stats.totalExpenses += expenses + c.lastMonthBreakdown.fuel;

      c.lastMonthBreakdown.stationRent = Math.round(stationRent);
      c.lastMonthBreakdown.mailCharter = Math.round(mailCharter);
      c.lastMonthBreakdown.maintenance = Math.round(stationUpkeep + trackMaint + trainMaint);
      c.lastMonthBreakdown.salaries = Math.round(staffBonus.totalSalaries);
      c.lastMonthBreakdown.interest = Math.round(interest);
      c.lastMonthBreakdown.research = Math.round(researchSpend);

      const netProfit = Math.round(c.monthlyRevenue - c.monthlyExpenses);
      c.lastMonthRevenue = Math.round(c.monthlyRevenue);
      c.lastMonthExpenses = Math.round(c.monthlyExpenses);
      c.lastMonthProfit = netProfit;
      c.lastMonthPassengers = Math.round(c.monthlyPassengers);
      c.stats.cumulativeProfit += netProfit;
      if (c.cash < 0) c.stats.hitNegativeCash = true;

      const activeBroken = state.trains.filter((t) => t.companyId === cid && t.brokenDown).length;
      if (netProfit > 0 && activeBroken === 0) c.reputation = Math.min(100, c.reputation + 0.6);
      if (activeBroken > 0) c.reputation = Math.max(20, c.reputation - 1.2 * activeBroken);

      const netWorth = this.getNetWorth(state, cid);
      c.history.push({
        monthIndex: state.monthIndex,
        year: state.year,
        month: state.dayNumber,
        revenue: c.lastMonthRevenue,
        expenses: c.lastMonthExpenses,
        profit: netProfit,
        cash: Math.round(c.cash),
        netWorth,
        passengers: c.lastMonthPassengers,
      });
      if (c.history.length > MAX_HISTORY_PERIODS) c.history.shift();

      this.rollTrainBreakdowns(state, cid, diff.breakdownMult, staffBonus.reliabilityBonus + techFx.trainReliabilityBonus);

      const nextEra = getCompanyEra(c, state, this.config);
      if (nextEra > c.eraReached) {
        c.eraReached = nextEra;
        if (cid === 'player') {
          const eCfg = getEraConfig(this.config, nextEra);
          this.notify(state, `TIER ${nextEra}: ${eCfg.name} unlocked!`, 'good');
          this.emit(state, { type: 'era_unlock', label: `Tier ${nextEra}: ${eCfg.name}`, soundCue: 'era' });
        }
      }

      if (cid === 'player' && c.cash < 0) {
        this.notify(state, 'Overdraft warning! Open Finance for a loan or Restructuring Bond.', 'bad');
      }

      c.monthlyRevenue = 0;
      c.monthlyExpenses = 0;
      c.monthlyPassengers = 0;
      c.lastMonthBreakdown = { fares: 0, stationRent: 0, mailCharter: 0, contracts: 0, maintenance: 0, fuel: 0, salaries: 0, interest: 0, research: 0 };
    }

    if (state.mode === 'campaign' && !state.campaignComplete) this.checkCampaignProgress(state);
    this.checkAchievements(state);

    if (state.includeRivals) {
      for (const rival of this.config.rivals) {
        runRivalAiTurn(state, rival, this.terrainMap, this.config, {
          buyMaterial: (cid, m, q) => this.buyMaterial(state, cid, m, q).ok,
          buildTrack: (cid, a, b, lc) => this.buildTrack(state, cid, a, b, lc).ok,
          upgradeTrack: (cid, tid, target) => this.upgradeTrackLineClass(state, cid, tid, target).ok,
          getTrackUpgradeCost: (cid, tid, target) => this.getTrackUpgradeCost(state, cid, tid, target),
          buyTrain: (cid, model, city) => this.buyTrain(state, cid, model, city).id ?? null,
          sellTrain: (cid, tid) => this.sellTrain(state, cid, tid).ok,
          createRoute: (cid, cities, name, fare) => this.createRoute(state, cid, cities, name, fare).id ?? null,
          assignTrainToRoute: (cid, tid, rid) => this.assignTrainToRoute(state, cid, tid, rid).ok,
          updateRouteFare: (cid, rid, fare) => this.updateRouteFare(state, cid, rid, fare).ok,
          upgradeStation: (cid, city) => this.upgradeStation(state, cid, city).ok,
          unlockRegion: (cid, regId) => this.unlockRegion(state, cid, regId).ok,
          canUnlockRegion: (cid, regId) => this.getRegionUnlockStatus(state, cid, regId),
          researchTech: (cid, techId) => this.researchTech(state, cid, techId).ok,
          repairTrain: (cid, tid) => this.repairTrain(state, cid, tid).ok,
          hireStaff: (cid, role) => this.hireStaff(state, cid, role).ok,
          fireStaff: (cid, role) => this.fireStaff(state, cid, role).ok,
          takeLoan: (cid, loanId) => this.takeLoan(state, cid, loanId).ok,
          repayLoan: (cid, loanId, amt) => this.repayLoan(state, cid, loanId, amt).ok,
          getNetWorth: (cid) => this.getNetWorth(state, cid),
        });
      }
    }

    for (const r of state.routes) { r.monthlyPassengers = 0; r.monthlyRevenue = 0; r.monthlyFuelCost = 0; }
    for (const t of state.tracks) { t.monthlyPassengers = 0; t.monthlyRevenue = 0; }

    if (state.tutorialStep === 4 && state.companies.player.lastMonthProfit > 0) {
      state.tutorialStep = -1;
      this.notify(state, 'Tutorial complete! Connect France, England, Germany & Italy and build LGV lines!', 'good');
    }
  }

  private generateMonthlyPassengers(state: GameState): void {
    for (const cs of Object.values(state.cities)) {
      cs.servedThisMonth = 0;
      for (const w of cs.waiting) {
        w.avgWaitMonths += 1;
        if (w.avgWaitMonths > 6) w.count *= 0.88;
      }
      cs.waiting = cs.waiting.filter((w) => w.count >= 1);
    }

    const pairCompanies = new Map<string, Array<{
      companyId: CompanyId; originId: string; destId: string;
      fareMultiplier: number; speedIndex: number; comfortIndex: number; reliabilityIndex: number; reputation: number;
    }>>();

    for (const route of state.routes) {
      if (!route.active) continue;
      const trains = state.trains.filter((t) => t.routeId === route.id && t.companyId === route.companyId);
      if (trains.length === 0) continue;
      const c = state.companies[route.companyId];
      const techFx = getResearchEffects(c, this.config);
      const staffBonus = getStaffBonuses(c, this.config);
      const eraCfg = getEraConfig(this.config, c.eraReached);
      const avgModel = trains.map((t) => getTrainConfig(this.config, t.modelId)).filter(Boolean);
      const avgSpeed = avgModel.reduce((s, m) => s + (m?.speedKmh ?? 160), 0) / Math.max(1, avgModel.length);
      const avgComfort = avgModel.reduce((s, m) => s + (m?.comfort ?? 65), 0) / Math.max(1, avgModel.length);
      const avgRel = trains.reduce((s, t) => s + t.condition / 100, 0) / trains.length;

      for (let i = 0; i < route.cityIds.length; i++) {
        for (let j = 0; j < route.cityIds.length; j++) {
          if (i === j) continue;
          const a = route.cityIds[i];
          const b = route.cityIds[j];
          const key = `${a}__${b}`;
          const stLevel = c.stations[a]?.level ?? 1;
          const entry = {
            companyId: route.companyId,
            originId: a,
            destId: b,
            fareMultiplier: route.fareMultiplier,
            speedIndex: Math.min(2.2, (avgSpeed * (1 + techFx.trainSpeedBonus * 0.25 + staffBonus.speedBonus * 0.25)) / Math.max(120, eraCfg.speedRef * 140)),
            comfortIndex: Math.min(1.5, (avgComfort + stLevel * 4 + techFx.trainComfortBonus * 100 + staffBonus.comfortBonus) / 100),
            reliabilityIndex: Math.min(1.2, avgRel + techFx.trainReliabilityBonus + staffBonus.reliabilityBonus),
            reputation: c.reputation,
          };
          if (!pairCompanies.has(key)) pairCompanies.set(key, []);
          const arr = pairCompanies.get(key)!;
          if (!arr.some((x) => x.companyId === route.companyId)) arr.push(entry);
        }
      }
    }

    for (const [key, services] of pairCompanies) {
      const [originId, destId] = key.split('__');
      const baseDemand = computeBaseDemand(state, originId, destId, this.config);
      let maxDemandMult = 1.0;
      let maxCap = 580;
      for (const svc of services) {
        const dm = this.getCompanyStationDemandMult(state, svc.companyId, originId);
        if (dm > maxDemandMult) maxDemandMult = dm;
        const mySt = findStationsInCity(state, originId, svc.companyId);
        if (mySt.length > 0) {
          const capSum = mySt.reduce((acc, st) => {
            const spec = this.config.balance.stationLevels.find((s) => s.level === st.level);
            return acc + (spec?.capacity ?? 180);
          }, 0);
          maxCap = Math.max(maxCap, Math.min(2600, Math.round(capSum * 0.9)));
        }
      }
      const shares = splitDemandByCompetition(baseDemand * maxDemandMult, services, this.config.balance.demand.priceElasticity);
      const totalForPair = Object.values(shares).reduce((s, v) => s + v, 0);
      const cityState = state.cities[originId];
      if (!cityState) continue;
      const cap = maxCap;
      const existing = cityState.waiting.find((w) => w.destinationId === destId);
      const added = Math.max(12, Math.round(totalForPair));
      if (existing) {
        existing.count = Math.min(cap, existing.count + added);
        existing.avgWaitMonths = 0;
      } else {
        cityState.waiting.push({ destinationId: destId, count: Math.min(cap, added), avgWaitMonths: 0 });
      }
    }
  }

  private rollTrainBreakdowns(state: GameState, companyId: CompanyId, diffBreakdownMult: number, relBonus: number): void {
    if (companyId === 'player' && state.monthIndex < 4) return;
    for (const tr of state.trains) {
      if (tr.companyId !== companyId || !tr.routeId || tr.brokenDown) continue;
      const model = getTrainConfig(this.config, tr.modelId);
      if (!model) continue;
      const effRel = Math.min(0.99, model.reliability + relBonus);
      const prob = Math.max(0, Math.min(0.22, (1 - effRel) * (1.3 - 1.05 * (tr.condition / 100)) * 0.22 * diffBreakdownMult));
      if (nextRand(state) < prob) {
        tr.brokenDown = true;
        tr.repairProgress = 0;
        tr.speedKmh = 0;
        tr.motionPhase = 'broken';
        tr.breakdownCount += 1;
        if (companyId === 'player') {
          this.notify(state, `${tr.name} fault detected! Click to rush maintenance or wait for crew.`, 'warn');
          this.emit(state, { type: 'breakdown', x: tr.x, y: tr.y, label: 'Fault!', companyId, soundCue: 'breakdown' });
        }
      }
    }
  }

  private updateEvents(state: GameState): void {
    for (const ev of state.activeEvents) {
      if (ev.completed || ev.failed) continue;
      if (state.monthIndex >= ev.endMonth) {
        if (ev.kind === 'contract') {
          ev.failed = true;
          this.notify(state, `Contract expired: ${ev.title}`, 'warn');
        } else if (ev.kind === 'storm') {
          ev.completed = true;
          state.companies.player.stats.stormsWeathered++;
        } else ev.completed = true;
      }
    }
    for (const cs of Object.values(state.cities)) cs.festivalBoost = 1;
    for (const ev of state.activeEvents) {
      if (!ev.completed && !ev.failed && ev.kind === 'festival' && ev.cityId) {
        const cs = state.cities[ev.cityId];
        if (cs) cs.festivalBoost = Math.max(cs.festivalBoost, ev.demandMult ?? 2.3);
      }
    }
    if (state.activeEvents.length > 24) {
      state.activeEvents = state.activeEvents.filter((e) => (!e.completed && !e.failed) || state.monthIndex - e.endMonth < 6);
    }
    const liveCount = state.activeEvents.filter((e) => !e.completed && !e.failed).length;
    if (state.monthIndex >= 3 && liveCount < 3 && nextRand(state) < 0.28) {
      const era = state.companies.player.eraReached;
      const chosen = weightedPick(state, this.config.events.filter((t) => t.minEra <= era));
      if (chosen) this.spawnEventFromTemplate(state, chosen.id);
    }
  }

  private spawnEventFromTemplate(state: GameState, templateId: string): void {
    const tpl = this.config.events.find((t) => t.id === templateId);
    if (!tpl) return;
    const ev: ActiveEvent = {
      id: `ev_${state.nextEntityId++}`,
      templateId: tpl.id,
      kind: tpl.kind,
      title: tpl.title,
      description: tpl.description,
      startMonth: state.monthIndex,
      endMonth: state.monthIndex + tpl.durationMonths,
      weatherType: tpl.weatherType,
      speedMult: tpl.speedMult,
      fuelMult: tpl.fuelMult,
      materialMultipliers: tpl.materialMultipliers,
      demandMult: tpl.demandMult,
    };
    const playerCities = getCompanyConnectedCities(state, 'player');

    if (tpl.kind === 'storm') {
      const reg = pickOne(state, this.config.world.continents);
      ev.continent = reg.id;
      ev.title = `${tpl.title}: ${reg.name}`;
    } else if (tpl.kind === 'festival') {
      const pool = playerCities.length > 0 ? playerCities : this.config.world.cities.map((c) => c.id);
      ev.cityId = pickOne(state, pool);
      const cName = getCityById(this.config, ev.cityId)?.name ?? ev.cityId;
      ev.title = `${tpl.title}: ${cName}`;
      ev.description = `${cName} passenger demand surges ×${(tpl.demandMult ?? 2.3).toFixed(1)}!`;
    } else if (tpl.kind === 'contract') {
      const era = state.companies.player.eraReached;
      const reward = Math.round((tpl.contractRewardBase ?? 75000) * (1 + (era - 1) * 0.5));
      ev.rewardCash = reward;
      ev.contractGoalType = tpl.contractGoalType;
      if (tpl.contractGoalType === 'connect_pair') {
        const originId = playerCities.length > 0 ? pickOne(state, playerCities) : this.config.world.cities[0].id;
        const origin = getCityById(this.config, originId)!;
        const candidate = this.config.world.cities
          .filter((c) => c.id !== originId && !getTrackBetween(state, 'player', originId, c.id) && distanceBetweenKm(origin, c, this.config.world) < 600)
          .sort((a, b) => distanceBetweenKm(origin, a, this.config.world) - distanceBetweenKm(origin, b, this.config.world))[0];
        if (!candidate) return;
        ev.cityId = originId;
        ev.cityBId = candidate.id;
        ev.title = `Contract: ${origin.name} – ${candidate.name}`;
        ev.description = `Connect ${origin.name} & ${candidate.name} for $${reward.toLocaleString()}!`;
      } else if (tpl.contractGoalType === 'carry_from_city') {
        const cityId = playerCities.length > 0 ? pickOne(state, playerCities) : this.config.world.cities[0].id;
        const cName = getCityById(this.config, cityId)?.name ?? cityId;
        ev.cityId = cityId;
        ev.targetCount = 300 * era;
        ev.progressCount = 0;
        ev.title = `Contract: ${cName} Drive`;
        ev.description = `Deliver ${ev.targetCount} passengers to ${cName} for $${reward.toLocaleString()}!`;
      } else {
        ev.targetCount = 1;
        ev.progressCount = 0;
        ev.title = `Contract: Build Bridge / Viaduct`;
        ev.description = `Construct any river bridge or sea link for $${reward.toLocaleString()}!`;
      }
    }
    state.activeEvents.unshift(ev);
    this.notify(state, ev.title, ev.kind === 'contract' ? 'info' : ev.kind === 'festival' ? 'good' : 'warn');
    this.emit(state, { type: 'event_start', label: ev.title, soundCue: 'alert' });
  }

  private checkContractOnBuild(state: GameState, cityA: string, cityB: string, isBridge: boolean): void {
    for (const ev of state.activeEvents) {
      if (ev.completed || ev.failed || ev.kind !== 'contract') continue;
      if (ev.cityBId && ev.cityId) {
        if (findShortestPath(state, 'player', ev.cityId, ev.cityBId, 5) || (ev.cityId === cityA && ev.cityBId === cityB) || (ev.cityId === cityB && ev.cityBId === cityA)) {
          this.completeContract(state, ev);
        }
      } else if (isBridge && ev.contractGoalType === 'build_bridge') {
        ev.progressCount = (ev.progressCount ?? 0) + 1;
        this.completeContract(state, ev);
      }
    }
  }

  private completeContract(state: GameState, ev: ActiveEvent): void {
    ev.completed = true;
    const reward = ev.rewardCash ?? 65000;
    const player = state.companies.player;
    player.cash += reward;
    player.monthlyRevenue += reward;
    player.lastMonthBreakdown.contracts += reward;
    player.stats.contractsCompleted += 1;
    player.reputation = Math.min(100, player.reputation + 4);
    this.notify(state, `Contract complete! ${ev.title} (+$${reward.toLocaleString()})`, 'good');
    this.emit(state, { type: 'contract_complete', amount: reward, label: ev.title, soundCue: 'achievement' });
  }

  private checkCampaignProgress(state: GameState): void {
    const ch = this.config.campaign[state.currentChapterIndex];
    if (!ch) return;
    if (!ch.objectives.every((obj) => this.getObjectiveProgress(state, obj).done)) return;
    const player = state.companies.player;
    player.cash += ch.rewardCash;
    player.rp += ch.rewardRp;
    this.notify(state, `Chapter ${ch.number} Complete: ${ch.title}! +$${ch.rewardCash.toLocaleString()} & +${ch.rewardRp} RP`, 'good');
    this.emit(state, { type: 'chapter_complete', amount: ch.rewardCash, label: `Ch.${ch.number}: ${ch.title}`, soundCue: 'era' });
    if (state.currentChapterIndex + 1 >= this.config.campaign.length) {
      state.campaignComplete = true;
      this.notify(state, 'VICTOIRE! You built a national High-Speed French Rail Empire!', 'good');
    } else state.currentChapterIndex += 1;
  }

  private checkAchievements(state: GameState): void {
    for (const ach of this.config.achievements) {
      if (state.unlockedAchievements.includes(ach.id)) continue;
      if (this.getAchievementValue(state, ach) >= ach.target) {
        state.unlockedAchievements.push(ach.id);
        this.notify(state, `Achievement unlocked: ${ach.name}`, 'good');
        this.emit(state, { type: 'achievement', label: ach.name, soundCue: 'achievement' });
      }
    }
  }
}
