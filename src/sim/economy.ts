import type {
  CompanyId,
  CompanyState,
  EraNumber,
  GameConfigBundle,
  GameState,
  MaterialId,
  StaffRole,
} from './types.ts';
import { nextNormal } from './rng.ts';
import { getDifficultyConfig, getEraConfig, getTrainConfig } from './config.ts';
import { distanceBetweenKm } from './terrain.ts';

export const MATERIAL_IDS: readonly MaterialId[] = [
  'steel',
  'wood',
  'stone',
  'fuel',
  'electronics',
];

export interface AggregatedTechEffects {
  trackCostMult: number;
  mountainSpeedBonus: number;
  bridgeSpeedBonus: number;
  seaTunnelUnlock: boolean;
  intercity200Unlock: boolean;
  lgv320Unlock: boolean;
  lgv580Unlock: boolean;
  mgv620Unlock: boolean;
  maxTrackRangeBonus: number;
  trainSpeedBonus: number;
  trainReliabilityBonus: number;
  trainComfortBonus: number;
  fuelEfficiencyBonus: number;
  boardingSpeedBonus: number;
  fareYieldBonus: number;
  maintenanceCostMult: number;
  warehouseBonus: number;
  loanRateBonus: number;
  rpMonthlyBonus: number;
  stationRentBonus: number;
  unlockedEraMax: EraNumber;
}

export function getResearchEffects(
  company: CompanyState,
  config: GameConfigBundle
): AggregatedTechEffects {
  const out: AggregatedTechEffects = {
    trackCostMult: 1,
    mountainSpeedBonus: 0,
    bridgeSpeedBonus: 0,
    seaTunnelUnlock: false,
    intercity200Unlock: false,
    lgv320Unlock: false,
    lgv580Unlock: false,
    mgv620Unlock: false,
    maxTrackRangeBonus: 0,
    trainSpeedBonus: 0,
    trainReliabilityBonus: 0,
    trainComfortBonus: 0,
    fuelEfficiencyBonus: 0,
    boardingSpeedBonus: 0,
    fareYieldBonus: 0,
    maintenanceCostMult: 1,
    warehouseBonus: 0,
    loanRateBonus: 0,
    rpMonthlyBonus: 0,
    stationRentBonus: 0,
    unlockedEraMax: 1,
  };

  for (const techId of company.unlockedTechs) {
    const node = config.research.find((r) => r.id === techId);
    if (!node) continue;
    const fx = node.effects;
    if (fx.trackCostMult) out.trackCostMult *= fx.trackCostMult;
    if (fx.mountainSpeedBonus) out.mountainSpeedBonus += fx.mountainSpeedBonus;
    if (fx.bridgeSpeedBonus) out.bridgeSpeedBonus += fx.bridgeSpeedBonus;
    if (fx.seaTunnelUnlock) out.seaTunnelUnlock = true;
    if (fx.intercity200Unlock) out.intercity200Unlock = true;
    if (fx.lgv320Unlock) out.lgv320Unlock = true;
    if (fx.lgv580Unlock) out.lgv580Unlock = true;
    if (fx.mgv620Unlock) out.mgv620Unlock = true;
    if (fx.maxTrackRangeBonus) out.maxTrackRangeBonus += fx.maxTrackRangeBonus;
    if (fx.trainSpeedBonus) out.trainSpeedBonus += fx.trainSpeedBonus;
    if (fx.trainReliabilityBonus) out.trainReliabilityBonus += fx.trainReliabilityBonus;
    if (fx.trainComfortBonus) out.trainComfortBonus += fx.trainComfortBonus;
    if (fx.fuelEfficiencyBonus) out.fuelEfficiencyBonus += fx.fuelEfficiencyBonus;
    if (fx.boardingSpeedBonus) out.boardingSpeedBonus += fx.boardingSpeedBonus;
    if (fx.fareYieldBonus) out.fareYieldBonus += fx.fareYieldBonus;
    if (fx.maintenanceCostMult) out.maintenanceCostMult *= fx.maintenanceCostMult;
    if (fx.warehouseBonus) out.warehouseBonus += fx.warehouseBonus;
    if (fx.loanRateBonus) out.loanRateBonus += fx.loanRateBonus;
    if (fx.rpMonthlyBonus) out.rpMonthlyBonus += fx.rpMonthlyBonus;
    if (fx.stationRentBonus) out.stationRentBonus += fx.stationRentBonus;
    if (fx.unlockEra && fx.unlockEra > out.unlockedEraMax) out.unlockedEraMax = fx.unlockEra;
  }
  return out;
}

export interface StaffBonusTotals {
  speedBonus: number;
  fuelEfficiencyBonus: number;
  reliabilityBonus: number;
  repairSpeedBonus: number;
  comfortBonus: number;
  fareYieldBonus: number;
  boardingBonus: number;
  totalSalaries: number;
}

export function getStaffBonuses(
  company: CompanyState,
  config: GameConfigBundle
): StaffBonusTotals {
  const roles = config.balance.staffRoles;
  const eng = company.staff.engineer ?? 0;
  const mech = company.staff.mechanic ?? 0;
  const cond = company.staff.conductor ?? 0;
  const disp = company.staff.dispatcher ?? 0;
  return {
    speedBonus: eng * roles.engineer.bonusPerStaff,
    fuelEfficiencyBonus: eng * roles.engineer.bonusPerStaff * 0.75,
    reliabilityBonus: mech * roles.mechanic.bonusPerStaff,
    repairSpeedBonus: mech * 0.16,
    comfortBonus: cond * roles.conductor.bonusPerStaff * 100,
    fareYieldBonus: cond * roles.conductor.bonusPerStaff * 0.75,
    boardingBonus: disp * roles.dispatcher.bonusPerStaff,
    totalSalaries:
      eng * roles.engineer.monthlySalary +
      mech * roles.mechanic.monthlySalary +
      cond * roles.conductor.monthlySalary +
      disp * roles.dispatcher.monthlySalary,
  };
}

export function getTotalStoredMaterials(company: CompanyState): number {
  return MATERIAL_IDS.reduce((sum, id) => sum + (company.materials[id] ?? 0), 0);
}

/** Modern progression tier (1: Regional/TER, 2: InterCity 200, 3: High-Speed LGV 320). */
export function getCompanyEra(company: CompanyState, _state: GameState, config: GameConfigBundle): EraNumber {
  const techEra = getResearchEffects(company, config).unlockedEraMax;
  return Math.min(3, Math.max(company.eraReached, techEra)) as EraNumber;
}

export function getReferenceFare(
  distanceKm: number,
  era: EraNumber,
  config: GameConfigBundle
): number {
  const eraCfg = getEraConfig(config, era);
  return (config.balance.demand.fareBase + config.balance.demand.farePerKm * distanceKm) * eraCfg.fareScale;
}

export function computeBaseDemand(
  state: GameState,
  cityAId: string,
  cityBId: string,
  config: GameConfigBundle
): number {
  const cityA = config.world.cities.find((c) => c.id === cityAId);
  const cityB = config.world.cities.find((c) => c.id === cityBId);
  if (!cityA || !cityB || cityA.id === cityB.id) return 0;

  const dKm = distanceBetweenKm(cityA, cityB, config.world);
  const diff = getDifficultyConfig(config, state.difficulty);
  const playerEra = getEraConfig(config, state.companies.player.eraReached);
  const dCfg = config.balance.demand;

  const stA = state.cities[cityAId];
  const stB = state.cities[cityBId];
  const festivalMult = Math.max(stA?.festivalBoost ?? 1, stB?.festivalBoost ?? 1);

  const popProd = Math.max(0.08, cityA.population * cityA.prosperity * cityB.population * cityB.prosperity);
  const gravity =
    dCfg.gravityConstant *
    playerEra.demandScale *
    diff.demandMult *
    festivalMult *
    (Math.pow(popProd, dCfg.popExponent) / (Math.pow(dKm / dCfg.distanceDivisor, dCfg.distanceExponent) + 0.45));

  return Math.max(6, Math.min(950, gravity));
}

export interface CompetingService {
  companyId: CompanyId;
  fareMultiplier: number;
  speedIndex: number;
  comfortIndex: number;
  reliabilityIndex: number;
  reputation: number;
}

export function splitDemandByCompetition(
  baseDemand: number,
  services: CompetingService[],
  priceElasticity: number
): Record<string, number> {
  const shares: Record<string, number> = {};
  if (services.length === 0) return shares;
  if (services.length === 1) {
    const s = services[0];
    const priceFactor = Math.max(0.08, Math.exp(-priceElasticity * (s.fareMultiplier - 1)));
    const qualityFactor = 0.45 + 0.35 * s.speedIndex + 0.30 * s.comfortIndex + 0.25 * s.reliabilityIndex;
    shares[s.companyId] = baseDemand * priceFactor * qualityFactor;
    return shares;
  }

  const utilities = services.map(
    (s) =>
      1.6 * s.speedIndex +
      1.1 * s.comfortIndex +
      1.2 * s.reliabilityIndex -
      2.1 * (s.fareMultiplier - 1) +
      0.5 * (s.reputation / 100)
  );
  const maxU = Math.max(...utilities);
  const expVals = utilities.map((u) => Math.exp(u - maxU));
  const sumExp = expVals.reduce((a, b) => a + b, 0) || 1;

  for (let i = 0; i < services.length; i++) {
    const s = services[i];
    const logitShare = expVals[i] / sumExp;
    const priceFactor = Math.max(0.12, Math.exp(-priceElasticity * (s.fareMultiplier - 1)));
    const marketSizeMod = Math.max(0.32, (priceFactor + 0.5) / 1.5);
    shares[s.companyId] = baseDemand * logitShare * marketSizeMod;
  }
  return shares;
}

export function computeNetWorth(
  state: GameState,
  companyId: CompanyId,
  config: GameConfigBundle
): number {
  const company = state.companies[companyId];
  if (!company) return 0;

  let total = company.cash;
  for (const id of MATERIAL_IDS) {
    total += (company.materials[id] ?? 0) * state.market.prices[id] * config.balance.sellSpread;
  }
  for (const t of state.tracks) {
    if (t.companyId === companyId) {
      total += t.buildCost * 0.7 * (0.4 + 0.6 * (t.condition / 100));
    }
  }
  for (const tr of state.trains) {
    if (tr.companyId === companyId) {
      const cfg = getTrainConfig(config, tr.modelId);
      if (cfg) {
        total += cfg.cost * config.balance.trainResaleFactor * (0.5 + 0.5 * (tr.condition / 100));
      }
    }
  }
  const detailedStations = (state.stationNodes ?? []).filter((s) => s.companyId === companyId);
  if (detailedStations.length > 0) {
    const ops = config.balance.stationOps;
    for (const st of detailedStations) {
      total += ops.newStationBaseCost * 0.55;
      for (let lv = 2; lv <= st.level; lv++) {
        const spec = config.balance.stationLevels.find((s) => s.level === lv);
        if (spec) total += spec.upgradeCost * 0.75;
      }
    }
  } else {
    for (const st of Object.values(company.stations)) {
      for (let lv = 2; lv <= st.level; lv++) {
        const spec = config.balance.stationLevels.find((s) => s.level === lv);
        if (spec) total += spec.upgradeCost * 0.75;
      }
    }
  }
  for (const loan of company.loans) {
    total -= loan.remaining;
  }
  return Math.round(total);
}

export function advanceMarketPrices(state: GameState, config: GameConfigBundle): void {
  const multipliers: Record<MaterialId, number> = {
    steel: 1,
    wood: 1,
    stone: 1,
    fuel: 1,
    electronics: 1,
  };
  for (const ev of state.activeEvents) {
    if (ev.completed || ev.failed || !ev.materialMultipliers) continue;
    for (const id of MATERIAL_IDS) {
      const m = ev.materialMultipliers[id];
      if (m !== undefined) multipliers[id] *= m;
    }
  }
  state.market.activeMultipliers = multipliers;

  for (const mat of config.materials) {
    const cur = state.market.prices[mat.id] ?? mat.basePrice;
    const seasonal =
      1 +
      mat.seasonalAmp *
        Math.sin((2 * Math.PI * state.monthIndex) / Math.max(6, mat.seasonalPeriodMonths) + mat.seasonalPhase);
    const target = mat.basePrice * multipliers[mat.id] * seasonal;
    const shock = nextNormal(state) * mat.volatility * mat.basePrice;
    const next = cur + mat.meanReversion * (target - cur) + shock;
    const clamped = Math.max(
      mat.basePrice * mat.minPriceMult,
      Math.min(mat.basePrice * mat.maxPriceMult, next)
    );
    const rounded = Math.round(clamped);
    state.market.prices[mat.id] = rounded;
    const hist = state.market.history[mat.id];
    hist.push(rounded);
    if (hist.length > 30) hist.shift();
  }
}

export function getStaffCountTotal(company: CompanyState): number {
  const roles: StaffRole[] = ['engineer', 'mechanic', 'conductor', 'dispatcher'];
  return roles.reduce((s, r) => s + (company.staff[r] ?? 0), 0);
}
