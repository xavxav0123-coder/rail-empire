import type {
  CityConfig,
  CompanyId,
  DetailedStation,
  GameConfigBundle,
  GameState,
  Point2D,
  StationType,
  TrackSegment,
  WorldConfig,
} from './types.ts';
import { getCityById } from './config.ts';
import { isChannelTunnelPair, isUkRegion, type TerrainMap } from './terrain.ts';

const CITY_STATION_NAMES: Record<string, string[]> = {
  paris: ['Paris-Lyon', 'Paris-Nord', 'Paris-Montparnasse', 'Paris-Est'],
  lyon: ['Lyon Part-Dieu', 'Lyon Perrache', 'Lyon Saint-Exupéry', 'Lyon Vaise'],
  marseille: ['Marseille St-Charles', 'Marseille Blancarde', 'Marseille Prado', 'Marseille L’Estaque'],
  lille: ['Lille-Flandres', 'Lille-Europe', 'Lille Porte de Douai', 'Lille Lomme'],
  bordeaux: ['Bordeaux St-Jean', 'Bordeaux Bastide', 'Bordeaux Mérignac', 'Bordeaux Caudéran'],
  toulouse: ['Toulouse Matabiau', 'Toulouse St-Agne', 'Toulouse Empalot', 'Toulouse Colomiers'],
  nantes: ['Nantes Centrale', 'Nantes Chantenay', 'Nantes Haluchère', 'Nantes Rezé'],
  strasbourg: ['Strasbourg-Ville', 'Strasbourg-Krimmeri', 'Strasbourg-Neudorf', 'Strasbourg-Port'],
  nice: ['Nice-Ville', 'Nice St-Augustin', 'Nice-Riquier', 'Nice-Pont-Michel'],
  rennes: ['Rennes Centrale', 'Rennes Pontchaillou', 'Rennes La Poterie', 'Rennes Cesson'],
  montpellier: ['Montpellier St-Roch', 'Montpellier Sud de France', 'Montpellier Sabines', 'Montpellier Celleneuve'],
  sete: ['Sète Gare Maritime', 'Sète Centre', 'Sète Corniche', 'Sète Frontignan'],
  london: ['London St Pancras', 'London Euston', 'London Victoria', 'London Waterloo'],
  birmingham: ['Birmingham New St', 'Birmingham Moor St', 'Birmingham Snow Hill', 'Birmingham Curzon St'],
  manchester: ['Manchester Piccadilly', 'Manchester Victoria', 'Manchester Oxford Rd', 'Manchester Deansgate'],
  leeds: ['Leeds City', 'Leeds New Lane', 'Leeds Burley', 'Leeds Holbeck'],
  brussels: ['Bruxelles-Midi', 'Bruxelles-Nord', 'Bruxelles-Central', 'Bruxelles-Luxembourg'],
  amsterdam: ['Amsterdam Centraal', 'Amsterdam Zuid', 'Amsterdam Amstel', 'Amsterdam Sloterdijk'],
  zurich: ['Zürich HB', 'Zürich Oerlikon', 'Zürich Altstetten', 'Zürich Stadelhofen'],
  geneva: ['Genève Cornavin', 'Genève Aéroport', 'Genève Eaux-Vives', 'Genève Lancy'],
  innsbruck: ['Innsbruck Hbf', 'Innsbruck West', 'Innsbruck Ost', 'Innsbruck Messe'],
  milan: ['Milano Centrale', 'Milano Porta Garibaldi', 'Milano Rogoredo', 'Milano Lambrate'],
  turin: ['Torino Porta Nuova', 'Torino Porta Susa', 'Torino Lingotto', 'Torino Stura'],
  venice: ['Venezia Santa Lucia', 'Venezia Mestre', 'Venezia Porto Marghera', 'Venezia San Marco'],
  bologna: ['Bologna Centrale', 'Bologna AV', 'Bologna San Ruffillo', 'Bologna Corticella'],
  genoa: ['Genova Piazza Principe', 'Genova Brignole', 'Genova Sampierdarena', 'Genova Voltri'],
  rome: ['Roma Termini', 'Roma Tiburtina', 'Roma Ostiense', 'Roma Tuscolana'],
  naples: ['Napoli Centrale', 'Napoli Afragola', 'Napoli Campi Flegrei', 'Napoli Mergellina'],
  bari: ['Bari Centrale', 'Bari Parco Sud', 'Bari Marconi', 'Bari Torre a Mare'],
  madrid: ['Madrid Atocha', 'Madrid Chamartín', 'Madrid Príncipe Pío', 'Madrid Nuevos Ministerios'],
  barcelona: ['Barcelona Sants', 'Barcelona França', 'Barcelona La Sagrera', 'Barcelona Clot'],
  berlin: ['Berlin Hbf', 'Berlin Ostbahnhof', 'Berlin Südkreuz', 'Berlin Spandau'],
  munich: ['München Hbf', 'München Ost', 'München Pasing', 'München Donnersbergerbrücke'],
  hamburg: ['Hamburg Hbf', 'Hamburg Altona', 'Hamburg Dammtor', 'Hamburg Harburg'],
  frankfurt: ['Frankfurt (Main) Hbf', 'Frankfurt Süd', 'Frankfurt Flughafen', 'Frankfurt West'],
  cologne: ['Köln Hbf', 'Köln Messe/Deutz', 'Köln Ehrenfeld', 'Köln Süd'],
  dusseldorf: ['Düsseldorf Hbf', 'Düsseldorf Flughafen', 'Düsseldorf Bilk', 'Düsseldorf Rath'],
  stuttgart: ['Stuttgart Hbf', 'Stuttgart Vaihingen', 'Stuttgart Bad Cannstatt', 'Stuttgart Nord'],
};

const RIVAL_SUFFIX: Record<Exclude<CompanyId, 'player'>, string> = {
  ironclad: 'Sud',
  atlas: 'Libre',
  emerald: 'Horizon',
};

// Wider spacing so multiple stations per city never crowd or overlap at close zoom
const RIVAL_BASE_OFFSETS: Record<Exclude<CompanyId, 'player'>, Point2D> = {
  ironclad: { x: -20, y: -14 },
  atlas: { x: 20, y: -14 },
  emerald: { x: 0, y: 21 },
};

const PLAYER_EXTRA_OFFSETS: Point2D[] = [
  { x: 0, y: 0 },
  { x: 23, y: -8 },
  { x: -22, y: 12 },
  { x: 12, y: 22 },
];

export interface StationMetrics {
  visualTracks: number;
  halfL: number;
  lanePitch: number;
  halfW: number;
}

/** Canonical world-space metrics for station geometry & exact platform portals. */
export function getStationCanonicalMetrics(station: Pick<DetailedStation, 'level' | 'platforms'>): StationMetrics {
  const visualTracks = Math.max(2, Math.min(6, Math.ceil(station.platforms / 2) + (station.level >= 2 ? 1 : 0)));
  const halfL = 5.2 + station.level * 1.1;
  const lanePitch = 1.65;
  const halfW = (visualTracks - 1) * lanePitch * 0.5 + 1.85;
  return { visualTracks, halfL, lanePitch, halfW };
}

/** Smooth zoom-adaptive visual scale so stations look crisp at every zoom level without oversizing. */
export function getStationVisualScale(zoom: number): number {
  const z = Math.max(0.5, zoom);
  return Math.max(0.52, Math.min(1.0, 1.0 / Math.pow(Math.max(1.0, z), 0.36)));
}

export function getStationPlatformsForLevel(config: GameConfigBundle, level: number): number {
  const spec = config.balance.stationLevels.find((s) => s.level === level);
  return spec?.platforms ?? Math.max(2, level * 2);
}

export function getDefaultStationName(
  config: GameConfigBundle,
  cityId: string,
  companyId: CompanyId,
  existingCountForCompany: number,
  takenNames: Set<string>
): string {
  const cityName = getCityById(config, cityId)?.name ?? cityId;
  const presets = CITY_STATION_NAMES[cityId] ?? [
    `${cityName} Centrale`,
    `${cityName} Nord`,
    `${cityName} Sud`,
    `${cityName} Est`,
  ];

  if (companyId === 'player') {
    for (const candidate of presets) {
      if (!takenNames.has(candidate)) return candidate;
    }
    return `${cityName} Gare ${existingCountForCompany + 1}`;
  }

  const tag = RIVAL_SUFFIX[companyId];
  const base = existingCountForCompany === 0 ? `${cityName} ${tag}` : `${cityName} ${tag} ${existingCountForCompany + 1}`;
  if (!takenNames.has(base)) return base;
  return `${cityName} ${tag} ${existingCountForCompany + 2}`;
}

/** Keeps any station coordinate firmly on dry land (searching inward/nearby if a coastal city point grazes water). */
export function snapOffsetToLand(
  city: Pick<CityConfig, 'x' | 'y'>,
  offsetX: number,
  offsetY: number,
  terrainMap: TerrainMap | undefined,
  maxRadius: number
): Point2D {
  const clamped = clampStationOffset(offsetX, offsetY, maxRadius);
  if (!terrainMap) return clamped;

  const isComfortablyOnLand = (wx: number, wy: number) =>
    terrainMap.isLand(wx, wy) &&
    terrainMap.isLand(wx + 2.2, wy) &&
    terrainMap.isLand(wx - 2.2, wy) &&
    terrainMap.isLand(wx, wy + 2.2) &&
    terrainMap.isLand(wx, wy - 2.2);

  const tx = city.x + clamped.x;
  const ty = city.y + clamped.y;
  if (isComfortablyOnLand(tx, ty)) return clamped;

  // Prefer closest comfortably-dry land point near the desired offset within maxRadius
  const searchCenters: Point2D[] = [{ x: tx, y: ty }];
  if (Math.hypot(clamped.x, clamped.y) > 3) searchCenters.push({ x: city.x, y: city.y });

  for (const strict of [true, false]) {
    for (const sc of searchCenters) {
      for (let r = 1.5; r <= maxRadius + 8; r += 2) {
        const steps = r <= 6 ? 16 : 24;
        for (let k = 0; k < steps; k++) {
          const ang = (k / steps) * Math.PI * 2;
          const wx = sc.x + Math.cos(ang) * r;
          const wy = sc.y + Math.sin(ang) * r;
          const ox = wx - city.x;
          const oy = wy - city.y;
          if (Math.hypot(ox, oy) > maxRadius + 0.5) continue;
          if (strict ? isComfortablyOnLand(wx, wy) : terrainMap.isLand(wx, wy)) {
            return { x: Math.round(ox * 10) / 10, y: Math.round(oy * 10) / 10 };
          }
        }
      }
    }
  }
  return clamped;
}

export function getDefaultStationOffset(
  companyId: CompanyId,
  existingInCity: DetailedStation[],
  maxRadius: number,
  city?: Pick<CityConfig, 'x' | 'y'>,
  terrainMap?: TerrainMap
): Point2D {
  const used = existingInCity.map((s) => ({ x: s.offsetX, y: s.offsetY }));
  const isClear = (pt: Point2D, minDist: number) =>
    used.every((u) => Math.hypot(u.x - pt.x, u.y - pt.y) >= minDist);
  const onLandOk = (pt: Point2D) =>
    !city || !terrainMap
      ? true
      : terrainMap.isLand(city.x + pt.x, city.y + pt.y);

  const trySnap = (pt: Point2D): Point2D =>
    city && terrainMap ? snapOffsetToLand(city, pt.x, pt.y, terrainMap, maxRadius) : clampStationOffset(pt.x, pt.y, maxRadius);

  // First try company's preferred offsets (must be on land and well spaced)
  const prefs =
    companyId !== 'player' && existingInCity.filter((s) => s.companyId === companyId).length === 0
      ? [RIVAL_BASE_OFFSETS[companyId]]
      : companyId === 'player'
      ? PLAYER_EXTRA_OFFSETS
      : [];

  for (const minDist of [18, 12.5]) {
    for (const raw of prefs) {
      const snapped = trySnap(raw);
      if (isClear(snapped, minDist) && onLandOk(snapped)) return snapped;
    }
  }

  // Golden-angle spiral search over maxRadius prioritizing dry land & generous spacing
  const count = existingInCity.length;
  for (const minDist of [19, 14, 10]) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const ang = (count * 2.39996 + attempt * 0.618034 * Math.PI * 2) % (Math.PI * 2);
      const r = Math.min(maxRadius - 3, 14 + Math.floor(attempt / 6) * 6.5);
      const cand = { x: Math.round(Math.cos(ang) * r * 10) / 10, y: Math.round(Math.sin(ang) * r * 10) / 10 };
      if (!onLandOk(cand)) continue;
      const snapped = trySnap(cand);
      if (isClear(snapped, minDist)) return snapped;
    }
  }

  const fallbackAng = count * 1.9;
  const fallbackR = Math.min(maxRadius - 4, 20);
  return trySnap({
    x: Math.cos(fallbackAng) * fallbackR,
    y: Math.sin(fallbackAng) * fallbackR,
  });
}

/**
 * Computes optimal station heading angle from connected route neighbors (or company tracks).
 * - Through stations use double-angle averaging so opposing lines align smoothly across platforms.
 * - Terminus stations point their OPEN throat (+dir) TOWARD the average connected direction,
 *   keeping the headhouse and red buffer stops cleanly behind the dead-end bays!
 */
export function computeStationAngleFromNeighbors(
  station: DetailedStation,
  stationPos: Point2D,
  neighborPositions: Point2D[]
): number {
  if (neighborPositions.length === 0) return station.angle || 0;

  if (station.stationType === 'terminus') {
    let sx = 0;
    let sy = 0;
    for (const p of neighborPositions) {
      const dx = p.x - stationPos.x;
      const dy = p.y - stationPos.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-3) continue;
      sx += dx / len;
      sy += dy / len;
    }
    if (Math.hypot(sx, sy) < 1e-4) {
      const first = neighborPositions[0];
      return Math.atan2(first.y - stationPos.y, first.x - stationPos.x);
    }
    return Math.atan2(sy, sx);
  }

  // Through station: reinforce collinear rail axis via double-angle average
  let cos2 = 0;
  let sin2 = 0;
  for (const p of neighborPositions) {
    const dx = p.x - stationPos.x;
    const dy = p.y - stationPos.y;
    if (Math.hypot(dx, dy) < 1e-3) continue;
    const ang = Math.atan2(dy, dx);
    cos2 += Math.cos(ang * 2);
    sin2 += Math.sin(ang * 2);
  }
  if (Math.hypot(cos2, sin2) < 1e-4) {
    const first = neighborPositions[0];
    return Math.atan2(first.y - stationPos.y, first.x - stationPos.x);
  }
  return 0.5 * Math.atan2(sin2, cos2);
}

export function computeStationAngleFromTracks(
  config: GameConfigBundle,
  tracks: TrackSegment[],
  companyId: CompanyId,
  cityId: string,
  offset: Point2D = { x: 0, y: 0 },
  stationType: StationType = 'through'
): number {
  const city = getCityById(config, cityId);
  if (!city) return 0;
  const stPos = { x: city.x + offset.x, y: city.y + offset.y };
  const neighbors: Point2D[] = [];
  for (const seg of tracks) {
    if (seg.companyId !== companyId) continue;
    if (seg.cityA !== cityId && seg.cityB !== cityId) continue;
    const otherId = seg.cityA === cityId ? seg.cityB : seg.cityA;
    const other = getCityById(config, otherId);
    if (other) neighbors.push({ x: other.x, y: other.y });
  }
  return computeStationAngleFromNeighbors(
    {
      id: '',
      cityId,
      companyId,
      name: '',
      stationType,
      level: 1,
      platforms: 2,
      offsetX: offset.x,
      offsetY: offset.y,
      angle: 0,
      builtMonth: 0,
    },
    stPos,
    neighbors
  );
}

/**
 * Returns the exact platform exit/entry portal coordinate and OUTWARD unit tangent vector
 * for a station facing a target point `towardPt`.
 */
export function getStationPortal(
  config: GameConfigBundle,
  station: DetailedStation,
  towardPt: Point2D
): { center: Point2D; portal: Point2D; tangent: Point2D } {
  const center = getStationWorldPos(config, station);
  const { halfL } = getStationCanonicalMetrics(station);
  const ux = Math.cos(station.angle);
  const uy = Math.sin(station.angle);

  if (station.stationType === 'terminus') {
    // Open throat is ALWAYS the +dir end; headhouse & crimson buffer stops sit at -dir
    return {
      center,
      portal: { x: center.x + ux * halfL, y: center.y + uy * halfL },
      tangent: { x: ux, y: uy },
    };
  }

  // Through station: exit out the end facing closer to `towardPt`
  const dot = (towardPt.x - center.x) * ux + (towardPt.y - center.y) * uy;
  const sign = dot >= 0 ? 1 : -1;
  return {
    center,
    portal: { x: center.x + ux * halfL * sign, y: center.y + uy * halfL * sign },
    tangent: { x: ux * sign, y: uy * sign },
  };
}

function sampleCubicBezier(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, steps: number): Point2D[] {
  const out: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const inv2 = inv * inv;
    const t2 = t * t;
    const b0 = inv2 * inv;
    const b1 = 3 * inv2 * t;
    const b2 = 3 * inv * t2;
    const b3 = t2 * t;
    out.push({
      x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
      y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
    });
  }
  return out;
}

function projectLonLat(lon: number, lat: number, world: WorldConfig): Point2D | null {
  const proj = world.projection;
  if (!proj) return null;
  return {
    x: proj.padX + ((lon - proj.lonMin) / (proj.lonMax - proj.lonMin)) * (world.width - 2 * proj.padX),
    y: proj.padY + ((proj.latMax - lat) / (proj.latMax - proj.latMin)) * (world.height - 2 * proj.padY),
  };
}

/**
 * Generates a smooth, tangent-matched track polyline connecting `stA`'s platform center & portal
 * directly into `stB`'s portal & platform center (handling Channel Tunnel portals cleanly too).
 */
export function buildStationToStationWaypoints(
  config: GameConfigBundle,
  stA: DetailedStation,
  stB: DetailedStation,
  terrainMap?: TerrainMap,
  lateralCurveOffset = 0
): Point2D[] {
  const cityA = getCityById(config, stA.cityId);
  const cityB = getCityById(config, stB.cityId);
  const centerA = getStationWorldPos(config, stA);
  const centerB = getStationWorldPos(config, stB);

  // Special case: cross-Channel corridor smoothly enters Coquelles / Folkestone portals
  if (cityA && cityB && isChannelTunnelPair(cityA, cityB)) {
    const frPortal = projectLonLat(1.815, 50.935, config.world);
    const ukPortal = projectLonLat(1.18, 51.085, config.world);
    if (frPortal && ukPortal) {
      const aIsUk = isUkRegion(cityA.continent);
      const p1 = aIsUk ? ukPortal : frPortal;
      const p2 = aIsUk ? frPortal : ukPortal;
      const portA = getStationPortal(config, stA, p1);
      const portB = getStationPortal(config, stB, p2);
      const d1 = Math.hypot(p1.x - portA.portal.x, p1.y - portA.portal.y);
      const d2 = Math.hypot(portB.portal.x - p2.x, portB.portal.y - p2.y);
      const h1 = Math.min(55, Math.max(8, d1 * 0.35));
      const h2 = Math.min(55, Math.max(8, d2 * 0.35));
      const leg1 = sampleCubicBezier(
        portA.portal,
        { x: portA.portal.x + portA.tangent.x * h1, y: portA.portal.y + portA.tangent.y * h1 },
        { x: (portA.portal.x + p1.x) * 0.5, y: (portA.portal.y + p1.y) * 0.5 },
        p1,
        Math.max(8, Math.min(20, Math.ceil(d1 / 12)))
      );
      const leg2 = sampleCubicBezier(
        p2,
        { x: (p2.x + portB.portal.x) * 0.5, y: (p2.y + portB.portal.y) * 0.5 },
        { x: portB.portal.x + portB.tangent.x * h2, y: portB.portal.y + portB.tangent.y * h2 },
        portB.portal,
        Math.max(8, Math.min(20, Math.ceil(d2 / 12)))
      );
      return [portA.center, ...leg1, ...leg2, portB.center];
    }
  }

  const portA = getStationPortal(config, stA, centerB);
  const portB = getStationPortal(config, stB, centerA);
  const dx = portB.portal.x - portA.portal.x;
  const dy = portB.portal.y - portA.portal.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 1.5) {
    return [portA.center, portA.portal, portB.portal, portB.center];
  }

  // Perpendicular normal for subtle rival lane separation
  const nx = -dy / dist;
  const ny = dx / dist;

  // Test curve handle scale so coastal curves don't unnecessarily dip out into the sea
  const steps = Math.max(14, Math.min(44, Math.ceil(dist / 11)));
  let handleFactor = 0.28;
  let curvePts: Point2D[] = [];
  for (let pass = 0; pass < 2; pass++) {
    const h = Math.max(6, Math.min(dist * 0.42, Math.max(10, dist * handleFactor)));
    const c1: Point2D = {
      x: portA.portal.x + portA.tangent.x * h + nx * lateralCurveOffset * 0.55,
      y: portA.portal.y + portA.tangent.y * h + ny * lateralCurveOffset * 0.55,
    };
    const c2: Point2D = {
      x: portB.portal.x + portB.tangent.x * h + nx * lateralCurveOffset * 0.55,
      y: portB.portal.y + portB.tangent.y * h + ny * lateralCurveOffset * 0.55,
    };
    curvePts = sampleCubicBezier(portA.portal, c1, c2, portB.portal, steps);
    if (!terrainMap || pass === 1) break;
    // Check if midpoint chord is land while curve bulged into sea
    const midChordX = (portA.portal.x + portB.portal.x) * 0.5;
    const midChordY = (portA.portal.y + portB.portal.y) * 0.5;
    const curveHasSea = curvePts.slice(2, -2).some((pt) => !terrainMap.isLand(pt.x, pt.y));
    if (curveHasSea && terrainMap.isLand(midChordX, midChordY)) {
      handleFactor = 0.14;
    } else {
      break;
    }
  }

  return [portA.center, ...curvePts, portB.center];
}

export function clampStationOffset(offsetX: number, offsetY: number, maxRadius: number): Point2D {
  const x = Number.isFinite(offsetX) ? offsetX : 0;
  const y = Number.isFinite(offsetY) ? offsetY : 0;
  const dist = Math.hypot(x, y);
  if (dist <= maxRadius) {
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  }
  const scale = maxRadius / dist;
  return {
    x: Math.round(x * scale * 10) / 10,
    y: Math.round(y * scale * 10) / 10,
  };
}

export function getStationWorldPos(
  config: GameConfigBundle,
  station: DetailedStation
): Point2D {
  const city = getCityById(config, station.cityId);
  if (!city) return { x: station.offsetX, y: station.offsetY };
  return { x: city.x + station.offsetX, y: city.y + station.offsetY };
}

export function getStationNodes(state: GameState): DetailedStation[] {
  if (!Array.isArray(state.stationNodes)) state.stationNodes = [];
  return state.stationNodes;
}

export function findStationById(state: GameState, stationId: string | null | undefined): DetailedStation | undefined {
  if (!stationId || !Array.isArray(state.stationNodes)) return undefined;
  return state.stationNodes.find((s) => s.id === stationId);
}

export function findStationsInCity(
  state: GameState,
  cityId: string,
  companyId?: CompanyId
): DetailedStation[] {
  if (!Array.isArray(state.stationNodes)) return [];
  return state.stationNodes.filter(
    (s) => s.cityId === cityId && (!companyId || s.companyId === companyId)
  );
}

export function findPrimaryStationInCity(
  state: GameState,
  companyId: CompanyId,
  cityId: string
): DetailedStation | undefined {
  const list = findStationsInCity(state, cityId, companyId);
  if (list.length === 0) return undefined;
  return list.reduce((best, cur) => (cur.level > best.level ? cur : best), list[0]);
}

export function createStationNode(
  state: GameState,
  config: GameConfigBundle,
  companyId: CompanyId,
  cityId: string,
  opts: {
    name?: string;
    stationType?: StationType;
    level?: number;
    offsetX?: number;
    offsetY?: number;
    builtMonth?: number;
  } = {},
  terrainMap?: TerrainMap
): DetailedStation {
  const nodes = getStationNodes(state);
  const inCity = nodes.filter((s) => s.cityId === cityId);
  const mineInCity = inCity.filter((s) => s.companyId === companyId);
  const takenNames = new Set(inCity.map((s) => s.name));
  const maxRadius = config.balance.stationOps.maxOffsetRadius;
  const city = getCityById(config, cityId);

  const offset =
    opts.offsetX !== undefined && opts.offsetY !== undefined
      ? city && terrainMap
        ? snapOffsetToLand(city, opts.offsetX, opts.offsetY, terrainMap, maxRadius)
        : clampStationOffset(opts.offsetX, opts.offsetY, maxRadius)
      : getDefaultStationOffset(companyId, inCity, maxRadius, city, terrainMap);
  const level = Math.max(1, Math.min(5, Math.round(opts.level ?? 1)));
  const stationType: StationType = opts.stationType === 'terminus' ? 'terminus' : 'through';
  const cleanName = (opts.name ?? '').trim();

  const node: DetailedStation = {
    id: `stn_${state.nextEntityId++}`,
    cityId,
    companyId,
    name: cleanName || getDefaultStationName(config, cityId, companyId, mineInCity.length, takenNames),
    stationType,
    level,
    platforms: getStationPlatformsForLevel(config, level),
    offsetX: offset.x,
    offsetY: offset.y,
    angle: computeStationAngleFromTracks(config, state.tracks, companyId, cityId, offset, stationType),
    builtMonth: opts.builtMonth ?? state.monthIndex,
    relocatedCount: 0,
  };
  nodes.push(node);
  return node;
}

/** Smoothly shifts start/end endpoints of a waypoint polyline onto exact station coordinates. */
export function anchorWaypointsToEndpoints(
  waypoints: Point2D[],
  startPt: Point2D,
  endPt: Point2D
): Point2D[] {
  const n = waypoints.length;
  if (n < 2) return [startPt, endPt];
  const dStartX = startPt.x - waypoints[0].x;
  const dStartY = startPt.y - waypoints[0].y;
  const dEndX = endPt.x - waypoints[n - 1].x;
  const dEndY = endPt.y - waypoints[n - 1].y;
  if (Math.hypot(dStartX, dStartY) < 0.05 && Math.hypot(dEndX, dEndY) < 0.05) {
    return waypoints;
  }
  const out: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const w0 = Math.pow(1 - t, 1.35);
    const w1 = Math.pow(t, 1.35);
    out.push({
      x: waypoints[i].x + dStartX * w0 + dEndX * w1,
      y: waypoints[i].y + dStartY * w0 + dEndY * w1,
    });
  }
  return out;
}
