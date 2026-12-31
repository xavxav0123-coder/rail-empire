import type {
  CompanyId,
  DetailedStation,
  GameConfigBundle,
  GameState,
  Point2D,
  StationType,
  TrackSegment,
} from './types.ts';
import { getCityById } from './config.ts';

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

const RIVAL_BASE_OFFSETS: Record<Exclude<CompanyId, 'player'>, Point2D> = {
  ironclad: { x: -11, y: -9 },
  atlas: { x: 11, y: -9 },
  emerald: { x: 0, y: 12 },
};

const PLAYER_EXTRA_OFFSETS: Point2D[] = [
  { x: 0, y: 0 },
  { x: 14, y: -7 },
  { x: -14, y: 8 },
  { x: 9, y: 13 },
];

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

export function getDefaultStationOffset(
  companyId: CompanyId,
  existingInCity: DetailedStation[],
  maxRadius: number
): Point2D {
  const used = existingInCity.map((s) => ({ x: s.offsetX, y: s.offsetY }));
  const isClear = (pt: Point2D, minDist = 9) =>
    used.every((u) => Math.hypot(u.x - pt.x, u.y - pt.y) >= minDist);

  if (companyId !== 'player' && existingInCity.filter((s) => s.companyId === companyId).length === 0) {
    const pref = RIVAL_BASE_OFFSETS[companyId];
    if (isClear(pref, 7)) return pref;
  } else if (companyId === 'player') {
    for (const cand of PLAYER_EXTRA_OFFSETS) {
      if (isClear(cand, 7.5)) return cand;
    }
  }

  // Deterministic spiral search within maxRadius so stations never stack cleanly on top of each other
  const count = existingInCity.length;
  for (let attempt = 0; attempt < 24; attempt++) {
    const ang = ((count * 2.39996 + attempt * 0.72) % (Math.PI * 2));
    const r = Math.min(maxRadius - 3, 10 + Math.floor(attempt / 4) * 5.5);
    const cand = { x: Math.round(Math.cos(ang) * r * 10) / 10, y: Math.round(Math.sin(ang) * r * 10) / 10 };
    if (isClear(cand, 6.5)) return cand;
  }
  const fallbackAng = count * 1.9;
  const fallbackR = Math.min(maxRadius - 4, 14);
  return {
    x: Math.round(Math.cos(fallbackAng) * fallbackR * 10) / 10,
    y: Math.round(Math.sin(fallbackAng) * fallbackR * 10) / 10,
  };
}

export function computeStationAngleFromTracks(
  config: GameConfigBundle,
  tracks: TrackSegment[],
  companyId: CompanyId,
  cityId: string,
  offset: Point2D = { x: 0, y: 0 }
): number {
  const city = getCityById(config, cityId);
  if (!city) return 0;
  const sx = city.x + offset.x;
  const sy = city.y + offset.y;
  const relevant = tracks.filter(
    (t) => t.companyId === companyId && (t.cityA === cityId || t.cityB === cityId)
  );
  if (relevant.length === 0) return 0;

  // Use average double-angle vector so opposing tracks reinforce the same rail axis
  let cos2 = 0;
  let sin2 = 0;
  for (const seg of relevant) {
    const otherId = seg.cityA === cityId ? seg.cityB : seg.cityA;
    const other = getCityById(config, otherId);
    if (!other) continue;
    const ang = Math.atan2(other.y - sy, other.x - sx);
    cos2 += Math.cos(ang * 2);
    sin2 += Math.sin(ang * 2);
  }
  if (Math.hypot(cos2, sin2) < 1e-4) return 0;
  return 0.5 * Math.atan2(sin2, cos2);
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
  } = {}
): DetailedStation {
  const nodes = getStationNodes(state);
  const inCity = nodes.filter((s) => s.cityId === cityId);
  const mineInCity = inCity.filter((s) => s.companyId === companyId);
  const takenNames = new Set(inCity.map((s) => s.name));
  const maxRadius = config.balance.stationOps.maxOffsetRadius;

  const offset =
    opts.offsetX !== undefined && opts.offsetY !== undefined
      ? clampStationOffset(opts.offsetX, opts.offsetY, maxRadius)
      : getDefaultStationOffset(companyId, inCity, maxRadius);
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
    angle: computeStationAngleFromTracks(config, state.tracks, companyId, cityId, offset),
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
