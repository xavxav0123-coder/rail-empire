import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type {
  DifficultyId,
  GameConfigBundle,
  GameState,
  LineClass,
} from '../src/sim/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_DIR = path.join(ROOT_DIR, 'src', 'config');

registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith('file://') && url.endsWith('.json') && !context.importAttributes?.type) {
      const jsonText = fs.readFileSync(fileURLToPath(url), 'utf8');
      return {
        format: 'module',
        shortCircuit: true,
        source: `export default ${jsonText};`,
      };
    }
    return nextLoad(url, context);
  },
});

function loadJson<T>(filename: string): T {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, filename), 'utf8')) as T;
}

const config: GameConfigBundle = {
  world: loadJson('world.json'),
  trains: loadJson('trains.json'),
  materials: loadJson('materials.json'),
  research: loadJson('research.json'),
  rivals: loadJson('rivals.json'),
  campaign: loadJson('campaign.json'),
  achievements: loadJson('achievements.json'),
  events: loadJson('events.json'),
  difficulties: loadJson('difficulty.json'),
  balance: loadJson('balance.json'),
};

const { RailEmpireEngine } = await import(pathToFileURL(path.join(ROOT_DIR, 'src/sim/engine.ts')).href);
const { MATERIAL_IDS, getResearchEffects } = await import(pathToFileURL(path.join(ROOT_DIR, 'src/sim/economy.ts')).href);
const { getCompanyConnectedCities, getCompanyConnectedContinents, getTrackBetween } = await import(
  pathToFileURL(path.join(ROOT_DIR, 'src/sim/graph.ts')).href
);

function stepPeriod(engine: InstanceType<typeof RailEmpireEngine>, state: GameState): void {
  const start = state.monthIndex;
  const prev = state.speed;
  state.speed = 4;
  while (state.monthIndex === start) {
    engine.step(state, 0.25);
  }
  state.speed = prev;
}

function tryExpand(engine: InstanceType<typeof RailEmpireEngine>, state: GameState): void {
  const p = state.companies.player;
  const fx = getResearchEffects(p, config);
  const lineClass: LineClass = fx.lgv320Unlock || p.eraReached >= 3
    ? 'lgv_320'
    : fx.intercity200Unlock || p.eraReached >= 2
    ? 'intercity_200'
    : 'classic_160';

  const connected = getCompanyConnectedCities(state, 'player');
  const connectedSet = new Set(connected);
  const lockedSet = new Set(config.world.continents.filter((c) => c.lockedByDefault).map((c) => c.id));
  const unlockedSet = new Set(p.unlockedRegions ?? []);
  const candidateCities = config.world.cities.filter(
    (c) => !lockedSet.has(c.continent) || state.mode === 'sandbox' || unlockedSet.has(c.continent)
  );
  const candidates: Array<{ from: string; to: string; score: number }> = [];
  for (const fromId of connected.slice(0, 8)) {
    for (const city of candidateCities) {
      if (city.id === fromId) continue;
      if (connectedSet.has(city.id) && connected.length < 18) continue;
      if (getTrackBetween(state, 'player', fromId, city.id)) continue;
      const prev = engine.getTrackPreview(state, 'player', fromId, city.id, lineClass);
      if (!prev || !prev.allowed) continue;
      if (prev.cashCost > p.cash * 0.72) continue;
      const score = (city.population * 1200) / Math.max(40, prev.distanceKm);
      candidates.push({ from: fromId, to: city.id, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const pick = candidates[0];
  if (!pick) return;

  const built = engine.buildTrack(state, 'player', pick.from, pick.to, lineClass);
  if (built.ok) {
    const rt = engine.createRoute(state, 'player', [pick.from, pick.to], `${pick.from}-${pick.to}`, 1.0);
    if (rt.ok) {
      const unlockedModels = config.trains
        .filter((m) => m.era <= p.eraReached && (!m.unlockTechId || p.unlockedTechs.includes(m.unlockTechId)))
        .sort((a, b) => (b.speedKmh * b.capacity) / b.cost - (a.speedKmh * a.capacity) / a.cost);
      const preferred = lineClass === 'lgv_320'
        ? unlockedModels.find((m) => m.speedKmh >= 300) ?? unlockedModels[0]
        : unlockedModels.find((m) => m.cost < p.cash * 0.7) ?? unlockedModels[unlockedModels.length - 1];
      if (preferred && p.cash > preferred.cost * 1.15) {
        const buy = engine.buyTrain(state, 'player', preferred.id, pick.from);
        if (buy.ok) engine.assignTrainToRoute(state, 'player', buy.id!, rt.id!);
      }
    }
  }
}

function tryResearch(engine: InstanceType<typeof RailEmpireEngine>, state: GameState): void {
  const p = state.companies.player;
  const available = config.research
    .filter((n) => !p.unlockedTechs.includes(n.id) && n.requires.every((r) => p.unlockedTechs.includes(r)))
    .filter((n) => p.rp >= n.costRp && p.cash >= n.costCash + 35000)
    .sort((a, b) => a.era - b.era || a.costRp - b.costRp);
  if (available[0]) engine.researchTech(state, 'player', available[0].id);
}

const allDiffs: DifficultyId[] = ['scenic', 'standard', 'tycoon'];
const diffs: DifficultyId[] = process.env.SIM_DIFF
  ? allDiffs.filter((d) => process.env.SIM_DIFF!.split(',').includes(d))
  : allDiffs;
const RUNS_PER_DIFF = 20;
let firstProfitPass = 0;
let crisisRecoveries = 0;
let crisisTotal = 0;
let arbitrageWins = 0;
let totalGames = 0;
let maxCities = 0;
let maxRegions = 0;
let maxLgv = 0;
const anomalies: string[] = [];

console.log(`=== Rail Empire Europe Monte Carlo Simulation (${diffs.length * RUNS_PER_DIFF} games × 60 periods) ===`);
const sharedEngine = new RailEmpireEngine(config);

for (const diff of diffs) {
  let sumNw = 0;
  let sumRivalNw = 0;
  let sumProfitPeriod = 0;

  for (let i = 0; i < RUNS_PER_DIFF; i++) {
    totalGames++;
    const engine = sharedEngine;
    const state = engine.createNewGame({ seed: 10000 + diffs.indexOf(diff) * 500 + i, difficulty: diff, includeRivals: true });
    state.companies.player.autoBuyShortage = true;

    // Build starter Paris -> Orléans line
    const region = config.world.startingRegions[0];
    engine.buildTrack(state, 'player', region.hubCityId, region.suggestedNeighborId, 'classic_160');
    const rt = engine.createRoute(state, 'player', [region.hubCityId, region.suggestedNeighborId], 'TER Paris-Orléans', 1.0);
    const starter = state.trains.find((t) => t.companyId === 'player')!;
    if (rt.ok) engine.assignTrainToRoute(state, 'player', starter.id, rt.id!);

    // Anti-arbitrage spot check
    const mat = MATERIAL_IDS[i % MATERIAL_IDS.length];
    const cash0 = state.companies.player.cash;
    if (engine.buyMaterial(state, 'player', mat, 10).ok && engine.sellMaterial(state, 'player', mat, 10).ok) {
      if (state.companies.player.cash > cash0) arbitrageWins++;
    }

    let firstPos: number | null = null;
    for (let period = 1; period <= 60; period++) {
      stepPeriod(engine, state);
      const p = state.companies.player;
      if (firstPos === null && p.lastMonthProfit > 0) {
        firstPos = period;
      }
      if (Number.isNaN(p.cash) || !Number.isFinite(p.cash)) {
        anomalies.push(`NaN cash on ${diff}#${i} period ${period}`);
      }
      if (period % 3 === 0) {
        tryResearch(engine, state);
        if (p.cash > 75000) tryExpand(engine, state);
      }
      if (p.cash < -10000 && p.bailoutCooldownMonths === 0) {
        engine.triggerBailout(state, 'player');
      }
    }

    if (firstPos !== null && firstPos <= 2) firstProfitPass++;
    if (firstPos !== null) sumProfitPeriod += firstPos;
    sumNw += engine.getNetWorth(state, 'player');
    const rivalAvg =
      (engine.getNetWorth(state, 'ironclad') +
        engine.getNetWorth(state, 'atlas') +
        engine.getNetWorth(state, 'emerald')) /
      3;
    sumRivalNw += rivalAvg;

    maxCities = Math.max(maxCities, getCompanyConnectedCities(state, 'player').length);
    maxRegions = Math.max(maxRegions, getCompanyConnectedContinents(state, 'player', config).length);
    maxLgv = Math.max(maxLgv, state.companies.player.stats.lgvSegmentsBuilt);

    // Crisis recovery test (inject -$65k debt and verify recovery within 12 periods)
    crisisTotal++;
    state.companies.player.cash = -65000;
    state.companies.player.bailoutCooldownMonths = 0;
    engine.triggerBailout(state, 'player');
    for (let k = 0; k < 12; k++) stepPeriod(engine, state);
    if (state.companies.player.cash > 0) crisisRecoveries++;
  }

  const avgNw = Math.round(sumNw / RUNS_PER_DIFF);
  const avgRival = Math.round(sumRivalNw / RUNS_PER_DIFF);
  const avgFirst = (sumProfitPeriod / RUNS_PER_DIFF).toFixed(2);
  console.log(
    `[${diff.padEnd(8)}] avgFirstProfit=${avgFirst}p  avgPlayerNW=$${avgNw.toLocaleString()}  avgRivalNW=$${avgRival.toLocaleString()}`
  );
}

console.log(`First profit <= 2 periods (6h game / <=3m @ 2x): ${firstProfitPass}/${totalGames}`);
console.log(`Arbitrage wins: ${arbitrageWins}/${totalGames} (must be 0)`);
console.log(`Crisis recovery (deep -$65k debt -> positive): ${crisisRecoveries}/${crisisTotal}`);
console.log(`Peak network: ${maxCities} cities, ${maxRegions}/${config.world.continents.length} regions, ${maxLgv} LGV segments`);
console.log(`Anomalies: ${anomalies.length}`);
if (anomalies.length > 0 || arbitrageWins > 0 || crisisRecoveries < crisisTotal) {
  console.error('SIMULATION FAILED:', anomalies);
  process.exit(1);
}
console.log('FRANCE MONTE CARLO SIMULATION PASSED!');
