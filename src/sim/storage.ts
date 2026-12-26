import type { GameSettings, GameState, SaveSlotMeta } from './types.ts';
import { getCompanyConnectedCities } from './graph.ts';

const SAVE_PREFIX = 'rail-empire-fr-slot-';
const SETTINGS_KEY = 'rail-empire-settings-v2';
export const SAVE_VERSION = 2;

export interface SaveResult {
  ok: boolean;
  error?: string;
  bytes?: number;
  verifiedAtIso?: string;
}

export interface LoadResult {
  state: GameState | null;
  error?: string;
  savedAtIso?: string;
}

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.72,
  musicVolume: 0.45,
  sfxVolume: 0.78,
  muted: false,
  colorblindSymbols: true,
  reducedMotion: false,
  dayNightEnabled: true,
  weatherEnabled: true,
  autosaveEnabled: true,
  tutorialEnabled: true,
  visibleCompanies: {
    player: true,
    ironclad: true,
    atlas: true,
    emerald: true,
  },
};

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

export function isValidGameState(candidate: unknown): candidate is GameState {
  if (!candidate || typeof candidate !== 'object') return false;
  const st = candidate as Partial<GameState>;
  return Boolean(
    st.companies &&
      typeof st.companies === 'object' &&
      st.companies.player &&
      typeof st.companies.player.cash === 'number' &&
      Array.isArray(st.tracks) &&
      Array.isArray(st.trains) &&
      Array.isArray(st.routes) &&
      st.cities &&
      typeof st.cities === 'object' &&
      st.market &&
      typeof st.market === 'object'
  );
}

function describeStorageError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return 'Browser storage quota exceeded. Export a backup file or delete an old slot.';
    }
    if (err.name === 'SecurityError') {
      return 'Browser blocked localStorage (private mode or embedded view). Use Export Backup instead.';
    }
    return err.message || err.name;
  }
  return 'Unknown storage error';
}

export function saveGameToSlot(
  slot: number,
  state: GameState,
  netWorth: number
): SaveResult {
  if (!hasStorage()) {
    return {
      ok: false,
      error: 'localStorage is unavailable in this browser. Use Export Backup to save your progress.',
    };
  }
  if (!isValidGameState(state)) {
    return { ok: false, error: 'Cannot save: game state is incomplete or invalid.' };
  }

  const key = `${SAVE_PREFIX}${slot}`;
  const savedAtIso = new Date().toISOString();
  const payload = {
    version: SAVE_VERSION,
    savedAtIso,
    netWorth: Math.round(netWorth),
    state: { ...state, savedAtIso },
  };

  let serialized: string;
  try {
    serialized = JSON.stringify(payload);
  } catch (err) {
    return { ok: false, error: `Could not serialize save: ${describeStorageError(err)}` };
  }

  try {
    localStorage.setItem(key, serialized);
  } catch (err) {
    return { ok: false, error: describeStorageError(err) };
  }

  // Strictly read back & verify the persisted payload before claiming success!
  try {
    const readBackRaw = localStorage.getItem(key);
    if (!readBackRaw) {
      return { ok: false, error: 'Save verification failed: storage returned empty after write.' };
    }
    const parsed = JSON.parse(readBackRaw) as {
      version?: number;
      savedAtIso?: string;
      state?: GameState;
    };
    if (
      parsed.version !== SAVE_VERSION ||
      parsed.savedAtIso !== savedAtIso ||
      !isValidGameState(parsed.state) ||
      parsed.state.tracks.length !== state.tracks.length ||
      parsed.state.trains.length !== state.trains.length
    ) {
      return {
        ok: false,
        error: 'Save verification failed: stored data did not match current game state.',
      };
    }
    return {
      ok: true,
      bytes: serialized.length,
      verifiedAtIso: savedAtIso,
    };
  } catch (err) {
    return {
      ok: false,
      error: `Save verification failed: ${describeStorageError(err)}`,
    };
  }
}

export function loadGameFromSlotDetailed(slot: number): LoadResult {
  if (!hasStorage()) {
    return { state: null, error: 'localStorage is unavailable in this browser.' };
  }
  const key = `${SAVE_PREFIX}${slot}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return { state: null, error: 'Save slot is empty.' };
    const parsed = JSON.parse(raw) as {
      version?: number;
      savedAtIso?: string;
      state?: unknown;
    };
    if (!parsed || parsed.version !== SAVE_VERSION) {
      return {
        state: null,
        error: `Incompatible save version (found ${String(parsed?.version)}, expected ${SAVE_VERSION}).`,
      };
    }
    if (!isValidGameState(parsed.state)) {
      return { state: null, error: 'Save data is corrupted or missing required fields.' };
    }
    return { state: parsed.state, savedAtIso: parsed.savedAtIso ?? parsed.state.savedAtIso };
  } catch (err) {
    return { state: null, error: `Could not read save: ${describeStorageError(err)}` };
  }
}

export function loadGameFromSlot(slot: number): GameState | null {
  return loadGameFromSlotDetailed(slot).state;
}

export function exportSaveToJson(state: GameState, netWorth: number): string {
  const savedAtIso = new Date().toISOString();
  return JSON.stringify(
    {
      format: 'rail-empire-france-backup',
      version: SAVE_VERSION,
      savedAtIso,
      netWorth: Math.round(netWorth),
      state: { ...state, savedAtIso },
    },
    null,
    2
  );
}

export function importSaveFromJson(jsonText: string): LoadResult {
  try {
    const parsed = JSON.parse(jsonText) as {
      version?: number;
      savedAtIso?: string;
      state?: unknown;
    };
    if (!parsed || typeof parsed !== 'object') {
      return { state: null, error: 'Backup file is not a valid JSON object.' };
    }
    if (parsed.version !== SAVE_VERSION) {
      return {
        state: null,
        error: `Unsupported backup version (found ${String(parsed.version)}, expected ${SAVE_VERSION}).`,
      };
    }
    if (!isValidGameState(parsed.state)) {
      return { state: null, error: 'Backup file is missing required game state.' };
    }
    return {
      state: parsed.state,
      savedAtIso: parsed.savedAtIso ?? parsed.state.savedAtIso,
    };
  } catch (err) {
    return { state: null, error: `Invalid JSON backup file: ${describeStorageError(err)}` };
  }
}

export function deleteSaveSlot(slot: number): void {
  if (!hasStorage()) return;
  try {
    localStorage.removeItem(`${SAVE_PREFIX}${slot}`);
  } catch {
    // ignore storage errors
  }
}

export function listSaveSlots(): SaveSlotMeta[] {
  const slots: SaveSlotMeta[] = [];
  for (let slot = 0; slot <= 3; slot++) {
    if (!hasStorage()) {
      slots.push({ slot, empty: true });
      continue;
    }
    try {
      const raw = localStorage.getItem(`${SAVE_PREFIX}${slot}`);
      if (!raw) {
        slots.push({ slot, empty: true });
        continue;
      }
      const parsed = JSON.parse(raw) as {
        version?: number;
        savedAtIso?: string;
        netWorth?: number;
        state?: unknown;
      };
      if (!parsed || parsed.version !== SAVE_VERSION || !isValidGameState(parsed.state)) {
        slots.push({ slot, empty: true });
        continue;
      }
      const st = parsed.state;
      const player = st.companies.player;
      slots.push({
        slot,
        empty: false,
        savedAtIso: parsed.savedAtIso ?? st.savedAtIso,
        companyName: player?.name ?? 'Hexagone Rail',
        mode: st.mode,
        difficulty: st.difficulty,
        region: st.startingRegion,
        year: st.year,
        month: st.month,
        dayNumber: st.dayNumber,
        cash: Math.round(player?.cash ?? 0),
        netWorth: Math.round(parsed.netWorth ?? player?.cash ?? 0),
        chapter: (st.currentChapterIndex ?? 0) + 1,
        citiesConnected: getCompanyConnectedCities(st, 'player').length,
      });
    } catch {
      slots.push({ slot, empty: true });
    }
  }
  return slots;
}

export function loadSettings(): GameSettings {
  if (!hasStorage()) return { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      visibleCompanies: {
        player: true,
        ironclad: true,
        atlas: true,
        emerald: true,
        ...(parsed.visibleCompanies ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}
