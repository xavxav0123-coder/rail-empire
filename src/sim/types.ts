export type TerrainType = 'sea' | 'plains' | 'forest' | 'desert' | 'mountain' | 'river';

export type FrenchRegionId =
  | 'ile_de_france'
  | 'hauts_de_france'
  | 'normandie'
  | 'bretagne'
  | 'pays_de_la_loire'
  | 'centre_val_de_loire'
  | 'grand_est'
  | 'bourgogne_franche_comte'
  | 'auvergne_rhone_alpes'
  | 'nouvelle_aquitaine'
  | 'occitanie'
  | 'paca'
  | 'corse'
  | 'west_germany'
  | 'north_italy'
  | 'south_england'
  | 'switzerland_li'
  | 'west_austria'
  | 'south_germany'
  | 'north_east_germany'
  | 'central_south_italy'
  | 'north_spain'
  | 'uk_midlands_north';

export type ContinentId = FrenchRegionId;

export type LineClass =
  | 'nonelec_120'
  | 'classic_160'
  | 'intercity_200'
  | 'lgv_320'
  | 'lgv_580'
  | 'mgv_620';

export type StartingRegionId = 'ile_de_france';

export type MaterialId = 'steel' | 'wood' | 'stone' | 'fuel' | 'electronics';

export type EraNumber = 1 | 2 | 3; // 1: Regional (TER), 2: InterCity (200), 3: High-Speed (LGV 320)

export type DifficultyId = 'scenic' | 'standard' | 'tycoon';

export type GameMode = 'campaign' | 'sandbox';

export type CompanyId = 'player' | 'ironclad' | 'atlas' | 'emerald';

export type StaffRole = 'engineer' | 'mechanic' | 'conductor' | 'dispatcher';

export type ResearchBranch = 'rolling_stock' | 'civil' | 'experience' | 'operations';

export type SpeedMultiplier = 0 | 1 | 2 | 4;

export interface Point2D {
  x: number;
  y: number;
}

export interface CityConfig {
  id: string;
  name: string;
  country: string; // department or region label
  continent: FrenchRegionId; // region id for expansion tracking
  x: number;
  y: number;
  lon: number;
  lat: number;
  population: number; // metro/urban area index (millions)
  prosperity: number; // 0.7..1.4 multiplier
  coastal?: boolean;
  isHub?: boolean;
}

export interface ContinentPolygonConfig {
  id: FrenchRegionId;
  name: string;
  countryCode?: string;
  isInternational?: boolean;
  lockedByDefault?: boolean;
  unlockCostCash?: number;
  unlockCostRp?: number;
  unlockMinCities?: number;
  unlockTechId?: string;
  description?: string;
  labelPos: Point2D;
  polygons: Point2D[][];
}

export interface InternationalCorridorConfig {
  id: string;
  name: string;
  fromCityId: string;
  toCityId: string;
  recommendedClass: LineClass;
  badge: string;
  regionRequired: FrenchRegionId;
}

export interface RiverConfig {
  id: string;
  name: string;
  points: Point2D[];
  width: number;
}

export interface RegionPresetConfig {
  id: StartingRegionId;
  name: string;
  subtitle: string;
  description: string;
  hubCityId: string;
  suggestedNeighborId: string;
  cameraCenter: Point2D;
  cameraZoom: number;
  difficultyTag: string;
  continent: FrenchRegionId;
}

export interface NeighborPolygonConfig {
  id: string;
  name: string;
  labelPos: Point2D;
  polygons: Point2D[][];
}

export interface WorldConfig {
  width: number;
  height: number;
  kmPerUnit: number;
  railCurvatureFactor: number;
  projection: {
    lonMin: number;
    lonMax: number;
    latMin: number;
    latMax: number;
    padX: number;
    padY: number;
  };
  gridCols: number;
  gridRows: number;
  /** Playable landmass polygons (France, Corsica, Switzerland/LI, W. Austria, Germany, N./Central/S. Italy, N. Spain, England) */
  landmasses: Point2D[][];
  /** Neighboring countries rendered softly behind playable areas */
  neighbors: NeighborPolygonConfig[];
  /** 13 French regions + 10 unlockable international regions */
  continents: ContinentPolygonConfig[];
  rivers: RiverConfig[];
  cities: CityConfig[];
  startingRegions: RegionPresetConfig[];
  biomes: Array<{
    type: 'desert' | 'mountain' | 'forest';
    x: number;
    y: number;
    rx: number;
    ry: number;
    strength?: number;
  }>;
  internationalCorridors?: InternationalCorridorConfig[];
}

export interface TrainConfig {
  id: string;
  name: string;
  manufacturer: string;
  era: EraNumber; // 1 = Regional/TER, 2 = InterCity 200, 3 = High-Speed LGV
  tierLabel: 'Regional' | 'InterCity' | 'High-Speed';
  subtitle: string;
  silhouette:
    | 'steam_141r'
    | 'steam_231'
    | 'diesel_bb67400'
    | 'dmu_x72500'
    | 'railbus'
    | 'ter_emu'
    | 'agc'
    | 'regiolis'
    | 'regio2n'
    | 'coradia_liner'
    | 'electric_bb9200'
    | 'loco_classic'
    | 'vectron'
    | 'oxygene'
    | 'renfe_101'
    | 'amtrak_acela'
    | 'tgv_001'
    | 'tgv_sud_est'
    | 'renfe_100'
    | 'tgv_classic'
    | 'thalys_pba'
    | 'thalys_pbka'
    | 'tgv_pos'
    | 'agv_575'
    | 'tgv_duplex'
    | 'tgv_dasye'
    | 'al_boraq'
    | 'tgv_2n2'
    | 'talgo_350'
    | 'eurostar_e300'
    | 'velaro_e'
    | 'tgv_m'
    | 'ktx_i'
    | 'talgo_avril'
    | 'velaro_e320'
    | 'velaro_novo'
    | 'frecciarossa'
    | 'tgv_v150'
    | 'transrapid_smt'
    | 'scmaglev_l0'
    | 'etr_610'
    | 'sbb_giruno'
    | 'ice_1'
    | 'ice_4'
    | 'ice_3'
    | 'etr_485'
    | 'etr_500'
    | 'etr_600'
    | 'tgv_m_plus';
  powerType: 'steam' | 'diesel' | 'turbine' | 'bimode' | 'electric' | 'maglev';
  colorAccent: string;
  liverySecondary: string;
  liveryStripe: string;
  /** Real verified rolling-stock specs */
  cars: number;
  lengthMeters: number;
  powerKw: number;
  massTonnes: number;
  doubleDeck: boolean;
  hasPowerCars: boolean;
  isLocoHauled: boolean;
  accelMs2: number;
  brakeMs2: number;
  sourceNote: string;
  cost: number;
  materials: Partial<Record<MaterialId, number>>;
  speedKmh: number;
  maxSpeedOnNonElecKmh?: number;
  capacity: number;
  comfort: number; // 0..100
  reliability: number; // 0..1
  fuelUse: number; // energy/fuel units per 100 km
  maintenancePerMonth: number;
  electrified: boolean;
  requiresLgv?: boolean;
  requiresLgv580?: boolean;
  requiresMgv620?: boolean;
  unlockTechId?: string;
}

export interface MaterialConfig {
  id: MaterialId;
  name: string;
  unit: string;
  basePrice: number;
  minPriceMult: number;
  maxPriceMult: number;
  meanReversion: number;
  volatility: number;
  seasonalAmp: number;
  seasonalPeriodMonths: number;
  seasonalPhase: number;
  color: string;
  description: string;
}

export interface ResearchNodeConfig {
  id: string;
  name: string;
  branch: ResearchBranch;
  era: EraNumber;
  tier: 1 | 2 | 3 | 4 | 5;
  costCash: number;
  costRp: number;
  requires: string[];
  description: string;
  effects: {
    trackCostMult?: number;
    mountainSpeedBonus?: number;
    bridgeSpeedBonus?: number;
    seaTunnelUnlock?: boolean;
    intercity200Unlock?: boolean;
    lgv320Unlock?: boolean;
    lgv580Unlock?: boolean;
    mgv620Unlock?: boolean;
    maxTrackRangeBonus?: number;
    trainSpeedBonus?: number;
    trainReliabilityBonus?: number;
    trainComfortBonus?: number;
    fuelEfficiencyBonus?: number;
    boardingSpeedBonus?: number;
    fareYieldBonus?: number;
    maintenanceCostMult?: number;
    warehouseBonus?: number;
    loanRateBonus?: number;
    rpMonthlyBonus?: number;
    unlockEra?: EraNumber;
    stationRentBonus?: number;
  };
}

export interface RivalConfig {
  id: Exclude<CompanyId, 'player'>;
  name: string;
  shortName: string;
  strategy: 'express' | 'budget' | 'international' | 'luxury';
  description: string;
  color: string;
  accentColor: string;
  lineStyle: 'dashed' | 'dotted' | 'double';
  symbol: 'triangle' | 'square' | 'hexagon';
  startRegionPreference: StartingRegionId[];
  fareMultiplier: number;
  expansionAggression: number;
  researchPriority: number;
  comfortTarget: number;
  speedTarget: number;
  startingCashMult: number;
}

export interface CampaignObjective {
  id: string;
  type:
    | 'tracks_built'
    | 'trains_owned'
    | 'passengers_carried'
    | 'cumulative_profit'
    | 'bridges_or_tunnels'
    | 'cities_connected'
    | 'station_level'
    | 'techs_researched'
    | 'materials_traded'
    | 'staff_hired'
    | 'contracts_completed'
    | 'net_worth'
    | 'era_train_owned'
    | 'continents_connected'
    | 'lgv_built'
    | 'contested_route_share';
  target: number;
  label: string;
  era?: EraNumber;
}

export interface CampaignChapterConfig {
  id: string;
  number: number;
  title: string;
  yearTarget: number;
  era: EraNumber;
  summary: string;
  rewardCash: number;
  rewardRp: number;
  objectives: CampaignObjective[];
}

export interface AchievementConfig {
  id: string;
  name: string;
  description: string;
  category: 'growth' | 'engineering' | 'economy' | 'rivalry' | 'global' | 'mastery';
  icon: string;
  metric:
    | 'tracks_built'
    | 'cities_connected'
    | 'passengers_carried'
    | 'cumulative_profit'
    | 'net_worth'
    | 'bridges_built'
    | 'tunnels_built'
    | 'sea_crossings'
    | 'station_max_level'
    | 'techs_researched'
    | 'materials_traded'
    | 'market_profit'
    | 'contracts_completed'
    | 'staff_hired'
    | 'trains_owned'
    | 'era_reached'
    | 'continents_connected'
    | 'debt_recovered'
    | 'debt_free_net_worth'
    | 'campaign_chapter'
    | 'campaign_complete'
    | 'breakdowns_repaired'
    | 'festival_served'
    | 'storms_weathered'
    | 'routes_active'
    | 'longest_route_km'
    | 'rival_share_lead'
    | 'lgv_built'
    | 'speed_4x_profit';
  target: number;
}

export interface EventTemplateConfig {
  id: string;
  kind: 'storm' | 'market' | 'festival' | 'contract';
  title: string;
  description: string;
  durationMonths: number;
  weight: number;
  minEra: EraNumber;
  weatherType?: 'blizzard' | 'monsoon' | 'sandstorm' | 'hurricane';
  speedMult?: number;
  fuelMult?: number;
  materialMultipliers?: Partial<Record<MaterialId, number>>;
  demandMult?: number;
  contractGoalType?: 'connect_pair' | 'carry_from_city' | 'build_bridge';
  contractRewardBase?: number;
}

export interface DifficultyConfig {
  id: DifficultyId;
  name: string;
  description: string;
  startingCash: number;
  startingMaterials: Record<MaterialId, number>;
  buildCostMult: number;
  revenueMult: number;
  demandMult: number;
  rivalSpeedMult: number;
  rivalStartingCashMult: number;
  loanApr: number;
  breakdownMult: number;
  maintenanceMult: number;
  eventSeverityMult: number;
}

export interface LineClassSpec {
  id: LineClass;
  name: string;
  shortName: string;
  speedLimitKmh: number;
  costMult: number;
  elecMult: number;
  electrified: boolean;
  description: string;
  color: string;
}

export interface EraConfig {
  era: EraNumber;
  name: string;
  startYear: number;
  unlockTechId?: string;
  demandScale: number;
  fareScale: number;
  speedRef: number;
  woodFactor: number;
  maxTrackKm: number;
  accentColor: string;
}

export interface BalanceConfig {
  secondsPerPeriodAt1x: number; // game minutes per accounting period (e.g., 180 min = 3 game hours)
  stationStopGameMinutes: number; // dwell time in game minutes (real seconds at 1x)
  startYear: number;
  sellSpread: number;
  trainResaleFactor: number;
  baseWarehouseCapacity: number;
  warehouseUpgradeBonus: number;
  baseMaxTrackKm: number;
  maxShortSeaStraitKm: number;
  maxSubseaTunnelKm: number;
  maxIntercontinentalKm: number;
  baseTrackCost: number;
  trackCostPerKm: number;
  lineClasses: Record<LineClass, LineClassSpec>;
  terrain: Record<
    TerrainType,
    {
      label: string;
      costMult: number;
      speedMult: number;
      steelPerKm: number;
      woodPerKm: number;
      stonePerKm: number;
      elecPerKm: number;
    }
  >;
  stationLevels: Array<{
    level: number;
    name: string;
    upgradeCost: number;
    platforms: number;
    capacity: number;
    boardingRate: number;
    comfortBonus: number;
    demandBonus: number;
    monthlyRent: number;
    monthlyUpkeep: number;
  }>;
  stationOps: {
    newStationBaseCost: number;
    newStationPerExistingCost: number;
    terminusCostMult: number;
    typeChangeCostBase: number;
    typeChangeCostPerLevel: number;
    relocateBaseCost: number;
    relocateCostPerLevel: number;
    relocateCostPerUnit: number;
    relocateCostPerTrack: number;
    terminusReverseExtraMinutes: number;
    maxStationsPerCityPerCompany: number;
    detailZoomThreshold: number;
    maxOffsetRadius: number;
  };
  staffRoles: Record<
    StaffRole,
    {
      name: string;
      hireCost: number;
      monthlySalary: number;
      bonusPerStaff: number;
      maxCount: number;
      description: string;
    }
  >;
  loans: Array<{
    id: string;
    name: string;
    principal: number;
    aprOffset: number;
  }>;
  bailout: {
    bondCash: number;
    graceMonths: number;
    cooldownMonths: number;
    mailCharterBase: number;
    mailCharterPerStation: number;
    mailCharterExitCash: number;
  };
  demand: {
    gravityConstant: number;
    popExponent: number;
    distanceDivisor: number;
    distanceExponent: number;
    fareBase: number;
    farePerKm: number;
    priceElasticity: number;
    maxWaitingFactor: number;
  };
  eras: EraConfig[];
  playerCompany: {
    name: string;
    color: string;
    accentColor: string;
    symbol: 'diamond';
  };
}

// ---------------------------------------------------------------------------
// Live Mutable Simulation State
// ---------------------------------------------------------------------------

export interface TerrainBreakdown {
  distanceKm: number;
  lineClass: LineClass;
  speedLimitKmh: number;
  ratios: Record<TerrainType, number>;
  hasBridge: boolean;
  hasTunnel: boolean;
  hasSeaCrossing: boolean;
  structureType: 'surface' | 'bridge' | 'tunnel' | 'sea_bridge' | 'subsea_tunnel';
  samples: Array<{ x: number; y: number; terrain: TerrainType }>;
  waypoints: Point2D[];
  cashCost: number;
  materials: Record<MaterialId, number>;
  avgSpeedMult: number;
}

export interface TrackSegment {
  id: string;
  companyId: CompanyId;
  cityA: string;
  cityB: string;
  distanceKm: number;
  lineClass: LineClass;
  speedLimitKmh: number;
  ratios: Record<TerrainType, number>;
  structureType: TerrainBreakdown['structureType'];
  hasBridge: boolean;
  hasTunnel: boolean;
  hasSeaCrossing: boolean;
  waypoints: Point2D[];
  avgSpeedMult: number;
  condition: number; // 0..100
  electrified: boolean;
  builtMonth: number;
  buildCost: number;
  monthlyPassengers: number;
  monthlyRevenue: number;
}

export type StationType = 'through' | 'terminus';

export interface StationState {
  cityId: string;
  companyId: CompanyId;
  level: number;
  builtMonth: number;
}

export interface DetailedStation {
  id: string;
  cityId: string;
  companyId: CompanyId;
  name: string;
  stationType: StationType;
  level: number;
  platforms: number;
  offsetX: number;
  offsetY: number;
  angle: number;
  builtMonth: number;
  relocatedCount?: number;
}

export interface WaitingGroup {
  destinationId: string;
  count: number;
  avgWaitMonths: number;
}

export interface CityState {
  cityId: string;
  waiting: WaitingGroup[];
  servedTotal: number;
  servedThisMonth: number;
  festivalBoost: number;
  prosperityMod: number;
}

export interface RouteState {
  id: string;
  companyId: CompanyId;
  name: string;
  cityIds: string[];
  /** Parallel array mapping each route stop index to a DetailedStation.id in that city */
  stationIds?: string[];
  loop: boolean;
  fareMultiplier: number;
  active: boolean;
  monthlyPassengers: number;
  monthlyRevenue: number;
  monthlyFuelCost: number;
  totalPassengers: number;
  totalRevenue: number;
  createdMonth: number;
}

export interface TrainOnboardGroup {
  destinationId: string;
  originId: string;
  count: number;
  farePerPassenger: number;
}

export type TrainMotionPhase = 'stopped' | 'accelerating' | 'cruising' | 'braking' | 'broken' | 'depot';

export interface TrainState {
  id: string;
  companyId: CompanyId;
  modelId: string;
  name: string;
  routeId: string | null;
  stopIndex: number;
  direction: 1 | -1;
  segmentProgress: number; // 0..1 along current segment
  currentCityId: string;
  targetCityId: string;
  speedKmh: number; // live instantaneous speed!
  lineSpeedLimitKmh: number; // current track limit
  targetSpeedKmh: number; // min(model.topSpeed, lineLimit, terrainLimit, weatherLimit)
  motionPhase: TrainMotionPhase;
  distanceRemainingKm: number;
  etaGameMinutes: number;
  x: number;
  y: number;
  angle: number;
  passengers: TrainOnboardGroup[];
  passengerCount: number;
  condition: number;
  brokenDown: boolean;
  repairProgress: number;
  breakdownCount: number;
  dwellTimer: number; // game minutes remaining at station
  reversingAtStationId?: string | null;
  lifetimePassengers: number;
  lifetimeRevenue: number;
  distanceTraveledKm: number;
  purchasedMonth: number;
}

export interface LoanState {
  id: string;
  name: string;
  principal: number;
  remaining: number;
  apr: number;
  graceMonthsLeft: number;
  isRestructuring?: boolean;
}

export interface MarketState {
  prices: Record<MaterialId, number>;
  history: Record<MaterialId, number[]>;
  activeMultipliers: Record<MaterialId, number>;
}

export interface MonthlySnapshot {
  monthIndex: number;
  year: number;
  month: number;
  revenue: number;
  expenses: number;
  profit: number;
  cash: number;
  netWorth: number;
  passengers: number;
}

export interface CompanyStats {
  tracksBuilt: number;
  lgvSegmentsBuilt: number;
  bridgesBuilt: number;
  tunnelsBuilt: number;
  seaCrossingsBuilt: number;
  materialsTraded: number;
  marketProfit: number;
  contractsCompleted: number;
  breakdownsRepaired: number;
  festivalsServed: number;
  stormsWeathered: number;
  totalPassengers: number;
  totalRevenue: number;
  totalExpenses: number;
  cumulativeProfit: number;
  longestRouteKm: number;
  maxDebtRecovered: number;
  usedRestructuring: boolean;
  hitNegativeCash: boolean;
  achieved4xProfit: boolean;
}

export interface CompanyState {
  id: CompanyId;
  name: string;
  cash: number;
  materials: Record<MaterialId, number>;
  warehouseCapacity: number;
  autoBuyShortage: boolean;
  reputation: number;
  rp: number;
  unlockedTechs: string[];
  unlockedRegions?: FrenchRegionId[];
  eraReached: EraNumber;
  staff: Record<StaffRole, number>;
  maintenanceBudget: number;
  researchBudget: number;
  loans: LoanState[];
  bailoutCooldownMonths: number;
  mailCharterActive: boolean;
  stations: Record<string, StationState>;
  monthlyRevenue: number;
  monthlyExpenses: number;
  monthlyPassengers: number;
  lastMonthRevenue: number;
  lastMonthExpenses: number;
  lastMonthProfit: number;
  lastMonthPassengers: number;
  lastMonthBreakdown: {
    fares: number;
    stationRent: number;
    mailCharter: number;
    contracts: number;
    maintenance: number;
    fuel: number;
    salaries: number;
    interest: number;
    research: number;
  };
  history: MonthlySnapshot[];
  stats: CompanyStats;
  aiNextDecisionMonth: number;
}

export interface ActiveEvent {
  id: string;
  templateId: string;
  kind: EventTemplateConfig['kind'];
  title: string;
  description: string;
  startMonth: number;
  endMonth: number;
  continent?: FrenchRegionId;
  cityId?: string;
  cityBId?: string;
  weatherType?: EventTemplateConfig['weatherType'];
  speedMult?: number;
  fuelMult?: number;
  materialMultipliers?: Partial<Record<MaterialId, number>>;
  demandMult?: number;
  rewardCash?: number;
  contractGoalType?: EventTemplateConfig['contractGoalType'];
  targetCount?: number;
  progressCount?: number;
  completed?: boolean;
  failed?: boolean;
}

export interface SimVisualEvent {
  id: number;
  type:
    | 'fare_popup'
    | 'build_track'
    | 'build_station'
    | 'buy_train'
    | 'breakdown'
    | 'repair'
    | 'event_start'
    | 'contract_complete'
    | 'achievement'
    | 'chapter_complete'
    | 'era_unlock'
    | 'bailout';
  x?: number;
  y?: number;
  amount?: number;
  label: string;
  color?: string;
  companyId?: CompanyId;
  soundCue?:
    | 'coin'
    | 'build'
    | 'whistle'
    | 'upgrade'
    | 'breakdown'
    | 'repair'
    | 'alert'
    | 'achievement'
    | 'era'
    | 'click'
    | 'error';
}

export interface GameSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  colorblindSymbols: boolean;
  reducedMotion: boolean;
  dayNightEnabled: boolean;
  weatherEnabled: boolean;
  autosaveEnabled: boolean;
  tutorialEnabled: boolean;
  visibleCompanies?: Record<CompanyId, boolean>;
}

export interface GameState {
  version: number;
  seed: number;
  rngState: number;
  mode: GameMode;
  difficulty: DifficultyId;
  startingRegion: StartingRegionId;
  includeRivals: boolean;
  /** Accounting period counter (every 3 game hours = 1 period!) */
  monthIndex: number;
  monthProgress: number; // 0..1 within current period
  /** Real game clock: at 1x, 1 real second = 1 game minute! */
  gameMinutesTotal: number;
  dayNumber: number; // starts at Day 1
  minuteOfDay: number; // 0..1440
  year: number;
  month: number;
  dayOfYear: number;
  timeOfDay: number; // 0..1 synchronized to minuteOfDay / 1440
  speed: SpeedMultiplier;
  currentChapterIndex: number;
  campaignComplete: boolean;
  unlockedAchievements: string[];
  tutorialStep: number;
  companies: Record<CompanyId, CompanyState>;
  tracks: TrackSegment[];
  routes: RouteState[];
  trains: TrainState[];
  stationNodes?: DetailedStation[];
  cities: Record<string, CityState>;
  market: MarketState;
  activeEvents: ActiveEvent[];
  notifications: Array<{
    id: number;
    monthIndex: number;
    text: string;
    tone: 'info' | 'good' | 'warn' | 'bad';
  }>;
  nextEntityId: number;
  nextEventFxId: number;
  totalElapsedRealSec: number;
  savedAtIso?: string;
}

export interface GameConfigBundle {
  world: WorldConfig;
  trains: TrainConfig[];
  materials: MaterialConfig[];
  research: ResearchNodeConfig[];
  rivals: RivalConfig[];
  campaign: CampaignChapterConfig[];
  achievements: AchievementConfig[];
  events: EventTemplateConfig[];
  difficulties: DifficultyConfig[];
  balance: BalanceConfig;
}

export interface SaveSlotMeta {
  slot: number;
  empty: boolean;
  savedAtIso?: string;
  companyName?: string;
  mode?: GameMode;
  difficulty?: DifficultyId;
  region?: StartingRegionId;
  year?: number;
  month?: number;
  dayNumber?: number;
  cash?: number;
  netWorth?: number;
  chapter?: number;
  citiesConnected?: number;
}
