import type {
  CompanyId,
  ContinentId,
  GameConfigBundle,
  GameState,
  LineClass,
  MaterialId,
  RivalConfig,
  RouteState,
  StaffRole,
} from './types.ts';
import type { TerrainMap } from './terrain.ts';
import { distanceBetweenKm, evaluateTrackProposal } from './terrain.ts';
import { getCompanyConnectedCities, getTrackBetween } from './graph.ts';
import { getDifficultyConfig, getEraConfig, getTrainConfig } from './config.ts';
import { getResearchEffects } from './economy.ts';
import { nextInt } from './rng.ts';

export interface AiCommandCallbacks {
  buyMaterial: (companyId: CompanyId, materialId: MaterialId, qty: number) => boolean;
  buildTrack: (companyId: CompanyId, cityA: string, cityB: string, lineClass?: LineClass) => boolean;
  upgradeTrack: (companyId: CompanyId, trackId: string, targetClass: LineClass) => boolean;
  getTrackUpgradeCost: (companyId: CompanyId, trackId: string, targetClass: LineClass) => number;
  buyTrain: (companyId: CompanyId, modelId: string, cityId: string) => string | null;
  sellTrain: (companyId: CompanyId, trainId: string) => boolean;
  createRoute: (companyId: CompanyId, cityIds: string[], name: string, fareMultiplier: number) => string | null;
  assignTrainToRoute: (companyId: CompanyId, trainId: string, routeId: string) => boolean;
  updateRouteFare: (companyId: CompanyId, routeId: string, fareMultiplier: number) => boolean;
  upgradeStation: (companyId: CompanyId, cityId: string) => boolean;
  unlockRegion: (companyId: CompanyId, regionId: ContinentId) => boolean;
  canUnlockRegion: (companyId: CompanyId, regionId: ContinentId) => { unlocked: boolean; canUnlock: boolean; cashReq: number; rpReq: number };
  researchTech: (companyId: CompanyId, techId: string) => boolean;
  repairTrain: (companyId: CompanyId, trainId: string) => boolean;
  hireStaff: (companyId: CompanyId, role: StaffRole) => boolean;
  fireStaff: (companyId: CompanyId, role: StaffRole) => boolean;
  takeLoan: (companyId: CompanyId, loanTemplateId: string) => boolean;
  repayLoan: (companyId: CompanyId, loanId: string, amount?: number) => boolean;
  getNetWorth: (companyId: CompanyId) => number;
}

const OFFSET_MAP: Record<CompanyId, number> = {
  player: 0,
  ironclad: -9,
  atlas: 9,
  emerald: 17,
};

function isRouteElectrified(state: GameState, companyId: CompanyId, route: RouteState): boolean {
  for (let i = 0; i < route.cityIds.length - 1; i++) {
    const seg = getTrackBetween(state, companyId, route.cityIds[i], route.cityIds[i + 1]);
    if (!seg || seg.lineClass === 'nonelec_120' || seg.electrified === false) {
      return false;
    }
  }
  return true;
}

function isRouteMaglev(state: GameState, companyId: CompanyId, route: RouteState): boolean {
  let sawAny = false;
  for (let i = 0; i < route.cityIds.length - 1; i++) {
    const seg = getTrackBetween(state, companyId, route.cityIds[i], route.cityIds[i + 1]);
    if (!seg) continue;
    sawAny = true;
    if (seg.lineClass !== 'mgv_620') return false;
  }
  return sawAny;
}

function getRouteMaxLineClass(state: GameState, companyId: CompanyId, route: RouteState): LineClass {
  const rank: Record<string, number> = {
    nonelec_120: 0,
    classic_160: 1,
    intercity_200: 2,
    lgv_320: 3,
    lgv_580: 4,
    mgv_620: 5,
  };
  let best: LineClass = 'classic_160';
  let bestRank = -1;
  for (let i = 0; i < route.cityIds.length - 1; i++) {
    const seg = getTrackBetween(state, companyId, route.cityIds[i], route.cityIds[i + 1]);
    if (!seg) continue;
    const r = rank[seg.lineClass] ?? 1;
    if (r > bestRank) {
      bestRank = r;
      best = seg.lineClass;
    }
  }
  return best;
}

function isContestedPair(state: GameState, myId: CompanyId, cityA: string, cityB: string): boolean {
  for (const r of state.routes) {
    if (r.companyId === myId || !r.active) continue;
    if (r.cityIds.includes(cityA) && r.cityIds.includes(cityB)) return true;
  }
  return false;
}

function playerServesPair(state: GameState, cityA: string, cityB: string): boolean {
  return state.routes.some(
    (r) => r.companyId === 'player' && r.active && r.cityIds.includes(cityA) && r.cityIds.includes(cityB)
  );
}

/**
 * Steps one AI rival operator using the exact same costs, research gates,
 * region unlock fees, train compatibility rules, loans, and fares as the player.
 * Zero free money is ever granted.
 */
export function runRivalAiTurn(
  state: GameState,
  rival: RivalConfig,
  terrainMap: TerrainMap,
  config: GameConfigBundle,
  cb: AiCommandCallbacks
): void {
  const company = state.companies[rival.id];
  if (!company) return;
  if (state.monthIndex < company.aiNextDecisionMonth) return;

  const diff = getDifficultyConfig(config, state.difficulty);
  // Difficulty controls how smart, responsive, and aggressive rivals are
  const isScenic = state.difficulty === 'scenic';
  const isTycoon = state.difficulty === 'tycoon';
  const smartness = isTycoon ? 1.25 : isScenic ? 0.72 : 1.0;

  const intervalMonths = Math.max(
    1,
    Math.round(3.6 / Math.max(0.5, rival.expansionAggression * diff.rivalSpeedMult))
  );
  company.aiNextDecisionMonth = state.monthIndex + intervalMonths + nextInt(state, 0, isTycoon ? 1 : 2);

  // 1) Emergency liquidity & debt hygiene (same rules as player: normal loans, selling idle trains, no bailouts!)
  const netWorth = cb.getNetWorth(rival.id);
  const totalDebt = company.loans.reduce((s, l) => s + l.remaining, 0);
  const rivalTrains = state.trains.filter((t) => t.companyId === rival.id);
  const rivalRoutes = state.routes.filter((r) => r.companyId === rival.id && r.active);
  const estExpenses = Math.max(4000, company.lastMonthExpenses || 6000);
  const reserveCash = Math.max(20000, Math.round(estExpenses * (isScenic ? 2.6 : isTycoon ? 1.7 : 2.1)));

  // Repair broken trains promptly if cash permits
  for (const tr of rivalTrains) {
    if (tr.brokenDown && company.cash > 6000) {
      cb.repairTrain(rival.id, tr.id);
    }
  }

  // Keep modest fuel stockpile (avoid buying if broke)
  if (company.materials.fuel < 45 && company.cash > 12000) {
    cb.buyMaterial(rival.id, 'fuel', Math.min(40, Math.max(15, Math.floor(company.cash / 900))));
  }

  // Repay debt cleanly when profitable and flush
  if (totalDebt > 0 && company.cash > reserveCash + 75000 && company.lastMonthProfit >= 0) {
    const loan = company.loans[0];
    if (loan) {
      const pay = Math.min(loan.remaining, Math.round((company.cash - reserveCash) * 0.4));
      if (pay >= 10000) cb.repayLoan(rival.id, loan.id, pay);
    }
  }

  // Assign any idle trains to compatible active routes first
  const idleTrains = rivalTrains.filter((t) => !t.routeId);
  if (idleTrains.length > 0 && rivalRoutes.length > 0) {
    for (const tr of idleTrains) {
      const model = getTrainConfig(config, tr.modelId);
      const compatible = rivalRoutes.filter((r) => {
        const routeIsMaglev = isRouteMaglev(state, rival.id, r);
        if (model?.powerType === 'maglev' && !routeIsMaglev) return false;
        if (model?.powerType !== 'maglev' && routeIsMaglev) return false;
        if (model?.powerType === 'electric' && !isRouteElectrified(state, rival.id, r)) return false;
        return true;
      });
      if (compatible.length > 0) {
        // Prefer routes with the fewest trains or highest revenue
        compatible.sort((a, b) => {
          const cntA = rivalTrains.filter((x) => x.routeId === a.id).length;
          const cntB = rivalTrains.filter((x) => x.routeId === b.id).length;
          return cntA - cntB || b.monthlyRevenue - a.monthlyRevenue;
        });
        cb.assignTrainToRoute(rival.id, tr.id, compatible[0].id);
      } else if (company.cash < reserveCash) {
        // Sell stranded incompatible idle train under standard 65% resale rule
        cb.sellTrain(rival.id, tr.id);
      }
    }
  }

  // Austerity guard: prevent bankruptcy spirals
  if (company.cash < 0 && totalDebt < Math.max(60000, netWorth * 0.42)) {
    const pickLoan = config.balance.loans.find((l) => !company.loans.some((a) => a.id === l.id));
    if (pickLoan) cb.takeLoan(rival.id, pickLoan.id);
  }
  if (company.cash < 10000 || (company.lastMonthProfit < -5000 && company.cash < reserveCash)) {
    // Trim surplus staff during austerity
    const roleToTrim = (['dispatcher', 'conductor', 'engineer', 'mechanic'] as StaffRole[]).find(
      (role) => company.staff[role] > 0
    );
    if (roleToTrim && company.lastMonthProfit < -8000) {
      cb.fireStaff(rival.id, roleToTrim);
    }
    // Lift severely underpriced fares to restore margin; trim only ultra-high dead routes
    for (const rt of rivalRoutes) {
      if (rt.monthlyRevenue < 2000 && rt.fareMultiplier < 0.92) {
        cb.updateRouteFare(rival.id, rt.id, Math.min(0.95, +(rt.fareMultiplier + 0.06).toFixed(2)));
      } else if (rt.monthlyPassengers < 25 && rt.fareMultiplier > 1.05) {
        cb.updateRouteFare(rival.id, rt.id, Math.max(0.88, +(rt.fareMultiplier - 0.06).toFixed(2)));
      }
    }
    // Stop expanding while financially strained
    return;
  }

  // 2) Dynamic ticket pricing based on load factor, competition, and rival personality
  for (const rt of rivalRoutes) {
    const onRoute = rivalTrains.filter((t) => t.routeId === rt.id);
    if (onRoute.length === 0) continue;
    const totalCap = onRoute.reduce((s, t) => s + (getTrainConfig(config, t.modelId)?.capacity ?? 200), 0);
    const estTrips = Math.max(1.2, (onRoute.length * 140 * 3) / Math.max(100, rt.cityIds.length * 150));
    const loadRatio = rt.monthlyPassengers / Math.max(60, totalCap * estTrips);
    const contested =
      rt.cityIds.length >= 2 && isContestedPair(state, rival.id, rt.cityIds[0], rt.cityIds[1]);
    const hitsPlayer =
      rt.cityIds.length >= 2 && playerServesPair(state, rt.cityIds[0], rt.cityIds[1]);
    const losingMoney = company.lastMonthProfit < 0;

    let targetFare = rival.fareMultiplier;
    if (rival.strategy === 'budget') {
      if (losingMoney) targetFare = loadRatio > 0.6 ? 0.96 : 0.9;
      else targetFare = contested ? (isTycoon && hitsPlayer ? 0.83 : 0.86) : loadRatio > 0.72 ? 0.98 : 0.89;
    } else if (rival.strategy === 'express') {
      targetFare = loadRatio > 0.78 ? 1.24 : loadRatio < 0.35 ? 1.05 : contested ? 1.1 : 1.16;
    } else {
      // International / luxury balanced pricing
      targetFare = loadRatio > 0.8 ? 1.18 : contested ? 1.0 : 1.06;
    }

    if (isScenic) {
      // Gentler pricing on Scenic (less ruthless undercutting)
      targetFare = targetFare * 0.5 + rival.fareMultiplier * 0.5;
    }
    const delta = targetFare - rt.fareMultiplier;
    if (Math.abs(delta) >= 0.04) {
      const nextFare = Math.max(0.8, Math.min(1.35, +(rt.fareMultiplier + delta * 0.45).toFixed(2)));
      cb.updateRouteFare(rival.id, rt.id, nextFare);
    }
  }

  // 3) Strategic research by personality
  const availTechs = config.research.filter(
    (n) =>
      !company.unlockedTechs.includes(n.id) &&
      n.requires.every((req) => company.unlockedTechs.includes(req)) &&
      company.rp >= n.costRp &&
      company.cash >= n.costCash + reserveCash * 0.65
  );
  if (availTechs.length > 0) {
    availTechs.sort((a, b) => {
      const prio = (node: typeof a) => {
        if (rival.strategy === 'express') {
          if (node.effects.lgv320Unlock || node.effects.intercity200Unlock || node.branch === 'rolling_stock') return 0;
          if (node.effects.trainSpeedBonus) return 1;
        } else if (rival.strategy === 'international' || rival.strategy === 'luxury') {
          if (node.effects.seaTunnelUnlock || node.effects.maxTrackRangeBonus) return 0;
          if (node.effects.intercity200Unlock || node.effects.lgv320Unlock || node.branch === 'experience') return 1;
        } else {
          // budget/regional
          if (node.effects.trackCostMult || node.effects.fuelEfficiencyBonus || node.branch === 'operations') return 0;
          if (node.effects.maintenanceCostMult) return 1;
        }
        return 2;
      };
      return prio(a) - prio(b) || a.tier - b.tier || a.costCash - b.costCash;
    });
    const techPick = availTechs[0];
    if (rival.researchPriority >= 1.0 || company.unlockedTechs.length < company.eraReached * 2 + 1) {
      cb.researchTech(rival.id, techPick.id);
    }
  }

  // 4) Hire targeted staff when profitable & flush (same salaries as player)
  const totalStaff = Object.values(company.staff).reduce((s, n) => s + n, 0);
  const maxStaff = Math.min(isTycoon ? 12 : isScenic ? 5 : 8, 2 + Math.floor(rivalTrains.length * 0.8));
  if (company.lastMonthProfit > 5000 && company.cash > reserveCash + 40000 && totalStaff < maxStaff) {
    const roleOrder: StaffRole[] =
      rival.strategy === 'express'
        ? ['engineer', 'mechanic', 'conductor', 'dispatcher']
        : rival.strategy === 'budget'
        ? ['dispatcher', 'mechanic', 'engineer', 'conductor']
        : ['conductor', 'engineer', 'dispatcher', 'mechanic'];
    const hireRole = roleOrder.find((r) => company.staff[r] < 4);
    if (hireRole) cb.hireStaff(rival.id, hireRole);
  }

  const connected = getCompanyConnectedCities(state, rival.id);
  if (connected.length === 0) return;

  const techFx = getResearchEffects(company, config);
  const eraCfg = getEraConfig(config, company.eraReached);
  const maxKm = Math.min(eraCfg.maxTrackKm + techFx.maxTrackRangeBonus, config.balance.maxIntercontinentalKm);
  const myTracks = state.tracks.filter((t) => t.companyId === rival.id);

  // 5) Unlock international regions using the EXACT same unlock cash/RP/city gates as the player!
  const ALL_INTL_REGIONS = new Set([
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
  ]);
  const lockedRegions = config.world.continents.filter((c) => c.lockedByDefault);
  const shouldAttemptUnlock =
    rival.strategy === 'international' ||
    (rival.strategy === 'express' && myTracks.length >= 4) ||
    (rival.strategy === 'budget' && myTracks.length >= 7);
  if (state.mode !== 'sandbox' && shouldAttemptUnlock) {
    // International expander prioritizes foreign countries across Europe!
    const regionOrder = [...lockedRegions].sort((a, b) => {
      if (rival.strategy === 'international') {
        const order: Record<string, number> = {
          switzerland_li: 0,
          west_germany: 1,
          north_italy: 2,
          south_england: 3,
          north_spain: 4,
          south_germany: 5,
          west_austria: 6,
          central_south_italy: 7,
          north_east_germany: 8,
          uk_midlands_north: 9,
        };
        return (order[a.id] ?? 12) - (order[b.id] ?? 12);
      }
      return (a.unlockCostCash ?? 0) - (b.unlockCostCash ?? 0);
    });
    for (const reg of regionOrder) {
      const status = cb.canUnlockRegion(rival.id, reg.id);
      if (status.unlocked || !status.canUnlock) continue;
      const unlockBuffer = rival.strategy === 'international' ? 35000 : 75000;
      if (company.cash >= status.cashReq + unlockBuffer) {
        cb.unlockRegion(rival.id, reg.id);
        break;
      }
    }
  }

  // 6) Track Upgrade Logic: upgrade busy lines cleanly by paying the exact difference
  const wantUpgrade =
    company.cash > reserveCash + 45000 &&
    (rival.strategy === 'express' || rival.strategy === 'international' || company.cash > reserveCash + 140000);
  if (wantUpgrade && myTracks.length > 0) {
    const lineRank: Record<string, number> = {
      nonelec_120: 0,
      classic_160: 1,
      intercity_200: 2,
      lgv_320: 3,
      lgv_580: 4,
      mgv_620: 5,
    };
    const upgradeCandidates = [...myTracks]
      .filter((t) => t.distanceKm >= 95 && t.lineClass !== 'mgv_620')
      .sort((a, b) => b.monthlyRevenue - a.monthlyRevenue || b.distanceKm - a.distanceKm);

    for (const seg of upgradeCandidates.slice(0, 4)) {
      let target: LineClass | null = null;
      const curRank = lineRank[seg.lineClass] ?? 1;
      if (rival.strategy === 'express') {
        if (techFx.lgv580Unlock && curRank < 4 && seg.distanceKm >= 260 && company.cash > 6_500_000) target = 'lgv_580';
        else if (techFx.lgv320Unlock && curRank < 3 && seg.distanceKm >= 180) target = 'lgv_320';
        else if ((techFx.intercity200Unlock || company.eraReached >= 2) && curRank < 2) target = 'intercity_200';
        else if (curRank < 1) target = 'classic_160';
      } else if (rival.strategy === 'international' || rival.strategy === 'luxury') {
        if (techFx.lgv580Unlock && curRank < 4 && seg.distanceKm >= 300 && company.cash > 7_500_000) target = 'lgv_580';
        else if (techFx.lgv320Unlock && curRank < 3 && seg.distanceKm >= 240) target = 'lgv_320';
        else if ((techFx.intercity200Unlock || company.eraReached >= 2) && curRank < 2 && seg.distanceKm >= 150) {
          target = 'intercity_200';
        } else if (curRank < 1 && seg.monthlyPassengers >= 80) target = 'classic_160';
      } else {
        // Budget operator electrifies/upgrades genuinely busy corridors to boost capacity & margin
        if (curRank < 1 && seg.monthlyPassengers >= 90) target = 'classic_160';
        else if ((techFx.intercity200Unlock || company.eraReached >= 2) && curRank < 2 && seg.monthlyPassengers >= 160) {
          target = 'intercity_200';
        }
      }
      if (!target) continue;
      const upCost = cb.getTrackUpgradeCost(rival.id, seg.id, target);
      if (upCost > 0 && company.cash >= upCost + reserveCash) {
        cb.upgradeTrack(rival.id, seg.id, target);
        break;
      }
    }
  }

  // 7) Route Planning & Expansion (prevents early map takeover via soft era/time cap!)
  const maxTracksCap = Math.min(
    36,
    Math.round(
      (4 + Math.floor(state.monthIndex / 5) + company.eraReached * 4) *
        (isTycoon ? 1.18 : isScenic ? 0.8 : 1.0)
    )
  );
  const expandMinCash = reserveCash + (rival.strategy === 'budget' ? 22000 : 28000);
  const profitHealthy = company.lastMonthProfit >= -1000 || myTracks.length < 2;

  if (myTracks.length < maxTracksCap && company.cash > expandMinCash && profitHealthy) {
    const cityById = new Map(config.world.cities.map((c) => [c.id, c]));
    const lockedSet = new Set(config.world.continents.filter((c) => c.lockedByDefault).map((c) => c.id));
    const unlockedSet = new Set(company.unlockedRegions ?? []);
    const connectedSet = new Set(connected);
    const connectedContinents = new Set<string>();
    for (const cid of connected) {
      const cc = cityById.get(cid);
      if (cc) connectedContinents.add(cc.continent);
    }
    const existingEdgeSet = new Set<string>();
    for (const t of myTracks) {
      existingEdgeSet.add(`${t.cityA}|${t.cityB}`);
      existingEdgeSet.add(`${t.cityB}|${t.cityA}`);
    }
    const playerEdgeSet = new Set<string>();
    if (!isScenic) {
      for (const t of state.tracks) {
        if (t.companyId === 'player') {
          playerEdgeSet.add(`${t.cityA}|${t.cityB}`);
          playerEdgeSet.add(`${t.cityB}|${t.cityA}`);
        }
      }
    }
    const nonElecCount = myTracks.filter((t) => t.lineClass === 'nonelec_120').length;
    const unlockedCities = config.world.cities.filter(
      (c) => !lockedSet.has(c.continent) || state.mode === 'sandbox' || unlockedSet.has(c.continent)
    );

    // Allow building from hubs + frontier cities across France & unlocked foreign regions
    const fromCandidates = [...connected]
      .sort((a, b) => {
        const ca = cityById.get(a);
        const cbCity = cityById.get(b);
        const intlA = rival.strategy === 'international' && ca?.continent && ALL_INTL_REGIONS.has(ca.continent) ? 2 : 0;
        const intlB = rival.strategy === 'international' && cbCity?.continent && ALL_INTL_REGIONS.has(cbCity.continent) ? 2 : 0;
        return intlB + (cbCity?.population ?? 0) - (intlA + (ca?.population ?? 0));
      })
      .slice(0, 8);

    const isIntlRegion = (continent: string) => ALL_INTL_REGIONS.has(continent);

    let bestEdge: {
      from: string;
      to: string;
      score: number;
      cost: number;
      mats: Record<string, number>;
      lineClass: LineClass;
    } | null = null;

    for (const fromId of fromCandidates) {
      const fromCity = cityById.get(fromId);
      if (!fromCity) continue;

      // Fast pre-rank before running expensive terrain/river spline sampling
      const shortlisted: Array<{ toCity: (typeof config.world.cities)[number]; distKm: number }> = [];
      for (const toCity of unlockedCities) {
        if (toCity.id === fromId) continue;
        if (existingEdgeSet.has(`${fromId}|${toCity.id}`)) continue;
        const distKm = distanceBetweenKm(fromCity, toCity, config.world);
        if (distKm > maxKm || distKm < 55) continue;
        shortlisted.push({ toCity, distKm });
      }
      shortlisted.sort((a, b) => {
        const scoreOf = (item: { toCity: (typeof config.world.cities)[number]; distKm: number }) => {
          const tc = item.toCity;
          const unserved = connectedSet.has(tc.id) ? 0.35 : 1.65;
          const intl = isIntlRegion(tc.continent) ? (rival.strategy === 'international' ? 2.6 : 1.25) : 1.0;
          const hub = tc.isHub ? (rival.strategy === 'express' ? 2.0 : 1.25) : 1.0;
          return (Math.sqrt(tc.population + 0.1) * unserved * intl * hub) / (item.distKm + 75);
        };
        return scoreOf(b) - scoreOf(a);
      });

      for (const { toCity, distKm } of shortlisted.slice(0, 32)) {
        let pickClass: LineClass = 'classic_160';
        if (rival.strategy === 'budget') {
          pickClass =
            (techFx.intercity200Unlock || company.eraReached >= 2) && toCity.isHub && distKm >= 170 && company.cash > 160000
              ? 'intercity_200'
              : nonElecCount < 3 && distKm < 160 && toCity.population < 0.45 && !toCity.isHub
              ? 'nonelec_120'
              : 'classic_160';
        } else if (rival.strategy === 'express') {
          pickClass =
            techFx.mgv620Unlock && distKm >= 340 && company.cash > 22_000_000 && toCity.isHub
              ? 'mgv_620'
              : techFx.lgv580Unlock && distKm >= 280 && company.cash > 6_500_000
              ? 'lgv_580'
              : techFx.lgv320Unlock && distKm >= 240 && company.cash > 240000
              ? 'lgv_320'
              : (techFx.intercity200Unlock || company.eraReached >= 2) && distKm >= 160 && company.cash > 110000
              ? 'intercity_200'
              : 'classic_160';
        } else {
          // international expander
          pickClass =
            techFx.mgv620Unlock && distKm >= 360 && company.cash > 24_000_000 && toCity.isHub
              ? 'mgv_620'
              : techFx.lgv580Unlock && distKm >= 300 && company.cash > 7_500_000
              ? 'lgv_580'
              : techFx.lgv320Unlock && distKm >= 260 && company.cash > 260000
              ? 'lgv_320'
              : (techFx.intercity200Unlock || company.eraReached >= 2) && distKm >= 160 && company.cash > 125000
              ? 'intercity_200'
              : 'classic_160';
        }

        const prop = evaluateTrackProposal(fromCity, toCity, terrainMap, config, {
          era: company.eraReached,
          lineClass: pickClass,
          techCostMult: techFx.trackCostMult,
          mountainSpeedBonus: techFx.mountainSpeedBonus,
          bridgeSpeedBonus: techFx.bridgeSpeedBonus,
          difficulty: diff,
          companyTrackOffset: OFFSET_MAP[rival.id] ?? 0,
        });
        if (prop.hasSeaCrossing && !techFx.seaTunnelUnlock) continue;
        if (prop.cashCost > (company.cash - reserveCash * 0.5) * 0.85) continue;

        const popProduct = Math.sqrt(Math.max(0.05, fromCity.population) * Math.max(0.05, toCity.population));
        const unservedBonus = connectedSet.has(toCity.id) ? 0.32 : 1.65;
        const playerBusyBonus =
          !isScenic && playerEdgeSet.has(`${fromId}|${toCity.id}`)
            ? isTycoon
              ? 1.55
              : 1.25
            : 1.0;
        const crossBorder = fromCity.continent !== toCity.continent && (isIntlRegion(fromCity.continent) || isIntlRegion(toCity.continent));
        const countryJump = isIntlRegion(toCity.continent);

        // Estimate profitability score (demand vs capital cost)
        let strategyScore =
          ((popProduct * 140 * unservedBonus * playerBusyBonus) /
            Math.max(10000, prop.cashCost) /
            Math.pow(prop.distanceKm + 80, 0.25)) *
          smartness;

        if (rival.strategy === 'express') {
          strategyScore *= (toCity.isHub ? 2.1 : 0.85) * (toCity.population >= 0.8 ? 1.5 : 0.8);
          if (distKm >= 200 && distKm <= 650) strategyScore *= 1.4;
        } else if (rival.strategy === 'budget') {
          // Loves affordable dense regional connections & occasional cross-border links once unlocked
          const budgetIntlBonus = crossBorder && !connectedContinents.has(toCity.continent)
            ? 2.8
            : countryJump
            ? 1.35
            : 1.0;
          strategyScore =
            ((unservedBonus * playerBusyBonus * budgetIntlBonus * Math.sqrt(toCity.population + 0.25) * 160) /
              Math.max(8500, prop.cashCost)) *
            (distKm <= 260 ? 1.4 : crossBorder ? 1.2 : 0.8);
        } else {
          // International expander strongly chases cross-border routes across Europe!
          strategyScore *=
            toCity.prosperity *
            (crossBorder ? 3.2 : countryJump ? 2.2 : toCity.isHub ? 1.25 : 0.9);
        }

        // Gentle scenic randomness keeps lower difficulties less ruthlessly optimal
        if (isScenic) {
          strategyScore *= 0.8 + (nextInt(state, 0, 40) / 100);
        }

        if (!bestEdge || strategyScore > bestEdge.score) {
          bestEdge = {
            from: fromId,
            to: toCity.id,
            score: strategyScore,
            cost: prop.cashCost,
            mats: prop.materials,
            lineClass: prop.lineClass,
          };
        }
      }
    }

    if (bestEdge) {
      let canFund = true;
      let estMatCost = 0;
      for (const m of ['steel', 'wood', 'stone', 'electronics'] as const) {
        const need = Math.max(0, (bestEdge.mats[m] ?? 0) - company.materials[m]);
        estMatCost += need * state.market.prices[m];
      }
      if (bestEdge.cost + estMatCost <= company.cash - reserveCash * 0.4) {
        for (const m of ['steel', 'wood', 'stone', 'electronics'] as const) {
          const need = Math.max(0, (bestEdge.mats[m] ?? 0) - company.materials[m]);
          if (need > 0 && !cb.buyMaterial(rival.id, m, need)) {
            canFund = false;
            break;
          }
        }
        if (canFund && cb.buildTrack(rival.id, bestEdge.from, bestEdge.to, bestEdge.lineClass)) {
          const fromName = config.world.cities.find((c) => c.id === bestEdge!.from)?.name ?? bestEdge.from;
          const toName = config.world.cities.find((c) => c.id === bestEdge!.to)?.name ?? bestEdge.to;
          const routeId = cb.createRoute(
            rival.id,
            [bestEdge.from, bestEdge.to],
            `${rival.shortName} ${fromName.slice(0, 3)}–${toName.slice(0, 3)}`,
            rival.fareMultiplier
          );
          if (routeId) {
            const availTrain = pickBestRivalTrain(
              company.eraReached,
              bestEdge.lineClass === 'lgv_320' || bestEdge.lineClass === 'lgv_580',
              bestEdge.lineClass === 'lgv_580',
              bestEdge.lineClass === 'mgv_620',
              bestEdge.lineClass !== 'nonelec_120',
              Math.max(0, company.cash - reserveCash * 0.35),
              company.unlockedTechs,
              rival,
              config
            );
            if (availTrain) {
              const cfg = getTrainConfig(config, availTrain);
              let ready = true;
              if (cfg) {
                for (const [m, amt] of Object.entries(cfg.materials)) {
                  const mat = m as MaterialId;
                  const need = Math.max(0, (amt ?? 0) - company.materials[mat]);
                  if (need > 0 && !cb.buyMaterial(rival.id, mat, need)) {
                    ready = false;
                    break;
                  }
                }
              }
              if (ready) {
                const tId = cb.buyTrain(rival.id, availTrain, bestEdge.from);
                if (tId) cb.assignTrainToRoute(rival.id, tId, routeId);
              }
            }
          }
        }
      }
    }
  }

  // 8) Fleet growth & replacing weak trains on profitable busy routes
  const targetMaxTrains = Math.min(28, Math.max(2, Math.round(rivalRoutes.length * (isTycoon ? 1.8 : 1.45) + 1)));
  if (rivalRoutes.length > 0 && company.cash > reserveCash + 32000) {
    // Sort busiest/unserved routes first
    const routeOrder = [...rivalRoutes].sort((a, b) => {
      const cntA = rivalTrains.filter((t) => t.routeId === a.id).length;
      const cntB = rivalTrains.filter((t) => t.routeId === b.id).length;
      if (cntA === 0 && cntB > 0) return -1;
      if (cntB === 0 && cntA > 0) return 1;
      return b.monthlyRevenue - a.monthlyRevenue;
    });

    const pickRoute = routeOrder[0];
    const assigned = rivalTrains.filter((t) => t.routeId === pickRoute.id);
    const routeClass = getRouteMaxLineClass(state, rival.id, pickRoute);
    const isMaglevRoute = isRouteMaglev(state, rival.id, pickRoute);
    const allowLgv = !isMaglevRoute && (routeClass === 'lgv_320' || routeClass === 'lgv_580');
    const allowLgv580 = !isMaglevRoute && routeClass === 'lgv_580';
    const allowElectricOnly = isRouteElectrified(state, rival.id, pickRoute);
    const maxBudget = Math.max(0, (company.cash - reserveCash * 0.45) * 0.72);

    const bestModelId = pickBestRivalTrain(
      company.eraReached,
      allowLgv,
      allowLgv580,
      isMaglevRoute,
      allowElectricOnly,
      maxBudget,
      company.unlockedTechs,
      rival,
      config
    );

    if (bestModelId) {
      const cfg = getTrainConfig(config, bestModelId);
      // Either add a train if below cap, OR upgrade an obsolete slow train on an upgraded line!
      const weakest = assigned
        .map((tr) => ({ tr, m: getTrainConfig(config, tr.modelId) }))
        .sort((a, b) => (a.m?.speedKmh ?? 0) - (b.m?.speedKmh ?? 0))[0];
      const shouldAdd = rivalTrains.length < targetMaxTrains && (assigned.length < 3 || pickRoute.monthlyPassengers > 240);
      const shouldUpgradeTrain =
        cfg &&
        weakest?.m &&
        assigned.length >= 1 &&
        ((allowLgv && weakest.m.speedKmh < 270 && cfg.speedKmh >= 270) ||
          (routeClass === 'intercity_200' && weakest.m.speedKmh < 190 && cfg.speedKmh >= 200) ||
          (allowElectricOnly && weakest.m.powerType === 'steam' && cfg.speedKmh >= 150 && cfg.powerType !== 'steam'));

      if (cfg && (shouldAdd || shouldUpgradeTrain)) {
        let ready = true;
        for (const [m, amt] of Object.entries(cfg.materials)) {
          const mat = m as MaterialId;
          const need = Math.max(0, (amt ?? 0) - company.materials[mat]);
          if (need > 0 && !cb.buyMaterial(rival.id, mat, need)) {
            ready = false;
            break;
          }
        }
        if (ready && company.cash >= cfg.cost + reserveCash * 0.25) {
          const tId = cb.buyTrain(rival.id, bestModelId, pickRoute.cityIds[0]);
          if (tId) {
            cb.assignTrainToRoute(rival.id, tId, pickRoute.id);
            if (shouldUpgradeTrain && !shouldAdd && weakest?.tr) {
              cb.sellTrain(rival.id, weakest.tr.id);
            }
          }
        }
      }
    }
  }

  // 9) Upgrade busy hub stations (max Lv 3 for budget, Lv 4 for express/international)
  const maxStLevel = rival.strategy === 'budget' ? 3 : 4;
  if (company.cash > reserveCash + 90000 && connected.length > 0) {
    const busyHubs = [...connected]
      .sort((a, b) => {
        const popA = config.world.cities.find((c) => c.id === a)?.population ?? 0;
        const popB = config.world.cities.find((c) => c.id === b)?.population ?? 0;
        return popB - popA;
      });
    for (const hub of busyHubs.slice(0, 3)) {
      const st = company.stations[hub];
      if (st && st.level < maxStLevel) {
        if (cb.upgradeStation(rival.id, hub)) break;
      }
    }
  }
}

function pickBestRivalTrain(
  era: number,
  allowLgv: boolean,
  allowLgv580: boolean,
  maglevOnly: boolean,
  allowElectricOnly: boolean,
  maxCash: number,
  unlockedTechs: string[],
  rival: RivalConfig,
  config: GameConfigBundle
): string | null {
  let candidates = config.trains.filter((t) => {
    if (maglevOnly) {
      return (
        t.powerType === 'maglev' &&
        t.cost <= maxCash &&
        (!t.unlockTechId || unlockedTechs.includes(t.unlockTechId))
      );
    }
    if (t.powerType === 'maglev') return false;
    return (
      t.era <= era &&
      t.cost <= maxCash &&
      (!t.requiresLgv || allowLgv) &&
      (!t.requiresLgv580 || allowLgv580) &&
      (allowElectricOnly || t.powerType !== 'electric') &&
      (!t.unlockTechId || unlockedTechs.includes(t.unlockTechId))
    );
  });
  if (candidates.length === 0) return null;
  if (rival.strategy === 'budget' && !maglevOnly) {
    const nonSteam = candidates.filter((t) => t.powerType !== 'steam');
    if (nonSteam.length > 0 && (allowElectricOnly || maxCash >= 58000)) {
      candidates = nonSteam;
    }
  }
  candidates.sort((a, b) => {
    if (rival.strategy === 'express') {
      return b.speedKmh - a.speedKmh || b.comfort - a.comfort;
    }
    if (rival.strategy === 'international' || rival.strategy === 'luxury') {
      return b.comfort * 1.4 + b.speedKmh * 0.25 - (a.comfort * 1.4 + a.speedKmh * 0.25);
    }
    // Budget operator optimizes value = capacity * speed efficiency / cost & fuel burn
    const score = (t: (typeof candidates)[number]) => {
      const fuelPenalty = 1 + t.fuelUse * 0.24;
      return (t.capacity * Math.pow(t.speedKmh / 100, 1.2)) / (Math.sqrt(t.cost) * fuelPenalty);
    };
    return score(b) - score(a);
  });
  return candidates[0].id;
}
