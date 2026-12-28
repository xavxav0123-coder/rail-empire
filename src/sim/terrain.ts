import type {
  BalanceConfig,
  CityConfig,
  DifficultyConfig,
  EraNumber,
  GameConfigBundle,
  LineClass,
  MaterialId,
  Point2D,
  TerrainBreakdown,
  TerrainType,
  WorldConfig,
} from './types.ts';

/** Standard ray-casting point-in-polygon test. */
export function pointInPolygon(x: number, y: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Minimum squared distance from point (px, py) to segment (ax, ay)-(bx, by). */
export function distToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-9) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return (px - projX) * (px - projX) + (py - projY) * (py - projY);
}

/** Deterministic smooth value noise for natural forest/plains clustering. */
function hash2d(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function smoothNoise2d(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export interface TerrainMap {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  grid: TerrainType[];
  sampleAt(x: number, y: number): TerrainType;
  isLand(x: number, y: number): boolean;
}

/** Precomputes a deterministic terrain classification grid across playable regions and neighboring land. */
export function buildTerrainMap(world: WorldConfig): TerrainMap {
  const cols = world.gridCols;
  const rows = world.gridRows;
  const cellW = world.width / cols;
  const cellH = world.height / rows;
  const grid: TerrainType[] = new Array(cols * rows).fill('sea');

  const playablePolys =
    world.landmasses && world.landmasses.length > 0
      ? world.landmasses
      : world.continents.flatMap((c) => c.polygons);
  // Treat neighboring land countries (BE, NL, LU, CH, rest of DE/IT/ES/GB) as land so
  // international overland routes (Paris-Cologne, Paris-Frankfurt, Lyon-Turin) are not flagged as sea crossings.
  const neighborPolys = (world.neighbors ?? []).flatMap((n) => n.polygons);

  const isInsidePlayable = (x: number, y: number): boolean => {
    for (const poly of playablePolys) {
      if (pointInPolygon(x, y, poly)) return true;
    }
    return false;
  };

  const isInsideAnyLand = (x: number, y: number): boolean => {
    if (isInsidePlayable(x, y)) return true;
    for (const poly of neighborPolys) {
      if (pointInPolygon(x, y, poly)) return true;
    }
    return false;
  };

  const nearRiver = (x: number, y: number): boolean => {
    for (const river of world.rivers) {
      const thresh = Math.max(9, river.width * 2.0);
      const threshSq = thresh * thresh;
      for (let i = 0; i < river.points.length - 1; i++) {
        const a = river.points[i];
        const b = river.points[i + 1];
        if (distToSegmentSq(x, y, a.x, a.y, b.x, b.y) <= threshSq) {
          return true;
        }
      }
    }
    return false;
  };

  for (let r = 0; r < rows; r++) {
    const cy = (r + 0.5) * cellH;
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * cellW;
      const idx = r * cols + c;
      if (!isInsideAnyLand(cx, cy)) {
        grid[idx] = 'sea';
        continue;
      }
      if (nearRiver(cx, cy)) {
        grid[idx] = 'river';
        continue;
      }

      let bestBiome: TerrainType | null = null;
      let bestScore = 0;
      for (const b of world.biomes) {
        const nx = (cx - b.x) / b.rx;
        const ny = (cy - b.y) / b.ry;
        const d2 = nx * nx + ny * ny;
        if (d2 <= 1.0) {
          const score = (1 - d2) * (b.strength ?? 1) + (b.type === 'mountain' ? 0.35 : 0);
          if (score > bestScore) {
            bestScore = score;
            bestBiome = b.type;
          }
        }
      }

      if (bestBiome) {
        grid[idx] = bestBiome;
      } else {
        const n = smoothNoise2d(cx * 0.011, cy * 0.011);
        grid[idx] = n > 0.64 ? 'forest' : 'plains';
      }
    }
  }

  return {
    cols,
    rows,
    cellW,
    cellH,
    grid,
    sampleAt(x: number, y: number): TerrainType {
      const c = Math.max(0, Math.min(cols - 1, Math.floor(x / cellW)));
      const r = Math.max(0, Math.min(rows - 1, Math.floor(y / cellH)));
      return grid[r * cols + c];
    },
    isLand(x: number, y: number): boolean {
      return isInsideAnyLand(x, y);
    },
  };
}

function projectLonLat(lon: number, lat: number, world?: WorldConfig): Point2D | null {
  const proj = world?.projection;
  if (!proj || !world) return null;
  return {
    x: proj.padX + ((lon - proj.lonMin) / (proj.lonMax - proj.lonMin)) * (world.width - 2 * proj.padX),
    y: proj.padY + ((proj.latMax - lat) / (proj.latMax - proj.latMin)) * (world.height - 2 * proj.padY),
  };
}

/** Checks if a region sits across the English Channel on Great Britain. */
export function isUkRegion(continent?: string): boolean {
  return continent === 'south_england' || continent === 'uk_midlands_north';
}

/** Checks if a corridor crosses the English Channel between Great Britain and mainland Europe. */
export function isChannelTunnelPair(
  a: Partial<Pick<CityConfig, 'continent' | 'lon' | 'lat'>>,
  b: Partial<Pick<CityConfig, 'continent' | 'lon' | 'lat'>>
): boolean {
  const aUk = isUkRegion(a.continent);
  const bUk = isUkRegion(b.continent);
  return aUk !== bUk;
}

/** Smooth piecewise polyline helper for routed corridors (e.g., Channel Tunnel). */
function buildPolylineThrough(nodes: Point2D[], totalSteps = 28): Point2D[] {
  const segLens: number[] = [0];
  let sum = 0;
  for (let i = 1; i < nodes.length; i++) {
    sum += Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].y - nodes[i - 1].y);
    segLens.push(sum);
  }
  if (sum <= 1e-6) return [nodes[0], nodes[nodes.length - 1]];
  const out: Point2D[] = [];
  for (let s = 0; s <= totalSteps; s++) {
    const target = (s / totalSteps) * sum;
    let idx = 0;
    while (idx < segLens.length - 2 && segLens[idx + 1] < target) idx++;
    const segLen = Math.max(1e-6, segLens[idx + 1] - segLens[idx]);
    const lt = (target - segLens[idx]) / segLen;
    out.push({
      x: nodes[idx].x + (nodes[idx + 1].x - nodes[idx].x) * lt,
      y: nodes[idx].y + (nodes[idx + 1].y - nodes[idx].y) * lt,
    });
  }
  return out;
}

/** Smooth quadratic curve waypoints between two stations (routing cross-Channel pairs via Folkestone–Coquelles). */
export function buildSegmentWaypoints(
  a: Point2D & Partial<Pick<CityConfig, 'continent' | 'lon' | 'lat'>>,
  b: Point2D & Partial<Pick<CityConfig, 'continent' | 'lon' | 'lat'>>,
  curveOffset = 0,
  world?: WorldConfig
): Point2D[] {
  if (world && isChannelTunnelPair(a, b)) {
    const frPortal = projectLonLat(1.815, 50.935, world); // Coquelles (Calais)
    const ukPortal = projectLonLat(1.18, 51.085, world); // Folkestone
    if (frPortal && ukPortal) {
      const aIsUk = isUkRegion(a.continent);
      const p1 = aIsUk ? ukPortal : frPortal;
      const p2 = aIsUk ? frPortal : ukPortal;
      const nodes: Point2D[] = [a];
      if (Math.hypot(a.x - p1.x, a.y - p1.y) > 12) nodes.push(p1);
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 6) nodes.push(p2);
      if (Math.hypot(b.x - p2.x, b.y - p2.y) > 12) nodes.push(b);
      if (nodes[nodes.length - 1] !== b) nodes.push(b);
      return buildPolylineThrough(nodes, 30);
    }
  }

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const hash = Math.sin((a.x + b.y) * 0.071 + (b.x - a.y) * 0.043);
  const offset = curveOffset !== 0 ? curveOffset : hash * Math.min(18, len * 0.06);
  const mx = (a.x + b.x) * 0.5 + nx * offset;
  const my = (a.y + b.y) * 0.5 + ny * offset;

  const steps = Math.max(14, Math.min(48, Math.ceil(len / 14)));
  const pts: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    pts.push({
      x: inv * inv * a.x + 2 * inv * t * mx + t * t * b.x,
      y: inv * inv * a.y + 2 * inv * t * my + t * t * b.y,
    });
  }
  return pts;
}

export function pointAlongWaypoints(
  waypoints: Point2D[],
  t: number
): { x: number; y: number; angle: number } {
  const clamped = Math.max(0, Math.min(1, t));
  if (waypoints.length === 0) return { x: 0, y: 0, angle: 0 };
  if (waypoints.length === 1) return { x: waypoints[0].x, y: waypoints[0].y, angle: 0 };

  const totalSegs = waypoints.length - 1;
  const scaled = clamped * totalSegs;
  const idx = Math.min(totalSegs - 1, Math.floor(scaled));
  const localT = scaled - idx;
  const p0 = waypoints[idx];
  const p1 = waypoints[idx + 1];
  return {
    x: p0.x + (p1.x - p0.x) * localT,
    y: p0.y + (p1.y - p0.y) * localT,
    angle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
  };
}

/** True Haversine rail distance in km when lat/lon are present on city configs! */
export function distanceBetweenKm(
  a: Point2D & Partial<Pick<CityConfig, 'lat' | 'lon'>>,
  b: Point2D & Partial<Pick<CityConfig, 'lat' | 'lon'>>,
  world: WorldConfig
): number {
  if (
    a.lat !== undefined &&
    a.lon !== undefined &&
    b.lat !== undefined &&
    b.lon !== undefined
  ) {
    const R = 6371;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const s1 = Math.sin(dLat / 2);
    const s2 = Math.sin(dLon / 2);
    const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
    const greatCircle = 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
    return Math.max(25, greatCircle * (world.railCurvatureFactor ?? 1.12));
  }
  return Math.max(25, Math.hypot(b.x - a.x, b.y - a.y) * world.kmPerUnit);
}

const riverBboxCache = new WeakMap<
  WorldConfig,
  Array<{ minX: number; minY: number; maxX: number; maxY: number; points: Point2D[] }>
>();

/** Checks if a line crosses any European river polyline directly (with cached AABB rejection). */
function segmentCrossesRiver(a: Point2D, b: Point2D, world: WorldConfig): boolean {
  let bboxes = riverBboxCache.get(world);
  if (!bboxes) {
    bboxes = world.rivers.map((river) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of river.points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      return { minX, minY, maxX, maxY, points: river.points };
    });
    riverBboxCache.set(world, bboxes);
  }

  const sMinX = Math.min(a.x, b.x);
  const sMaxX = Math.max(a.x, b.x);
  const sMinY = Math.min(a.y, b.y);
  const sMaxY = Math.max(a.y, b.y);

  const ccw = (p1: Point2D, p2: Point2D, p3: Point2D) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  const intersects = (p1: Point2D, p2: Point2D, p3: Point2D, p4: Point2D) =>
    ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4);

  for (const river of bboxes) {
    if (sMaxX < river.minX || sMinX > river.maxX || sMaxY < river.minY || sMinY > river.maxY) continue;
    const pts = river.points;
    for (let i = 0; i < pts.length - 1; i++) {
      if (intersects(a, b, pts[i], pts[i + 1])) return true;
    }
  }
  return false;
}

export interface TrackCostModifiers {
  era: EraNumber;
  lineClass: LineClass;
  techCostMult: number;
  mountainSpeedBonus: number;
  bridgeSpeedBonus: number;
  difficulty: DifficultyConfig;
  companyTrackOffset?: number;
}

export function evaluateTrackProposal(
  cityA: Point2D & Partial<Pick<CityConfig, 'continent' | 'lat' | 'lon'>>,
  cityB: Point2D & Partial<Pick<CityConfig, 'continent' | 'lat' | 'lon'>>,
  terrainMap: TerrainMap,
  config: GameConfigBundle,
  mods: TrackCostModifiers
): TerrainBreakdown {
  const balance: BalanceConfig = config.balance;
  const lineSpec = balance.lineClasses[mods.lineClass] ?? balance.lineClasses.classic_160;
  const waypoints = buildSegmentWaypoints(cityA, cityB, mods.companyTrackOffset ?? 0, config.world);
  const isChunnel = isChannelTunnelPair(cityA, cityB);
  let distanceKm = distanceBetweenKm(cityA, cityB, config.world);
  if (isChunnel && cityA.lon !== undefined && cityA.lat !== undefined && cityB.lon !== undefined && cityB.lat !== undefined) {
    // Realistic Eurostar routing via Coquelles (Calais) <-> Folkestone portal
    const frP = { x: 0, y: 0, lon: 1.815, lat: 50.935 };
    const ukP = { x: 0, y: 0, lon: 1.18, lat: 51.085 };
    const aIsUk = isUkRegion(cityA.continent);
    const d1 = distanceBetweenKm(cityA, aIsUk ? ukP : frP, config.world);
    const dMid = 50.4; // Real Channel Tunnel rail length (km)
    const d2 = distanceBetweenKm(aIsUk ? frP : ukP, cityB, config.world);
    distanceKm = Math.max(distanceKm, Math.round(d1 + dMid + d2));
  }
  const sampleCount = Math.max(14, Math.min(64, Math.ceil(distanceKm / 12)));

  const counts: Record<TerrainType, number> = {
    sea: 0,
    plains: 0,
    forest: 0,
    desert: 0,
    mountain: 0,
    river: 0,
  };
  const samples: Array<{ x: number; y: number; terrain: TerrainType }> = [];

  for (let i = 0; i < sampleCount; i++) {
    const t = sampleCount === 1 ? 0.5 : (i + 0.5) / sampleCount;
    const pt = pointAlongWaypoints(waypoints, t);
    const terrain = terrainMap.sampleAt(pt.x, pt.y);
    counts[terrain]++;
    samples.push({ x: pt.x, y: pt.y, terrain });
  }

  const ratios: Record<TerrainType, number> = {
    sea: counts.sea / sampleCount,
    plains: counts.plains / sampleCount,
    forest: counts.forest / sampleCount,
    desert: counts.desert / sampleCount,
    mountain: counts.mountain / sampleCount,
    river: counts.river / sampleCount,
  };

  if (isChunnel && ratios.sea < 0.08) {
    const delta = 0.08 - ratios.sea;
    ratios.sea = 0.08;
    const donor = ratios.plains >= delta ? 'plains' : ratios.forest >= delta ? 'forest' : 'desert';
    ratios[donor] = Math.max(0, ratios[donor] - delta);
  }

  const crossesRiver = ratios.river >= 0.04 || segmentCrossesRiver(cityA, cityB, config.world);
  if (crossesRiver && ratios.river < 0.07) {
    const delta = 0.07 - ratios.river;
    ratios.river = 0.07;
    const donor = ratios.plains >= delta ? 'plains' : ratios.forest >= delta ? 'forest' : 'desert';
    ratios[donor] = Math.max(0, ratios[donor] - delta);
  }

  const hasSeaCrossing = isChunnel || ratios.sea >= 0.16;
  const hasBridge = crossesRiver || hasSeaCrossing;
  const hasTunnel = ratios.mountain >= 0.22;

  let structureType: TerrainBreakdown['structureType'] = 'surface';
  if (hasSeaCrossing) {
    structureType = 'subsea_tunnel';
  } else if (hasTunnel && ratios.mountain >= ratios.river) {
    structureType = 'tunnel';
  } else if (crossesRiver) {
    structureType = 'bridge';
  }

  const eraConfig = balance.eras.find((e) => e.era === mods.era) ?? balance.eras[0];

  let costMultSum = 0;
  let speedMultSum = 0;
  let steel = 0;
  let wood = 0;
  let stone = 0;
  let elec = 0;

  const terrainTypes: TerrainType[] = ['sea', 'plains', 'forest', 'desert', 'mountain', 'river'];
  for (const t of terrainTypes) {
    const r = ratios[t];
    if (r <= 0) continue;
    const spec = balance.terrain[t];
    costMultSum += r * spec.costMult;
    let sMult = spec.speedMult;
    if (t === 'mountain') sMult = Math.min(1.0, sMult + mods.mountainSpeedBonus);
    if (t === 'river' || t === 'sea') sMult = Math.min(1.0, sMult + mods.bridgeSpeedBonus);
    speedMultSum += r * sMult;
    steel += distanceKm * r * spec.steelPerKm * lineSpec.costMult;
    wood += distanceKm * r * spec.woodPerKm * eraConfig.woodFactor;
    stone += distanceKm * r * spec.stonePerKm * Math.max(1, lineSpec.costMult * 0.85);
    elec += distanceKm * r * spec.elecPerKm * lineSpec.elecMult;
  }

  const baseCash = balance.baseTrackCost + balance.trackCostPerKm * distanceKm;
  const cashCost =
    Math.round(
      (baseCash *
        costMultSum *
        lineSpec.costMult *
        mods.techCostMult *
        mods.difficulty.buildCostMult) /
        100
    ) * 100;

  const materials: Record<MaterialId, number> = {
    steel: Math.max(4, Math.ceil(steel)),
    wood: Math.max(2, Math.ceil(wood)),
    stone: Math.max(2, Math.ceil(stone)),
    fuel: 0,
    electronics: Math.max(
      mods.lineClass === 'nonelec_120' || mods.lineClass === 'classic_160' ? 0 : 4,
      Math.ceil(elec)
    ),
  };

  return {
    distanceKm: Math.round(distanceKm),
    lineClass: mods.lineClass,
    speedLimitKmh: lineSpec.speedLimitKmh,
    ratios,
    hasBridge,
    hasTunnel,
    hasSeaCrossing,
    structureType,
    samples,
    waypoints,
    cashCost,
    materials,
    avgSpeedMult: Math.max(0.62, Math.min(1.0, speedMultSum)),
  };
}
