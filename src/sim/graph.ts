import type { CompanyId, ContinentId, GameConfigBundle, GameState, TrackSegment } from './types.ts';

export interface PathResult {
  cityIds: string[];
  distanceKm: number;
  segmentIds: string[];
  avgSpeedMult: number;
}

export function getTrackBetween(
  state: GameState,
  companyId: CompanyId,
  cityA: string,
  cityB: string
): TrackSegment | undefined {
  return state.tracks.find(
    (t) =>
      t.companyId === companyId &&
      ((t.cityA === cityA && t.cityB === cityB) || (t.cityA === cityB && t.cityB === cityA))
  );
}

export function hasAnyTrackBetween(state: GameState, cityA: string, cityB: string): boolean {
  return state.tracks.some(
    (t) => (t.cityA === cityA && t.cityB === cityB) || (t.cityA === cityB && t.cityB === cityA)
  );
}

export function getCompanyTracks(state: GameState, companyId: CompanyId): TrackSegment[] {
  return state.tracks.filter((t) => t.companyId === companyId);
}

export function getCompanyConnectedCities(state: GameState, companyId: CompanyId): string[] {
  const set = new Set<string>();
  const company = state.companies[companyId];
  if (company) {
    for (const cityId of Object.keys(company.stations)) {
      set.add(cityId);
    }
  }
  for (const t of state.tracks) {
    if (t.companyId === companyId) {
      set.add(t.cityA);
      set.add(t.cityB);
    }
  }
  return Array.from(set);
}

export function getCompanyConnectedContinents(
  state: GameState,
  companyId: CompanyId,
  config: GameConfigBundle
): ContinentId[] {
  const conts = new Set<ContinentId>();
  const cities = getCompanyConnectedCities(state, companyId);
  for (const id of cities) {
    const city = config.world.cities.find((c) => c.id === id);
    if (city) conts.add(city.continent);
  }
  return Array.from(conts);
}

/**
 * Shortest-path Dijkstra over a company's track segments with optional hop limit.
 */
export function findShortestPath(
  state: GameState,
  companyId: CompanyId,
  originId: string,
  destId: string,
  maxHops = 6
): PathResult | null {
  if (originId === destId) {
    return { cityIds: [originId], distanceKm: 0, segmentIds: [], avgSpeedMult: 1 };
  }

  const adj = new Map<string, Array<{ to: string; seg: TrackSegment }>>();
  for (const seg of state.tracks) {
    if (seg.companyId !== companyId) continue;
    if (!adj.has(seg.cityA)) adj.set(seg.cityA, []);
    if (!adj.has(seg.cityB)) adj.set(seg.cityB, []);
    adj.get(seg.cityA)!.push({ to: seg.cityB, seg });
    adj.get(seg.cityB)!.push({ to: seg.cityA, seg });
  }

  if (!adj.has(originId) || !adj.has(destId)) return null;

  interface Node {
    cityId: string;
    dist: number;
    hops: number;
    path: string[];
    segIds: string[];
    speedSum: number;
  }

  const queue: Node[] = [
    { cityId: originId, dist: 0, hops: 0, path: [originId], segIds: [], speedSum: 0 },
  ];
  const best = new Map<string, number>([[originId, 0]]);

  let winner: Node | null = null;
  while (queue.length > 0) {
    queue.sort((a, b) => a.dist - b.dist);
    const cur = queue.shift()!;
    if (cur.cityId === destId) {
      winner = cur;
      break;
    }
    if (cur.hops >= maxHops) continue;
    const neighbors = adj.get(cur.cityId);
    if (!neighbors) continue;
    for (const { to, seg } of neighbors) {
      if (cur.path.includes(to)) continue;
      const nextDist = cur.dist + seg.distanceKm;
      const prevBest = best.get(to);
      if (prevBest === undefined || nextDist < prevBest) {
        best.set(to, nextDist);
        queue.push({
          cityId: to,
          dist: nextDist,
          hops: cur.hops + 1,
          path: [...cur.path, to],
          segIds: [...cur.segIds, seg.id],
          speedSum: cur.speedSum + seg.avgSpeedMult,
        });
      }
    }
  }

  if (!winner) return null;
  return {
    cityIds: winner.path,
    distanceKm: winner.dist,
    segmentIds: winner.segIds,
    avgSpeedMult: winner.segIds.length > 0 ? winner.speedSum / winner.segIds.length : 1,
  };
}

/**
 * Checks whether a company has active trains actually operating a route between A and B.
 */
export function getActiveRouteServingPair(
  state: GameState,
  companyId: CompanyId,
  cityA: string,
  cityB: string
): { routeId: string; fareMultiplier: number; avgSpeedKmh: number; comfort: number; reliability: number } | null {
  const routes = state.routes.filter(
    (r) => r.companyId === companyId && r.active && r.cityIds.includes(cityA) && r.cityIds.includes(cityB)
  );
  for (const route of routes) {
    const trains = state.trains.filter((t) => t.routeId === route.id && t.companyId === companyId);
    if (trains.length > 0) {
      const avgSpeedKmh = trains.reduce((s, t) => s + t.speedKmh, 0) / trains.length;
      const avgCond = trains.reduce((s, t) => s + t.condition, 0) / trains.length;
      return {
        routeId: route.id,
        fareMultiplier: route.fareMultiplier,
        avgSpeedKmh,
        comfort: 50,
        reliability: avgCond / 100,
      };
    }
  }
  return null;
}

/**
 * Returns the route edge sequence between consecutive route stops.
 */
export function getNextStopIndex(
  stopCount: number,
  currentIndex: number,
  direction: 1 | -1,
  loop: boolean
): { nextIndex: number; nextDirection: 1 | -1 } {
  if (stopCount <= 1) return { nextIndex: 0, nextDirection: 1 };
  if (loop) {
    const next = (currentIndex + 1) % stopCount;
    return { nextIndex: next, nextDirection: 1 };
  }
  let nextIdx = currentIndex + direction;
  let nextDir = direction;
  if (nextIdx >= stopCount) {
    nextIdx = stopCount - 2;
    nextDir = -1;
  } else if (nextIdx < 0) {
    nextIdx = 1;
    nextDir = 1;
  }
  return { nextIndex: nextIdx, nextDirection: nextDir };
}
