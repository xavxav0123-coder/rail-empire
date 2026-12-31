import type {
  CompanyId,
  CompanyState,
  ContinentId,
  DetailedStation,
  DifficultyId,
  EraNumber,
  GameConfigBundle,
  GameMode,
  GameSettings,
  GameState,
  LineClass,
  MaterialId,
  ResearchBranch,
  SaveSlotMeta,
  SpeedMultiplier,
  StaffRole,
  StationType,
  TrainMotionPhase,
} from '../sim/types.ts';
import type { RailEmpireEngine, NewGameOptions } from '../sim/engine.ts';
import {
  MATERIAL_IDS,
  getResearchEffects,
  getStaffBonuses,
  getTotalStoredMaterials,
} from '../sim/economy.ts';
import {
  getCityById,
  getEraConfig,
  getRivalConfig,
  getTrainConfig,
} from '../sim/config.ts';
import { getCompanyConnectedCities, getCompanyConnectedContinents, getTrackBetween } from '../sim/graph.ts';
import { clampStationOffset } from '../sim/stations.ts';
import { listSaveSlots } from '../sim/storage.ts';
import {
  getAchievementIconSvg,
  getCompanyBadgeSvg,
  getCompassRoseSvg,
  getLogoSvg,
  getMaterialIconSvg,
  getStaffIconSvg,
  getTrainConsistSvg,
  getTrainSvg,
  getUiIconSvg,
} from '../assets/svg.ts';

export type DrawerTab =
  | null
  | 'trains'
  | 'market'
  | 'research'
  | 'finance'
  | 'staff'
  | 'world'
  | 'save'
  | 'settings'
  | 'city'
  | 'train_detail';

export interface UiActionCallbacks {
  onStartNewGame: (opts: NewGameOptions) => void;
  onLoadSlot: (slot: number) => void;
  onSaveSlot: (slot: number) => void;
  onDeleteSlot: (slot: number) => void;
  onExportSave: () => void;
  onCopySaveJson: () => void;
  onImportSave: (file: File) => void;
  onImportSaveText: (text: string) => void;
  onFlushAutosave: () => void;
  onSetSpeed: (speed: SpeedMultiplier) => void;
  onToggleBuildMode: (fromCityId?: string | null) => void;
  onCancelBuild: () => void;
  onConfirmBuildTrack: (fromCityId: string, toCityId: string, lineClass: LineClass) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onZoom: (factor: number) => void;
  onFitWorld: () => void;
  onFocusCity: (cityId: string) => void;
  onReplayAudioClick: () => void;
  onShowToast: (msg: string, tone?: 'info' | 'good' | 'warn' | 'bad') => void;
  onTriggerRenderSync: () => void;
  onReturnToTitle: () => void;
}

const TUTORIAL_STEPS = [
  {
    title: 'Step 1/4: Survey Paris Hub',
    text: 'You start at Paris with a free Alstom Coradia Régiolis (160 km/h, 4 cars). Tap Build to lay your first line!',
  },
  {
    title: 'Step 2/4: Connect Paris → Orléans',
    text: 'Tap Orléans (or Reims / Rouen / Chartres) while in Track Builder mode. Later research unlocks 200 km/h and 320 km/h LGV lines!',
  },
  {
    title: 'Step 3/4: Dispatch Your Train',
    text: 'Open Trains → Routes to create a service on your track. Your Régiolis dispatches automatically and accelerates in real time (1 sec = 1 min)!',
  },
  {
    title: 'Step 4/4: Scale to LGV 320',
    text: 'Tap any running train to inspect live speed, passengers & ETA. Reinvest fares into Research to unlock TGV Duplex, Velaro e320 & Corsica!',
  },
];

const PHASE_LABELS: Record<TrainMotionPhase, string> = {
  accelerating: 'Accelerating',
  cruising: 'Cruising',
  braking: 'Braking',
  stopped: 'Station Stop',
  broken: 'Fault / Repair',
  depot: 'In Depot',
};

function esc(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMoney(n: number): string {
  const abs = Math.abs(Math.round(n));
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  return `${sign}$${abs.toLocaleString()}`;
}

function fmtMoneyShort(n: number): string {
  const abs = Math.abs(Math.round(n));
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  return `${sign}$${abs}`;
}

function fmtClock(state: GameState): string {
  const mins = Math.floor(state.minuteOfDay) % 1440;
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `Day ${state.dayNumber} · ${hh}:${mm}`;
}

function fmtEta(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return 'Arriving';
  const total = Math.ceil(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export class GameUI {
  private root: HTMLElement;
  private engine: RailEmpireEngine;
  private config: GameConfigBundle;
  private cb: UiActionCallbacks;

  private showTitle = true;
  private activeDrawer: DrawerTab = null;
  private trainsSubTab: 'fleet' | 'buy' | 'routes' = 'fleet';
  private worldSubTab: 'events' | 'regions' | 'rivals' | 'campaign' | 'achievements' = 'events';
  private researchBranch: ResearchBranch | 'all' = 'all';
  private selectedCityId: string | null = null;
  private selectedStationId: string | null = null;
  private selectedTrainId: string | null = null;
  private buildMode = false;
  private buildLineClass: LineClass = 'classic_160';
  private filterOpen = false;
  private buildFromCityId: string | null = null;
  private hoveredCityId: string | null = null;
  private hoverPos = { x: 0, y: 0 };
  private showBuildStationForm = false;
  private newStationName = '';
  private newStationType: StationType = 'through';
  private relocatingStationId: string | null = null;
  private relocatePreviewOffset: { x: number; y: number } | null = null;
  private confirmRelocateModal = false;
  private confirmTypeChange: { stationId: string; stationName: string; targetType: StationType; cost: number } | null = null;
  private pendingMgvUpgrade: {
    trackId: string;
    label: string;
    cost: number;
    routes: Array<{ id: string; name: string; trainCount: number }>;
    trains: Array<{ id: string; name: string; modelName: string; routeId: string; routeName: string }>;
  } | null = null;

  // Title setup selections (France single starting region: Île-de-France / Paris)
  private newMode: GameMode = 'campaign';
  private newDifficulty: DifficultyId = 'standard';
  private newRivals = true;
  private newStartEra: EraNumber = 1;
  private newCompanyName = 'Hexagone Rail';

  // Route builder selection
  private routeStops: string[] = [];
  private routeName = '';
  private routeFare = 1.0;

  private toasts: Array<{ id: number; text: string; tone: 'info' | 'good' | 'warn' | 'bad'; expires: number }> = [];
  private toastCounter = 1;

  // Persistent DOM anchors so drawers keep scroll position and don't thrash
  private hudContainer!: HTMLElement;
  private titleContainer!: HTMLElement;
  private tooltipEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private drawerBodyEl: HTMLElement | null = null;
  private lastDrawerKey = '';
  private lastHudTick = 0;

  constructor(
    container: HTMLElement,
    engine: RailEmpireEngine,
    callbacks: UiActionCallbacks
  ) {
    this.root = container;
    this.engine = engine;
    this.config = engine.config;
    this.cb = callbacks;

    this.root.innerHTML = '';
    this.hudContainer = document.createElement('div');
    this.titleContainer = document.createElement('div');
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'map-tooltip';
    this.tooltipEl.style.display = 'none';
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'toast-stack';

    this.root.append(this.hudContainer, this.titleContainer, this.tooltipEl, this.toastEl);
    this.renderTitleScreen();
  }

  public getViewFlags() {
    return {
      buildMode: this.buildMode,
      buildLineClass: this.buildLineClass,
      selectedCityId: this.selectedCityId,
      selectedStationId: this.selectedStationId,
      relocatingStationId: this.relocatingStationId,
      relocatePreviewOffset: this.relocatePreviewOffset,
      buildFromCityId: this.buildFromCityId,
      hoveredCityId: this.hoveredCityId,
      selectedTrainId: this.selectedTrainId,
    };
  }

  public isTitleVisible(): boolean {
    return this.showTitle;
  }

  public openTitle(): void {
    this.showTitle = true;
    this.activeDrawer = null;
    this.buildMode = false;
    this.buildFromCityId = null;
    this.hoveredCityId = null;
    this.relocatingStationId = null;
    this.relocatePreviewOffset = null;
    this.confirmRelocateModal = false;
    this.confirmTypeChange = null;
    this.showBuildStationForm = false;
    this.renderTitleScreen();
  }

  public closeTitle(): void {
    this.showTitle = false;
    this.titleContainer.innerHTML = '';
  }

  public setBuildState(active: boolean, fromCityId: string | null): void {
    this.buildMode = active;
    this.buildFromCityId = fromCityId;
    if (active) {
      this.activeDrawer = null;
      this.relocatingStationId = null;
      this.relocatePreviewOffset = null;
      this.confirmRelocateModal = false;
    }
    this.lastDrawerKey = '';
  }

  public openCity(cityId: string): void {
    if (this.selectedCityId !== cityId) {
      this.selectedStationId = null;
      this.showBuildStationForm = false;
      this.newStationName = '';
      this.relocatingStationId = null;
      this.relocatePreviewOffset = null;
      this.confirmRelocateModal = false;
      this.confirmTypeChange = null;
    }
    this.selectedCityId = cityId;
    this.activeDrawer = 'city';
    this.hoveredCityId = null;
    this.lastDrawerKey = '';
  }

  public openStation(stationId: string, cityId: string): void {
    if (this.selectedCityId !== cityId) {
      this.showBuildStationForm = false;
      this.newStationName = '';
      this.relocatingStationId = null;
      this.relocatePreviewOffset = null;
      this.confirmRelocateModal = false;
      this.confirmTypeChange = null;
    }
    this.selectedCityId = cityId;
    this.selectedStationId = stationId;
    this.activeDrawer = 'city';
    this.hoveredCityId = null;
    this.lastDrawerKey = '';
  }

  public setRelocatePreviewOffset(stationId: string, offsetX: number, offsetY: number): void {
    const clamped = clampStationOffset(offsetX, offsetY, this.config.balance.stationOps.maxOffsetRadius);
    this.relocatingStationId = stationId;
    this.relocatePreviewOffset = clamped;
    this.lastDrawerKey = '';
  }

  public openTrain(trainId: string): void {
    this.selectedTrainId = trainId;
    this.activeDrawer = 'train_detail';
    this.hoveredCityId = null;
    this.relocatingStationId = null;
    this.relocatePreviewOffset = null;
    this.lastDrawerKey = '';
  }

  public openDrawer(tab: DrawerTab): void {
    const wasTrains = this.activeDrawer === 'trains';
    this.activeDrawer = this.activeDrawer === tab ? null : tab;
    if (this.activeDrawer) {
      if (this.activeDrawer === 'trains' && !wasTrains) {
        this.trainsSubTab = 'fleet';
      }
      this.buildMode = false;
      this.buildFromCityId = null;
      this.hoveredCityId = null;
    }
    if (this.activeDrawer !== 'city') {
      this.relocatingStationId = null;
      this.relocatePreviewOffset = null;
      this.confirmRelocateModal = false;
      this.confirmTypeChange = null;
    }
    this.lastDrawerKey = '';
  }

  private formatSourceNoteHtml(note: string): string {
    const match = note.match(/(https?:\/\/\S+)/);
    if (!match) return esc(note);
    const url = match[1];
    const cleanText = note.replace(url, '').trim();
    return `${esc(cleanText)} <a href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="color:#0055a4;font-weight:700;text-decoration:underline;">Source ↗</a>`;
  }

  /**
   * Computes remaining prerequisite chain, RP, and cash progress needed to unlock a research node.
   */
  private getTechRequirementProgress(company: CompanyState, techId: string): {
    techName: string;
    rpHave: number;
    rpTotal: number;
    cashHave: number;
    cashTotal: number;
    missingPrereqs: string[];
    totalPrereqs: number;
    donePrereqs: number;
    pct: number;
  } {
    const byId = new Map(this.config.research.map((r) => [r.id, r]));
    const target = byId.get(techId);
    if (!target) {
      return {
        techName: techId,
        rpHave: Math.floor(company.rp),
        rpTotal: 1,
        cashHave: Math.max(0, Math.round(company.cash)),
        cashTotal: 1,
        missingPrereqs: [],
        totalPrereqs: 0,
        donePrereqs: 0,
        pct: 0,
      };
    }

    // Collect full prerequisite chain (excluding target itself for prereq counts)
    const visited = new Set<string>();
    const chainIds: string[] = [];
    const visit = (id: string) => {
      if (visited.has(id)) return;
      visited.add(id);
      const node = byId.get(id);
      if (!node) return;
      for (const req of node.requires) visit(req);
      chainIds.push(id);
    };
    visit(techId);

    const remainingIds = chainIds.filter((id) => !company.unlockedTechs.includes(id));
    const prereqIds = chainIds.filter((id) => id !== techId);
    const donePrereqs = prereqIds.filter((id) => company.unlockedTechs.includes(id)).length;
    const missingPrereqs = target.requires
      .filter((r) => !company.unlockedTechs.includes(r))
      .map((r) => byId.get(r)?.name ?? r);

    const rpTotal = Math.max(
      1,
      remainingIds.reduce((s, id) => s + (byId.get(id)?.costRp ?? 0), 0)
    );
    const cashTotal = Math.max(
      1,
      remainingIds.reduce((s, id) => s + (byId.get(id)?.costCash ?? 0), 0)
    );
    const rpHave = Math.max(0, Math.floor(company.rp));
    const cashHave = Math.max(0, Math.round(company.cash));

    const rpRatio = Math.min(1, rpHave / rpTotal);
    const cashRatio = Math.min(1, cashHave / cashTotal);
    const prereqRatio = prereqIds.length > 0 ? donePrereqs / prereqIds.length : 1;
    // Blend RP, cash, and prerequisite completion for an honest progress indicator
    const pct = company.unlockedTechs.includes(techId)
      ? 100
      : Math.round(Math.min(99, (prereqRatio * 0.35 + rpRatio * 0.45 + cashRatio * 0.2) * 100));

    return {
      techName: target.name,
      rpHave,
      rpTotal,
      cashHave,
      cashTotal,
      missingPrereqs,
      totalPrereqs: prereqIds.length,
      donePrereqs,
      pct,
    };
  }

  private renderLockProgressHtml(
    label: string,
    detail: string,
    pct: number,
    showGoTechBtn = false,
    techId = ''
  ): string {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    return `
      <div class="lock-req-box">
        <div class="lock-req-head">
          <span>${getUiIconSvg('lock')} <strong>${esc(label)}</strong></span>
          <span>${clamped}%</span>
        </div>
        <div class="lock-req-detail">${esc(detail)}</div>
        <div class="progress-bar" style="height:6px;margin-top:4px;">
          <div class="progress-fill ${clamped >= 100 ? 'good' : ''}" style="width:${clamped}%"></div>
        </div>
        ${
          showGoTechBtn && techId
            ? `<button class="btn btn-sm" style="margin-top:5px;padding:3px 8px;font-size:10.5px;" data-goto-tech="${esc(techId)}">View in Tech →</button>`
            : ''
        }
      </div>
    `;
  }

  public setHover(cityId: string | null, x: number, y: number): void {
    this.hoveredCityId = cityId;
    this.hoverPos = { x, y };
  }

  public pushToast(text: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info'): void {
    const id = this.toastCounter++;
    this.toasts.push({ id, text, tone, expires: performance.now() + 4200 });
    if (this.toasts.length > 4) this.toasts.shift();
    this.renderToasts();
  }

  public forceRefresh(state: GameState | null, settings: GameSettings): void {
    this.lastDrawerKey = '';
    this.lastHudTick = 0;
    this.update(state, settings);
  }

  public update(state: GameState | null, settings: GameSettings): void {
    const now = performance.now();
    if (this.toasts.length > 0 && this.toasts.some((t) => now >= t.expires)) {
      this.toasts = this.toasts.filter((t) => now < t.expires);
      this.renderToasts();
    }

    if (this.showTitle || !state) {
      this.hudContainer.innerHTML = '';
      this.tooltipEl.style.display = 'none';
      this.lastDrawerKey = '';
      return;
    }

    this.renderTooltip(state);

    // CRITICAL: Only replace innerHTML when structural key changes so controls never detach mid-click!
    const nextKey = this.computeDrawerKey(state, settings);
    if (nextKey === this.lastDrawerKey) {
      if (now - this.lastHudTick >= 150) {
        this.lastHudTick = now;
        this.updateLiveHudStats(state);
      }
      return;
    }
    this.lastHudTick = now;
    this.renderHud(state, settings);
  }

  private updateLiveHudStats(state: GameState): void {
    const p = state.companies.player;
    const cashEl = this.hudContainer.querySelector('#re-stat-cash');
    if (cashEl) {
      cashEl.textContent = fmtMoneyShort(p.cash);
      cashEl.className = `stat-val ${p.cash < 0 ? 'neg' : ''}`;
    }
    const profitEl = this.hudContainer.querySelector('#re-stat-profit');
    if (profitEl) {
      profitEl.textContent = `${p.lastMonthProfit >= 0 ? '+' : ''}${fmtMoneyShort(p.lastMonthProfit)}`;
      profitEl.className = `stat-val ${p.lastMonthProfit >= 0 ? 'pos' : 'neg'}`;
    }
    const nwEl = this.hudContainer.querySelector('#re-stat-networth');
    if (nwEl) {
      nwEl.textContent = fmtMoneyShort(this.engine.getNetWorth(state, 'player'));
    }
    const rpEl = this.hudContainer.querySelector('#re-stat-rp');
    if (rpEl) {
      rpEl.textContent = `${Math.floor(p.rp)} RP`;
    }
    const dateEl = this.hudContainer.querySelector('#re-stat-date');
    if (dateEl) {
      dateEl.textContent = fmtClock(state);
    }

    // Also keep live Train Detail Inspector telemetry fresh in real time without innerHTML thrashing!
    if (this.activeDrawer === 'train_detail' && this.selectedTrainId) {
      const tr = state.trains.find((t) => t.id === this.selectedTrainId);
      if (tr) {
        const model = getTrainConfig(this.config, tr.modelId);
        const speedEl = this.hudContainer.querySelector('#re-tr-speed');
        if (speedEl) speedEl.textContent = `${Math.round(tr.speedKmh)} km/h`;
        const limitEl = this.hudContainer.querySelector('#re-tr-limit');
        if (limitEl) limitEl.textContent = `Line limit: ${Math.round(tr.lineSpeedLimitKmh)} km/h · Cap: ${Math.round(tr.targetSpeedKmh)} km/h`;
        const phaseEl = this.hudContainer.querySelector('#re-tr-phase');
        if (phaseEl) phaseEl.textContent = tr.reversingAtStationId ? 'Reversing (Terminus)' : (PHASE_LABELS[tr.motionPhase] ?? tr.motionPhase);
        const paxEl = this.hudContainer.querySelector('#re-tr-pax');
        if (paxEl) paxEl.textContent = `${tr.passengerCount} / ${model?.capacity ?? 0}`;
        const nextEl = this.hudContainer.querySelector('#re-tr-next');
        if (nextEl) {
          const tgtName = getCityById(this.config, tr.targetCityId)?.name ?? tr.targetCityId;
          nextEl.textContent = tr.routeId ? tgtName : 'Depot';
        }
        const etaEl = this.hudContainer.querySelector('#re-tr-eta');
        if (etaEl) {
          etaEl.textContent = tr.routeId
            ? `${tr.distanceRemainingKm.toFixed(1)} km · ETA ${fmtEta(tr.etaGameMinutes)}`
            : 'Assign a route to dispatch';
        }
        const condEl = this.hudContainer.querySelector('#re-tr-cond');
        if (condEl) condEl.textContent = `Condition: ${Math.round(tr.condition)}%`;
      }
    }
  }

  private renderToasts(): void {
    this.toastEl.innerHTML = this.toasts
      .map((t) => `<div class="toast ${t.tone}">${esc(t.text)}</div>`)
      .join('');
  }

  private computeDrawerKey(state: GameState, settings?: GameSettings): string {
    return [
      this.activeDrawer,
      this.trainsSubTab,
      this.worldSubTab,
      this.researchBranch,
      this.selectedCityId,
      this.selectedStationId,
      this.showBuildStationForm ? 'BS1' : 'BS0',
      this.newStationType,
      this.relocatingStationId ?? '',
      this.relocatePreviewOffset ? `${this.relocatePreviewOffset.x},${this.relocatePreviewOffset.y}` : '',
      this.confirmRelocateModal ? 'CR1' : 'CR0',
      this.confirmTypeChange ? `${this.confirmTypeChange.stationId}:${this.confirmTypeChange.targetType}` : '',
      this.selectedTrainId,
      this.buildMode ? 'B1' : 'B0',
      this.buildLineClass,
      this.buildFromCityId,
      state.speed,
      settings?.muted ? 'M1' : 'M0',
      state.monthIndex,
      state.companies.player.eraReached,
      state.companies.player.unlockedTechs.length,
      (state.companies.player.unlockedRegions ?? []).join(','),
      state.unlockedAchievements.length,
      state.currentChapterIndex,
      state.trains.length,
      state.tracks.length,
      state.tracks.map((t) => t.lineClass[0]).join(''),
      state.routes.length,
      (state.stationNodes ?? []).length,
      state.activeEvents.filter((e) => !e.completed && !e.failed).length,
      state.tutorialStep,
      this.routeStops.join(','),
      this.pendingMgvUpgrade?.trackId ?? '',
    ].join('|');
  }

  private renderTooltip(state: GameState): void {
    if (this.activeDrawer || !this.hoveredCityId) {
      this.tooltipEl.style.display = 'none';
      return;
    }
    const city = getCityById(this.config, this.hoveredCityId);
    if (!city) {
      this.tooltipEl.style.display = 'none';
      return;
    }

    let extra = '';
    if (this.buildMode && this.buildFromCityId && this.buildFromCityId !== city.id) {
      const fromCity = getCityById(this.config, this.buildFromCityId);
      const preview = this.engine.getTrackPreview(
        state,
        'player',
        this.buildFromCityId,
        city.id,
        this.buildLineClass
      );
      if (preview) {
        const lineSpec = this.config.balance.lineClasses[this.buildLineClass];
        const struct =
          preview.structureType === 'surface'
            ? lineSpec.shortName
            : `${lineSpec.shortName} · ${preview.structureType.replace('_', ' ').toUpperCase()}`;
        const mats = MATERIAL_IDS.filter((m) => preview.materials[m] > 0)
          .map((m) => `${preview.materials[m]} ${m}`)
          .join(', ');
        extra = preview.allowed
          ? `<div style="margin-top:4px;color:#79e6a8;font-weight:700;">Tap to build from ${esc(fromCity?.name ?? '')}: ${Math.round(preview.distanceKm)} km</div>
             <div>${esc(struct)} (${preview.speedLimitKmh} km/h) · ${fmtMoney(preview.cashCost)}</div>
             ${this.buildLineClass === 'nonelec_120' ? `<div style="color:#f6d57a;font-weight:700;">Non-electrified · Steam, diesel, bi-mode &amp; TGV 001</div>` : ''}
             ${this.buildLineClass === 'lgv_580' ? `<div style="color:#ffd166;font-weight:700;">580 LGV · Full speed for any normal train &gt;320 km/h</div>` : ''}
             ${this.buildLineClass === 'mgv_620' ? `<div style="color:#d8b4fe;font-weight:700;">620 MGV · Maglev only (Transrapid &amp; L0 Series)</div>` : ''}
             <div style="color:#ead8b8;">Materials: ${esc(mats)}</div>`
          : `<div style="margin-top:4px;color:#ff9180;font-weight:700;">Blocked: ${esc(preview.blockReason ?? 'Invalid')}</div>`;
      } else {
        extra = `<div style="margin-top:4px;color:#f6b93b;">Already connected!</div>`;
      }
    }

    const st = state.companies.player.stations[city.id];
    const wait = (state.cities[city.id]?.waiting ?? []).reduce((s, w) => s + w.count, 0);
    const fest = (state.cities[city.id]?.festivalBoost ?? 1) > 1.2;

    this.tooltipEl.innerHTML = `
      <div style="font-weight:800;font-size:12.5px;">${esc(city.name)} ${st ? `<span style="color:#f6d57a;">★ Lv.${st.level}</span>` : ''}</div>
      <div style="color:#d6c3a1;">${esc(city.country)} · Pop ${city.population.toFixed(2)}M${fest ? ' · Festival!' : ''}</div>
      ${wait > 0 ? `<div>Waiting: ${Math.round(wait)} pax</div>` : ''}
      ${extra}
    `;
    const left = Math.min(window.innerWidth - 255, Math.max(8, this.hoverPos.x + 14));
    const top = Math.min(window.innerHeight - 185, Math.max(60, this.hoverPos.y + 12));
    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
    this.tooltipEl.style.display = 'block';
  }

  // -------------------------------------------------------------------------
  // Title / New Game Screen
  // -------------------------------------------------------------------------

  private renderTitleScreen(): void {
    const slots = listSaveSlots();
    const hasAnySave = slots.some((s) => !s.empty);
    const region = this.config.world.startingRegions[0];

    this.titleContainer.innerHTML = `
      <div class="title-screen" role="dialog" aria-label="Rail Empire France Start Menu">
        <div class="title-card">
          <div class="title-header">
            <div class="title-logo">${getLogoSvg()}</div>
            <div class="title-heading">
              <h1>RAIL EMPIRE</h1>
              <p>France Edition · Real Regional TER to 320 km/h High-Speed LGV</p>
            </div>
          </div>

          <div class="setup-row">
            <input
              id="re-company-name"
              class="text-input"
              maxlength="28"
              value="${esc(this.newCompanyName)}"
              placeholder="Your Railway Company Name"
              aria-label="Company Name"
            />
            <div class="pill-group" role="group" aria-label="Game Mode">
              <button class="pill-btn ${this.newMode === 'campaign' ? 'active' : ''}" data-mode="campaign">Campaign (6 Ch.)</button>
              <button class="pill-btn ${this.newMode === 'sandbox' ? 'active' : ''}" data-mode="sandbox">Sandbox</button>
            </div>
          </div>

          <div style="font-size:12px;font-weight:800;margin:10px 0 4px;color:var(--ink-muted);text-transform:uppercase;letter-spacing:0.05em;">
            Starting Hub · ${this.config.world.cities.length} Real Cities across ${this.config.world.continents.length} Regions incl. Corsica &amp; Neighbors
          </div>
          <div class="region-grid single-hub">
            <div class="region-card active" style="cursor:default;">
              <span class="tag">${esc(region.difficultyTag)} · 1 real sec = 1 game min</span>
              <h4>${esc(region.name)}</h4>
              <p>${esc(region.description)} Start with Paris Lv.2 station and a 4-car <strong>Alstom Coradia Régiolis</strong> (160 km/h), including Corsica and all ${this.config.world.continents.length} regions!</p>
            </div>
          </div>

          <div class="setup-row">
            <div class="pill-group" role="group" aria-label="Difficulty">
              ${this.config.difficulties
                .map(
                  (d) =>
                    `<button class="pill-btn ${this.newDifficulty === d.id ? 'active' : ''}" data-diff="${d.id}" title="${esc(d.description)}">${esc(d.name)}</button>`
                )
                .join('')}
            </div>

            <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;">
              <input type="checkbox" id="re-rivals" ${this.newRivals ? 'checked' : ''} />
              3 AI Rival Operators
            </label>

            ${
              this.newMode === 'sandbox'
                ? `<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;">
                     Start Tier:
                     <select id="re-start-era" class="text-input" style="min-width:130px;padding:5px 8px;">
                       ${this.config.balance.eras
                         .map(
                           (e) =>
                             `<option value="${e.era}" ${this.newStartEra === e.era ? 'selected' : ''}>Tier ${e.era}: ${esc(e.name)}</option>`
                         )
                         .join('')}
                     </select>
                   </label>`
                : ''
            }
          </div>

          <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap;justify-content:center;">
            <button id="re-start-btn" class="btn btn-primary" style="padding:12px 26px;font-size:15px;">
              ${getUiIconSvg('play')} Launch ${this.newMode === 'campaign' ? 'Campaign' : 'Sandbox'}
            </button>
          </div>

          <div style="margin-top:16px;border-top:1px solid var(--border);padding-top:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
              <span style="font-size:11.5px;font-weight:800;color:var(--ink-muted);text-transform:uppercase;">
                ${hasAnySave ? 'Continue Saved Network' : 'Saved Networks'}
              </span>
              <label class="btn btn-sm" style="cursor:pointer;">
                Import Backup (.json)
                <input type="file" id="re-title-import" accept=".json,application/json" style="display:none;" />
              </label>
            </div>
            ${
              hasAnySave
                ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;">
                     ${slots
                       .filter((s) => !s.empty)
                       .map((s) => this.renderMiniSaveButton(s))
                       .join('')}
                   </div>`
                : `<div style="font-size:11.5px;color:var(--ink-muted);">No local saves found in this browser. Launch a game or import a <code>.json</code> backup file.</div>`
            }
          </div>
        </div>
      </div>
    `;

    const nameInput = this.titleContainer.querySelector('#re-company-name') as HTMLInputElement | null;
    nameInput?.addEventListener('input', () => {
      this.newCompanyName = nameInput.value;
    });

    this.titleContainer.querySelectorAll('[data-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        this.newMode = el.getAttribute('data-mode') as GameMode;
        this.cb.onReplayAudioClick();
        this.renderTitleScreen();
      });
    });

    this.titleContainer.querySelectorAll('[data-diff]').forEach((el) => {
      el.addEventListener('click', () => {
        this.newDifficulty = el.getAttribute('data-diff') as DifficultyId;
        this.cb.onReplayAudioClick();
        this.renderTitleScreen();
      });
    });

    const rivalCb = this.titleContainer.querySelector('#re-rivals') as HTMLInputElement | null;
    rivalCb?.addEventListener('change', () => {
      this.newRivals = rivalCb.checked;
    });

    const eraSel = this.titleContainer.querySelector('#re-start-era') as HTMLSelectElement | null;
    eraSel?.addEventListener('change', () => {
      this.newStartEra = Number(eraSel.value) as EraNumber;
    });

    this.titleContainer.querySelector('#re-start-btn')?.addEventListener('click', () => {
      this.cb.onReplayAudioClick();
      this.cb.onStartNewGame({
        companyName: this.newCompanyName.trim() || 'Hexagone Rail',
        mode: this.newMode,
        difficulty: this.newDifficulty,
        startingRegion: 'ile_de_france',
        includeRivals: this.newRivals,
        startingEra: this.newStartEra,
      });
    });

    this.titleContainer.querySelectorAll('[data-load-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        const slot = Number(el.getAttribute('data-load-slot'));
        this.cb.onReplayAudioClick();
        this.cb.onLoadSlot(slot);
      });
    });

    const titleImport = this.titleContainer.querySelector('#re-title-import') as HTMLInputElement | null;
    titleImport?.addEventListener('change', () => {
      const file = titleImport.files?.[0];
      if (file) {
        this.cb.onImportSave(file);
        titleImport.value = '';
      }
    });
  }

  private renderMiniSaveButton(s: SaveSlotMeta): string {
    const label = s.slot === 0 ? 'Autosave' : `Slot ${s.slot}`;
    const cCount = s.citiesConnected ?? 0;
    const day = s.dayNumber ?? 1;
    return `
      <button class="btn" style="justify-content:flex-start;text-align:left;padding:8px 10px;" data-load-slot="${s.slot}">
        <div style="display:flex;flex-direction:column;line-height:1.25;">
          <span style="font-size:12px;"><strong>${label}:</strong> ${esc(s.companyName ?? '')}</span>
          <span style="font-size:10.5px;color:var(--ink-muted);font-weight:600;">
            Day ${day} · ${fmtMoneyShort(s.netWorth ?? 0)} · ${cCount} ${cCount === 1 ? 'city' : 'cities'}
          </span>
        </div>
      </button>
    `;
  }

  // -------------------------------------------------------------------------
  // Main Live HUD + Panels
  // -------------------------------------------------------------------------

  private renderHud(state: GameState, settings: GameSettings): void {
    const p = state.companies.player;
    const netWorth = this.engine.getNetWorth(state, 'player');
    const clockStr = fmtClock(state);
    const eraCfg = getEraConfig(this.config, p.eraReached);
    const techFx = getResearchEffects(p, this.config);
    const icUnlocked = techFx.intercity200Unlock || p.eraReached >= 2;
    const lgvUnlocked = techFx.lgv320Unlock || p.eraReached >= 3;
    const lgv580Unlocked = techFx.lgv580Unlock;
    const mgv620Unlocked = techFx.mgv620Unlock;
    if (this.buildLineClass === 'intercity_200' && !icUnlocked) this.buildLineClass = 'classic_160';
    if (this.buildLineClass === 'lgv_320' && !lgvUnlocked) this.buildLineClass = 'classic_160';
    if (this.buildLineClass === 'lgv_580' && !lgv580Unlocked) this.buildLineClass = 'classic_160';
    if (this.buildLineClass === 'mgv_620' && !mgv620Unlocked) this.buildLineClass = 'classic_160';

    const liveEvents = state.activeEvents.filter((e) => !e.completed && !e.failed);
    const chapter = this.config.campaign[state.currentChapterIndex];
    const tut =
      state.tutorialStep >= 0 && state.tutorialStep < TUTORIAL_STEPS.length
        ? TUTORIAL_STEPS[state.tutorialStep]
        : null;

    const prevScroll = this.drawerBodyEl?.scrollTop ?? 0;
    const prevDrawer = this.lastDrawerKey.split('|')[0];

    const topHtml = `
      <div class="hud-top">
        <div class="hud-stats">
          <div class="stat-chip" title="Available treasury cash">
            <span class="stat-label">Cash</span>
            <span id="re-stat-cash" class="stat-val ${p.cash < 0 ? 'neg' : ''}">${fmtMoneyShort(p.cash)}</span>
          </div>
          <div class="stat-chip" title="Last 3-hour accounting period net profit">
            <span class="stat-label">Profit/3h</span>
            <span id="re-stat-profit" class="stat-val ${p.lastMonthProfit >= 0 ? 'pos' : 'neg'}">${p.lastMonthProfit >= 0 ? '+' : ''}${fmtMoneyShort(p.lastMonthProfit)}</span>
          </div>
          <div class="stat-chip" title="Total equity minus loans">
            <span class="stat-label">Net Worth</span>
            <span id="re-stat-networth" class="stat-val">${fmtMoneyShort(netWorth)}</span>
          </div>
          <div class="stat-chip" title="Research points available for technologies">
            <span class="stat-label">Research</span>
            <span id="re-stat-rp" class="stat-val" style="color:#ffd983;">${Math.floor(p.rp)} RP</span>
          </div>
          <div class="stat-chip" title="Live clock (1 real second = 1 game minute at 1×)">
            <span class="stat-label">T${p.eraReached} · ${esc(eraCfg.name.split(' ')[0])}</span>
            <span id="re-stat-date" class="stat-val">${clockStr}</span>
          </div>
        </div>
        <div class="hud-controls">
          <div class="speed-bar" role="group" aria-label="Simulation Speed">
            <button class="speed-btn ${state.speed === 0 ? 'active' : ''}" data-speed="0" title="Pause (Space / 0)">${getUiIconSvg('pause')}</button>
            <button class="speed-btn ${state.speed === 1 ? 'active' : ''}" data-speed="1" title="1x: 1 sec = 1 min (1)">1×</button>
            <button class="speed-btn ${state.speed === 2 ? 'active' : ''}" data-speed="2" title="2x Speed (2)">2×</button>
            <button class="speed-btn ${state.speed === 4 ? 'active' : ''}" data-speed="4" title="4x Speed (3/4)">4×</button>
          </div>
          <button class="btn btn-sm btn-icon" id="hud-mute-btn" title="Toggle Audio Mute">
            ${getUiIconSvg(settings.muted ? 'mute' : 'volume')}
          </button>
          <button class="btn btn-sm btn-icon" id="hud-menu-btn" title="Settings & Help">
            ${getUiIconSvg('settings')}
          </button>
        </div>
      </div>
    `;

    const buildBannerHtml = this.buildMode
      ? `<div class="build-banner">
           <span>${
             this.buildFromCityId
               ? `From <strong>${esc(getCityById(this.config, this.buildFromCityId)?.name ?? '')}</strong> → Tap city`
               : 'Tap starting city'
           }</span>
           <div class="lineclass-group" role="group" aria-label="Track Line Class">
             <button class="lineclass-btn nonelec ${this.buildLineClass === 'nonelec_120' ? 'active' : ''}" data-lclass="nonelec_120" title="Non-electrified track (max 120 km/h, cheapest). Steam, diesel, bi-mode & TGV 001 (220 km/h).">120</button>
             <button class="lineclass-btn ${this.buildLineClass === 'classic_160' ? 'active' : ''}" data-lclass="classic_160" title="Conventional electrified track up to 160 km/h (all train types)">160</button>
             <button class="lineclass-btn ic ${this.buildLineClass === 'intercity_200' ? 'active' : ''}" data-lclass="intercity_200" ${icUnlocked ? '' : 'disabled'} title="${icUnlocked ? 'Electrified InterCity corridor up to 200 km/h' : 'Research 200 km/h Corridor Upgrade first'}">200 IC</button>
             <button class="lineclass-btn lgv ${this.buildLineClass === 'lgv_320' ? 'active' : ''}" data-lclass="lgv_320" ${lgvUnlocked ? '' : 'disabled'} title="${lgvUnlocked ? 'Electrified High-Speed LGV up to 320 km/h (required for TGV top speed!)' : 'Research LGV 320 High-Speed first'}">320 LGV</button>
             <button class="lineclass-btn lgv580 ${this.buildLineClass === 'lgv_580' ? 'active' : ''}" data-lclass="lgv_580" ${lgv580Unlocked ? '' : 'disabled'} title="${lgv580Unlocked ? '580 LGV Record Track (double red + gold center line). Any normal train >320 km/h hits full speed!' : 'Research 31 kV High-Tension Catenary (580 LGV) first'}">580 LGV</button>
             <button class="lineclass-btn mgv620 ${this.buildLineClass === 'mgv_620' ? 'active' : ''}" data-lclass="mgv_620" ${mgv620Unlocked ? '' : 'disabled'} title="${mgv620Unlocked ? '620 MGV Maglev Guideway (thick purple + white center). Maglev trains only!' : 'Research Superconducting Maglev Guideway (620 MGV) first'}">620 MGV</button>
           </div>
           <button class="btn btn-sm btn-danger" id="build-cancel-btn">Cancel</button>
         </div>`
      : '';

    const leftCornerHtml = !this.activeDrawer
      ? `<div class="map-hud-left">
           ${
             tut
               ? `<div class="tutorial-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <strong>${esc(tut.title)}</strong>
                      <button class="btn btn-sm" id="tut-skip-btn" style="padding:2px 6px;font-size:10px;">Skip</button>
                    </div>
                    <div>${esc(tut.text)}</div>
                  </div>`
               : ''
           }
           ${
             state.mode === 'campaign' && chapter && !state.campaignComplete
               ? `<div class="chapter-pill">
                    <div class="ch-head">
                      <span>Ch.${chapter.number}: ${esc(chapter.title)}</span>
                      <span class="badge era">${esc(fmtMoneyShort(chapter.rewardCash))}</span>
                    </div>
                    ${chapter.objectives
                      .map((obj) => {
                        const pr = this.engine.getObjectiveProgress(state, obj);
                        return `<div class="ch-obj ${pr.done ? 'done' : ''}">
                                  <span>${esc(obj.label)}</span>
                                  <strong>${obj.type === 'cumulative_profit' || obj.type === 'net_worth' ? fmtMoneyShort(pr.current) : pr.current}/${obj.type === 'cumulative_profit' || obj.type === 'net_worth' ? fmtMoneyShort(pr.target) : pr.target}</strong>
                                </div>`;
                      })
                      .join('')}
                  </div>`
               : state.campaignComplete
               ? `<div class="chapter-pill"><strong>🏆 Campaign Complete!</strong><div class="ch-obj">All of France united! Keep expanding freely.</div></div>`
               : ''
           }
           ${
             liveEvents.length > 0
               ? `<div class="chapter-pill" style="cursor:pointer;padding:6px 10px;" id="event-pill-btn">
                    <div class="ch-head" style="font-size:11.5px;">
                      <span>${getUiIconSvg('warning')} ${esc(liveEvents[0].title)}</span>
                      <span class="badge warn">${liveEvents.length} active</span>
                    </div>
                  </div>`
               : ''
           }
         </div>`
      : '';

    const vis = settings.visibleCompanies ?? {
      player: true,
      ironclad: true,
      atlas: true,
      emerald: true,
    };
    const filterCompanies: Array<{ id: CompanyId; name: string; color: string; tag: string }> = [
      { id: 'player', name: state.companies.player.name, color: this.config.balance.playerCompany.color, tag: 'You' },
      ...this.config.rivals.map((r) => ({
        id: r.id as CompanyId,
        name: r.shortName,
        color: r.color,
        tag: r.strategy === 'express' ? 'HSR' : r.strategy === 'budget' ? 'Budget' : 'Intl',
      })),
    ];
    const hiddenCount = filterCompanies.filter((c) => vis[c.id] === false).length;
    const filterPopoverHtml = this.filterOpen
      ? `<div class="map-filter-pop" role="dialog" aria-label="Network Map Filter">
           <div class="map-filter-head">
             <span>Networks &amp; Legend</span>
             <button class="btn btn-sm" id="filter-all-btn" style="padding:2px 6px;font-size:10px;">All</button>
           </div>
           ${filterCompanies
             .map(
               (c) => `
                 <label class="filter-row">
                   <input type="checkbox" data-filter-co="${c.id}" ${vis[c.id] !== false ? 'checked' : ''} />
                   <span class="filter-swatch" style="background:${esc(c.color)};"></span>
                   <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(c.name)}</span>
                   <span style="font-size:9.5px;color:var(--ink-muted);">${esc(c.tag)}</span>
                 </label>`
             )
             .join('')}
         </div>`
      : '';

    const hideRightControls = Boolean(this.activeDrawer) && window.innerWidth > 720;
    const rightControlsHtml = hideRightControls
      ? ''
      : `
      <div class="map-hud-right">
        <div style="width:40px;height:40px;opacity:0.9;filter:drop-shadow(0 2px 5px rgba(0,0,0,0.45));">
          ${getCompassRoseSvg(40)}
        </div>
        <button class="btn btn-sm btn-icon" id="zoom-in-btn" title="Zoom In (+)">${getUiIconSvg('plus')}</button>
        <button class="btn btn-sm btn-icon" id="zoom-out-btn" title="Zoom Out (-)">${getUiIconSvg('minus')}</button>
        <button class="btn btn-sm btn-icon" id="zoom-fit-btn" title="Fit Full Map (F)">${getUiIconSvg('globe')}</button>
        <div class="map-filter-wrap">
          <button class="btn btn-sm btn-icon ${hiddenCount > 0 ? 'btn-primary' : ''}" id="map-filter-btn" title="Filter Company Networks &amp; Color Legend" style="width:auto;min-width:34px;padding:0 7px;font-size:10px;font-weight:800;">
            ${hiddenCount > 0 ? `Map (${4 - hiddenCount}/4)` : 'Map'}
          </button>
          ${filterPopoverHtml}
        </div>
      </div>
    `;

    const bottomDockHtml = `
      <nav class="hud-bottom" aria-label="Main Game Actions">
        <button class="dock-btn ${this.buildMode ? 'build-active' : ''}" data-dock="build" title="Build Track (B)">
          ${getUiIconSvg('track')}<span>Build</span>
        </button>
        <button class="dock-btn ${this.activeDrawer === 'trains' ? 'active' : ''}" data-dock="trains" title="Trains & Routes (T)">
          ${getUiIconSvg('train')}<span>Trains</span>
        </button>
        <button class="dock-btn ${this.activeDrawer === 'market' ? 'active' : ''}" data-dock="market" title="Materials Market (M)">
          ${getUiIconSvg('market')}<span>Market</span>
        </button>
        <button class="dock-btn ${this.activeDrawer === 'research' ? 'active' : ''}" data-dock="research" title="Research Tree (R)">
          ${getUiIconSvg('research')}<span>Tech</span>
        </button>
        <button class="dock-btn ${this.activeDrawer === 'finance' ? 'active' : ''}" data-dock="finance" title="Finance, Loans & P&L">
          ${getUiIconSvg('finance')}<span>Finance</span>
        </button>
        <button class="dock-btn ${this.activeDrawer === 'staff' ? 'active' : ''}" data-dock="staff" title="Staff Management">
          ${getUiIconSvg('staff')}<span>Staff</span>
        </button>
        <button class="dock-btn ${this.activeDrawer === 'world' ? 'active' : ''}" data-dock="world" title="Regions, Events, Rivals, Campaign & 30 Achievements">
          ${getUiIconSvg('trophy')}<span>World</span>
        </button>
        <button class="dock-btn ${this.activeDrawer === 'save' ? 'active' : ''}" data-dock="save" title="Save & Load Slots">
          ${getUiIconSvg('save')}<span>Save</span>
        </button>
      </nav>
    `;

    const drawerHtml = this.activeDrawer ? this.renderDrawer(state, settings) : '';
    const mgv = this.pendingMgvUpgrade;
    const confirmModalHtml = mgv
      ? `<div class="confirm-modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm Upgrade to 620 MGV Maglev">
           <div class="confirm-modal">
             <div class="confirm-modal-header">
               <h3>⚠ Upgrade to 620 MGV Maglev</h3>
               <button class="btn btn-sm btn-icon" id="mgv-cancel-x" aria-label="Close warning">${getUiIconSvg('close')}</button>
             </div>
             <div class="confirm-modal-body">
               <div>
                 Upgrading <strong>${esc(mgv.label)}</strong> to a <strong>620 MGV Maglev Guideway</strong> costs <strong>${fmtMoney(mgv.cost)}</strong>.
                 Only the <strong>Transrapid Shanghai</strong> and <strong>L0 Series</strong> maglevs can run on it.
               </div>
               ${
                 mgv.routes.length > 0
                   ? `<div>
                        <strong>Affected Routes (${mgv.routes.length}):</strong>
                        <ul class="confirm-list">
                          ${mgv.routes.map((r) => `<li><strong>${esc(r.name)}</strong>${r.trainCount > 0 ? ` (${r.trainCount} non-maglev ${r.trainCount === 1 ? 'train' : 'trains'} displaced)` : ' (no conventional trains assigned)'}</li>`).join('')}
                        </ul>
                      </div>`
                   : ''
               }
               ${
                 mgv.trains.length > 0
                   ? `<div style="background:#f3e8ff;border:1px solid #a78bfa;border-radius:10px;padding:9px 11px;">
                        <strong>Trains Moved to Storage (${mgv.trains.length}) — NOT deleted:</strong>
                        <ul class="confirm-list">
                          ${mgv.trains.map((t) => `<li><strong>${esc(t.name)}</strong> (${esc(t.modelName)}) — from <em>${esc(t.routeName)}</em></li>`).join('')}
                        </ul>
                        <div style="font-size:11px;color:#4c1d95;margin-top:6px;">These trains will be safely parked in your Fleet depot so you can reassign or sell them anytime.</div>
                      </div>`
                   : `<div>No conventional trains are currently assigned to this line. Affected routes will only accept maglev trains afterward.</div>`
               }
             </div>
             <div class="confirm-modal-actions">
               <button class="btn btn-sm" id="mgv-cancel-btn">Cancel</button>
               <button class="btn btn-sm" id="mgv-confirm-btn" style="background:linear-gradient(135deg,#6d28d9,#9333ea);color:#fff;border-color:#c4b5fd;">
                 ${mgv.trains.length > 0 ? `Upgrade &amp; Move ${mgv.trains.length} Train${mgv.trains.length === 1 ? '' : 's'} to Storage (${fmtMoneyShort(mgv.cost)})` : `Confirm Upgrade (${fmtMoneyShort(mgv.cost)})`}
               </button>
             </div>
           </div>
         </div>`
      : '';

    let stationModalHtml = '';
    if (this.confirmRelocateModal && this.relocatingStationId && this.relocatePreviewOffset) {
      const rSt = this.engine.getStationById(state, this.relocatingStationId);
      const quote = rSt
        ? this.engine.getStationRelocateQuote(
            state,
            'player',
            rSt.id,
            this.relocatePreviewOffset.x,
            this.relocatePreviewOffset.y
          )
        : null;
      if (rSt && quote && quote.ok) {
        const canAfford = state.companies.player.cash >= quote.totalCost;
        stationModalHtml = `
          <div class="confirm-modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm Station Relocation">
            <div class="confirm-modal">
              <div class="confirm-modal-header">
                <h3>Confirm Relocation — ${esc(rSt.name)}</h3>
                <button class="btn btn-sm btn-icon" id="reloc-modal-cancel-x" aria-label="Cancel relocation">${getUiIconSvg('close')}</button>
              </div>
              <div class="confirm-modal-body">
                <div>
                  Moving <strong>${esc(rSt.name)}</strong> (Lv.${rSt.level}, ${rSt.platforms} platforms, ${rSt.stationType === 'terminus' ? 'Terminus' : 'Through'}) preserves its <strong>level, type, routes, and trains</strong>, and automatically reconnects all <strong>${quote.trackCount}</strong> connected track${quote.trackCount === 1 ? '' : 's'}.
                </div>
                <div style="background:#f2e8d4;border:1px solid var(--border);border-radius:10px;padding:9px 11px;font-size:12px;">
                  <div class="card-row"><span>Base relocation fee</span><strong>${fmtMoney(quote.baseCost)}</strong></div>
                  <div class="card-row"><span>Station size (Lv.${rSt.level})</span><strong>${fmtMoney(quote.levelCost)}</strong></div>
                  <div class="card-row"><span>Distance (${quote.distanceUnits.toFixed(1)} units)</span><strong>${fmtMoney(quote.distanceCost)}</strong></div>
                  <div class="card-row"><span>Track reconnection (${quote.trackCount} line${quote.trackCount === 1 ? '' : 's'})</span><strong>${fmtMoney(quote.reconnectCost)}</strong></div>
                  <div class="card-row" style="border-top:1px solid var(--border);margin-top:6px;padding-top:6px;font-size:13.5px;">
                    <strong>Total Price</strong>
                    <strong style="color:${canAfford ? 'var(--good)' : 'var(--bad)'};">${fmtMoney(quote.totalCost)}</strong>
                  </div>
                </div>
                ${!canAfford ? `<div style="color:var(--bad);font-size:11.5px;font-weight:700;">Insufficient cash (${fmtMoney(state.companies.player.cash)} available).</div>` : ''}
              </div>
              <div class="confirm-modal-actions">
                <button class="btn btn-sm" id="reloc-modal-cancel-btn">Cancel</button>
                <button class="btn btn-sm btn-primary" id="reloc-modal-confirm-btn" ${canAfford ? '' : 'disabled'}>
                  Confirm Relocation (${fmtMoneyShort(quote.totalCost)})
                </button>
              </div>
            </div>
          </div>`;
      }
    } else if (this.confirmTypeChange) {
      const tc = this.confirmTypeChange;
      const canAfford = state.companies.player.cash >= tc.cost;
      const extraMin = this.config.balance.stationOps.terminusReverseExtraMinutes;
      stationModalHtml = `
        <div class="confirm-modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm Station Type Change">
          <div class="confirm-modal">
            <div class="confirm-modal-header">
              <h3>Convert ${esc(tc.stationName)}</h3>
              <button class="btn btn-sm btn-icon" id="stype-cancel-x" aria-label="Cancel">${getUiIconSvg('close')}</button>
            </div>
            <div class="confirm-modal-body">
              <div>
                Convert <strong>${esc(tc.stationName)}</strong> to a <strong>${tc.targetType === 'terminus' ? 'Terminus ⇥' : 'Through ⇄'}</strong> station for <strong>${fmtMoney(tc.cost)}</strong>?
              </div>
              <div style="font-size:12px;color:var(--ink-muted);">
                ${tc.targetType === 'terminus'
                  ? `Trains must reverse direction at terminus stations, adding <strong>+${extraMin.toFixed(1)} game min</strong> per stop.`
                  : `Trains continue smoothly straight through without the <strong>+${extraMin.toFixed(1)} game min</strong> reversal delay.`}
                No routes or trains will be deleted or stranded.
              </div>
            </div>
            <div class="confirm-modal-actions">
              <button class="btn btn-sm" id="stype-cancel-btn">Cancel</button>
              <button class="btn btn-sm btn-primary" id="stype-confirm-btn" ${canAfford ? '' : 'disabled'}>
                Convert (${fmtMoneyShort(tc.cost)})
              </button>
            </div>
          </div>
        </div>`;
    }

    this.hudContainer.innerHTML =
      topHtml + buildBannerHtml + leftCornerHtml + rightControlsHtml + drawerHtml + bottomDockHtml + confirmModalHtml + stationModalHtml;

    this.drawerBodyEl = this.hudContainer.querySelector('.drawer-body');
    if (this.drawerBodyEl && prevDrawer === (this.activeDrawer ?? '')) {
      this.drawerBodyEl.scrollTop = prevScroll;
    }
    this.lastDrawerKey = this.computeDrawerKey(state, settings);

    this.bindHudEvents(state, settings);
  }

  private renderDrawer(state: GameState, settings: GameSettings): string {
    let title = '';
    let body = '';
    switch (this.activeDrawer) {
      case 'trains':
        title = `${getUiIconSvg('train')} Rolling Stock & Routes`;
        body = this.renderTrainsPanel(state);
        break;
      case 'market':
        title = `${getUiIconSvg('market')} Materials Market`;
        body = this.renderMarketPanel(state);
        break;
      case 'research':
        title = `${getUiIconSvg('research')} Research Tree`;
        body = this.renderResearchPanel(state);
        break;
      case 'finance':
        title = `${getUiIconSvg('finance')} Finance & Loans`;
        body = this.renderFinancePanel(state);
        break;
      case 'staff':
        title = `${getUiIconSvg('staff')} Company Staff`;
        body = this.renderStaffPanel(state);
        break;
      case 'world':
        title = `${getUiIconSvg('globe')} Regions, Rivals & Awards`;
        body = this.renderWorldPanel(state);
        break;
      case 'save':
        title = `${getUiIconSvg('save')} Save & Load`;
        body = this.renderSavePanel();
        break;
      case 'settings':
        title = `${getUiIconSvg('settings')} Settings & Help`;
        body = this.renderSettingsPanel(settings);
        break;
      case 'city':
        title = `${getUiIconSvg('station')} City Station & Lines`;
        body = this.renderCityPanel(state);
        break;
      case 'train_detail':
        title = `${getUiIconSvg('speed')} Train Telemetry`;
        body = this.renderTrainDetailPanel(state);
        break;
    }
    return `
      <aside class="drawer" role="region" aria-label="Game Panel">
        <div class="drawer-header">
          <h3>${title}</h3>
          <button class="btn btn-sm btn-icon" id="drawer-close-btn" aria-label="Close Panel">
            ${getUiIconSvg('close')}
          </button>
        </div>
        <div class="drawer-body">${body}</div>
      </aside>
    `;
  }

  // -------------------------------------------------------------------------
  // Drawer Panel Renderers
  // -------------------------------------------------------------------------

  private renderTrainsPanel(state: GameState): string {
    const p = state.companies.player;
    const myTrains = state.trains.filter((t) => t.companyId === 'player');
    const myRoutes = state.routes.filter((r) => r.companyId === 'player');
    const connected = getCompanyConnectedCities(state, 'player');

    const tabs = `
      <div class="tab-strip">
        <button class="tab-btn ${this.trainsSubTab === 'fleet' ? 'active' : ''}" data-ttab="fleet">Fleet (${myTrains.length})</button>
        <button class="tab-btn ${this.trainsSubTab === 'buy' ? 'active' : ''}" data-ttab="buy">Buy Trains</button>
        <button class="tab-btn ${this.trainsSubTab === 'routes' ? 'active' : ''}" data-ttab="routes">Routes (${myRoutes.length})</button>
      </div>
    `;

    if (this.trainsSubTab === 'fleet') {
      if (myTrains.length === 0) {
        return `${tabs}<div class="card">No trainsets owned yet. Open <strong>Buy Trains</strong> to acquire modern rolling stock!</div>`;
      }
      const list = myTrains
        .map((tr) => {
          const model = getTrainConfig(this.config, tr.modelId);
          const route = myRoutes.find((r) => r.id === tr.routeId);
          const repairCost = tr.brokenDown ? 3500 : Math.round((100 - tr.condition) * 45);
          return `
            <div class="card">
              <div style="display:flex;gap:10px;align-items:center;">
                <div class="train-art">${model ? getTrainSvg(model.silhouette, model.colorAccent, 84, model.liverySecondary, model.liveryStripe) : ''}</div>
                <div style="flex:1;min-width:0;">
                  <h4>
                    <span>${esc(tr.name)}</span>
                    ${tr.brokenDown ? `<span class="badge bad">Fault</span>` : route ? `<span class="badge good">${PHASE_LABELS[tr.motionPhase]}</span>` : `<span class="badge warn">Depot</span>`}
                  </h4>
                  <div class="meta-line">
                    <span>${Math.round(tr.speedKmh)} / ${model?.speedKmh ?? 0} km/h</span>
                    <span>${tr.passengerCount}/${model?.capacity ?? 0} pax</span>
                    <span>${model?.cars ?? 1} ${model?.cars === 1 ? 'car' : 'cars'}</span>
                    <span>Cond: ${Math.round(tr.condition)}%</span>
                    ${
                      model
                        ? `<span>${
                            model.powerType === 'maglev'
                              ? '620 MGV only'
                              : model.powerType === 'electric'
                              ? 'Elec 160+ rail'
                              : 'Conventional rail'
                          }</span>`
                        : ''
                    }
                  </div>
                </div>
              </div>
              <div class="card-row" style="margin-top:8px;">
                <select class="text-input" style="min-width:130px;padding:5px 8px;font-size:12px;" data-assign-train="${tr.id}">
                  <option value="">-- Parked in Depot --</option>
                  ${myRoutes
                    .map((r) => {
                      const compat = this.engine.checkTrainRouteCompatibility(
                        state,
                        'player',
                        tr.modelId,
                        r.cityIds,
                        r.loop
                      );
                      const suffix = !compat.ok
                        ? model?.powerType === 'maglev'
                          ? ' (Rail — Maglev only)'
                          : compat.reason?.toLowerCase().includes('maglev')
                          ? ' (620 MGV — blocked)'
                          : ' (Non-elec — blocked)'
                        : '';
                      return `<option value="${r.id}" ${tr.routeId === r.id ? 'selected' : ''}>${esc(r.name + suffix)}</option>`;
                    })
                    .join('')}
                </select>
                <div style="display:flex;gap:5px;">
                  <button class="btn btn-sm" data-inspect-train="${tr.id}">Inspect</button>
                  ${
                    repairCost > 0
                      ? `<button class="btn btn-sm ${tr.brokenDown ? 'btn-primary' : ''}" data-repair-train="${tr.id}">Repair (${fmtMoneyShort(repairCost)})</button>`
                      : ''
                  }
                  <button class="btn btn-sm btn-danger" data-sell-train="${tr.id}">Sell</button>
                </div>
              </div>
            </div>
          `;
        })
        .join('');
      return tabs + list;
    }

    if (this.trainsSubTab === 'buy') {
      const powerLabels: Record<string, string> = {
        steam: 'Steam',
        diesel: 'Diesel',
        turbine: 'Gas Turbine',
        bimode: 'Bi-mode',
        electric: 'Electric',
        maglev: 'Maglev',
      };
      const cards = this.config.trains
        .map((m) => {
          const eraOk = m.era <= p.eraReached;
          const techOk = !m.unlockTechId || p.unlockedTechs.includes(m.unlockTechId);
          const unlocked = eraOk && techOk;
          const matStr = Object.entries(m.materials)
            .map(([k, v]) => `${v} ${k}`)
            .join(', ');
          const techName = m.unlockTechId
            ? this.config.research.find((r) => r.id === m.unlockTechId)?.name
            : '';
          const reqTechId =
            m.unlockTechId ??
            (m.requiresMgv620
              ? 'maglev_620_guideway'
              : m.era === 2
              ? 'intercity_200_upgrade'
              : m.era === 3
              ? 'lgv_320_infrastructure'
              : '');
          const reqProg = !unlocked && reqTechId ? this.getTechRequirementProgress(p, reqTechId) : null;
          const reqLabel = !eraOk
            ? `Unlocks Tier ${m.era} via ${reqProg?.techName ?? 'Research'}`
            : `Requires ${reqProg?.techName ?? (techName ?? 'Research')}`;
          const reqDetail = reqProg
            ? `${reqProg.missingPrereqs.length > 0 ? `First: ${reqProg.missingPrereqs.join(', ')} · ` : ''}${reqProg.rpHave}/${reqProg.rpTotal} RP · ${fmtMoneyShort(reqProg.cashHave)}/${fmtMoneyShort(reqProg.cashTotal)}`
            : '';
          const isMaglev = m.powerType === 'maglev';
          const isElecOnly = m.powerType === 'electric';
          const compatColor = isMaglev ? '#6d28d9' : isElecOnly ? '#7c4a12' : '#1b5e3c';
          const compatText = isMaglev
            ? '620 MGV maglev guideway ONLY (cannot run on rail tracks)'
            : isElecOnly
            ? 'Electrified 160+ rail only (blocked on 120 non-elec & 620 MGV)'
            : 'All conventional tracks (blocked on 620 MGV)';
          return `
            <div class="card" style="${unlocked ? '' : 'opacity:0.86;'}${isMaglev ? 'border-color:#a78bfa;' : ''}" title="${esc(m.sourceNote)}">
              <div style="display:flex;gap:10px;align-items:center;">
                <div class="train-art">${getTrainSvg(m.silhouette, m.colorAccent, 84, m.liverySecondary, m.liveryStripe)}</div>
                <div style="flex:1;min-width:0;">
                  <h4>
                    <span>${esc(m.name)}</span>
                    <span class="badge era">T${m.era} · ${esc(m.tierLabel)}</span>
                  </h4>
                  <div style="font-size:11px;color:var(--ink-muted);margin-bottom:3px;">${esc(m.manufacturer)} · ${esc(m.subtitle)}</div>
                  <div class="meta-line">
                    <span>⚡ ${m.speedKmh} km/h</span>
                    <span>${m.cars} ${m.cars === 1 ? 'car' : 'cars'} (${m.lengthMeters} m)</span>
                    <span>👥 ${m.capacity}</span>
                    <span>${(m.powerKw / 1000).toFixed(1)} MW</span>
                    <span>${m.accelMs2.toFixed(2)} m/s²</span>
                    <span class="badge ${isMaglev ? 'maglev' : isElecOnly ? '' : 'good'}" style="font-size:9.5px;padding:1px 5px;">${esc(powerLabels[m.powerType] ?? m.powerType)}</span>
                  </div>
                </div>
              </div>
              <div class="consist-strip" title="${m.cars}-car consist (${m.lengthMeters} m real length)">
                ${getTrainConsistSvg(m)}
              </div>
              <div style="font-size:10.5px;color:${compatColor};font-weight:700;margin-top:4px;">
                ${compatText}
              </div>
              ${m.maxSpeedOnNonElecKmh ? `<div style="font-size:10.5px;color:#b45309;font-weight:700;margin-top:2px;">Exception: up to ${m.maxSpeedOnNonElecKmh} km/h on non-electrified 120 track!</div>` : ''}
              ${
                isMaglev
                  ? `<div style="font-size:10.5px;color:#5b21b6;font-weight:700;margin-top:2px;">★ Maglev: requires 620 MGV guideway (${m.speedKmh} km/h)</div>`
                  : m.speedKmh > 320
                  ? `<div style="font-size:10.5px;color:#92400e;font-weight:700;margin-top:2px;">★ Needs 580 LGV to exceed 320 km/h (full ${m.speedKmh} km/h here)</div>`
                  : m.requiresLgv
                  ? `<div style="font-size:10.5px;color:#a01a32;font-weight:700;margin-top:2px;">Requires LGV 320 track to exceed 160/200 km/h and reach ${m.speedKmh} km/h</div>`
                  : ''
              }
              <div class="card-row" style="margin-top:7px;flex-wrap:nowrap;gap:8px;align-items:center;">
                <div style="font-size:11px;color:var(--ink-muted);flex:1;min-width:0;">
                  <strong>${fmtMoney(m.cost)}</strong>${matStr ? ` + ${esc(matStr)}` : ''} · Upkeep ${fmtMoneyShort(m.maintenancePerMonth)}/3h
                </div>
                ${
                  unlocked
                    ? `<button class="btn btn-sm btn-primary" style="flex-shrink:0;" data-buy-train="${m.id}">Buy</button>`
                    : `<span class="badge" style="flex-shrink:0;">${getUiIconSvg('lock')} Locked</span>`
                }
              </div>
              ${!unlocked && reqProg ? this.renderLockProgressHtml(reqLabel, reqDetail, reqProg.pct, true, reqTechId) : ''}
            </div>
          `;
        })
        .join('');
      return tabs + cards;
    }

    // Routes builder tab
    const myTracks = state.tracks.filter((t) => t.companyId === 'player');
    const availableNext =
      this.routeStops.length === 0
        ? connected
        : connected.filter((cid) =>
            Boolean(getTrackBetween(state, 'player', this.routeStops[this.routeStops.length - 1], cid))
          );

    const builderHtml = `
      <div class="card">
        <h4>Create New Service</h4>
        ${
          myTracks.length === 0
            ? `<div style="font-size:12px;color:var(--warn);">Build at least one track segment first using the <strong>Build</strong> button!</div>`
            : `<div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:6px;">
                 Tap connected cities in order. Stops: <strong>${
                   this.routeStops.length === 0
                     ? 'None'
                     : this.routeStops.map((id) => getCityById(this.config, id)?.name ?? id).join(' → ')
                 }</strong>
               </div>
               <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px;">
                 ${availableNext
                   .map(
                     (cid) =>
                       `<button class="btn btn-sm" data-add-stop="${cid}">+ ${esc(getCityById(this.config, cid)?.name ?? cid)}</button>`
                   )
                   .join('')}
                 ${this.routeStops.length > 0 ? `<button class="btn btn-sm btn-danger" id="route-clear-btn">Clear</button>` : ''}
               </div>
               <div class="slider-row" style="margin-bottom:8px;">
                 <div class="card-row"><span>Fare Multiplier</span><strong>${this.routeFare.toFixed(2)}×</strong></div>
                 <input type="range" id="route-fare-slider" min="0.5" max="2.0" step="0.05" value="${this.routeFare}" />
               </div>
               <div class="card-row">
                 <input class="text-input" id="route-name-input" placeholder="Route name (optional)" value="${esc(this.routeName)}" style="padding:5px 9px;font-size:12px;" />
                 <button class="btn btn-sm btn-primary" id="route-create-btn" ${this.routeStops.length < 2 ? 'disabled' : ''}>Create Route</button>
               </div>`
        }
      </div>
    `;

    const existingRoutes = myRoutes
      .map((r) => {
        const assignedCount = myTrains.filter((t) => t.routeId === r.id).length;
        const stopsStr = r.cityIds.map((id) => getCityById(this.config, id)?.name ?? id).join(' ↔ ');
        const nonElecIssues = this.engine.getRouteElectrificationIssues(state, 'player', r.cityIds, r.loop);
        const nonElecText = nonElecIssues.map((x) => x.label).join(', ');
        const mgvStatus = this.engine.getRouteMaglevStatus(state, 'player', r.cityIds, r.loop);
        return `
          <div class="card">
            <h4>
              <span>${esc(r.name)}</span>
              <span class="badge ${r.active ? 'good' : 'warn'}">${assignedCount} ${assignedCount === 1 ? 'train' : 'trains'}</span>
            </h4>
            <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:5px;">${esc(stopsStr)}</div>
            ${
              mgvStatus.hasMaglev && mgvStatus.hasNonMaglev
                ? `<div style="margin-bottom:5px;"><span class="badge bad">Mixed 620 MGV &amp; rail legs — cannot dispatch trains</span></div>`
                : mgvStatus.hasMaglev
                ? `<div style="margin-bottom:5px;"><span class="badge maglev">620 MGV Maglev only (Transrapid / L0 Series)</span></div>`
                : nonElecIssues.length > 0
                ? `<div style="margin-bottom:5px;"><span class="badge warn">Non-elec leg (${esc(nonElecText)}): Steam / Diesel / Bi-mode only</span></div>`
                : ''
            }
            <div class="meta-line">
              <span>${r.monthlyPassengers} pax/3h</span>
              <span>Rev: ${fmtMoneyShort(r.monthlyRevenue)}/3h</span>
              <span>Total: ${fmtMoneyShort(r.totalRevenue)}</span>
            </div>
            <div class="slider-row" style="margin-top:6px;">
              <div class="card-row"><span>Ticket Fare</span><strong>${r.fareMultiplier.toFixed(2)}×</strong></div>
              <input type="range" data-route-fare="${r.id}" min="0.5" max="2.0" step="0.05" value="${r.fareMultiplier}" />
            </div>
            <div class="card-row" style="margin-top:6px;">
              <button class="btn btn-sm" data-toggle-route="${r.id}">${r.active ? 'Pause Line' : 'Resume Line'}</button>
              <button class="btn btn-sm btn-danger" data-delete-route="${r.id}">Delete</button>
            </div>
          </div>
        `;
      })
      .join('');

    return tabs + builderHtml + existingRoutes;
  }

  private renderMarketPanel(state: GameState): string {
    const p = state.companies.player;
    const stored = getTotalStoredMaterials(p);
    const pct = Math.min(100, Math.round((stored / Math.max(1, p.warehouseCapacity)) * 100));

    const header = `
      <div class="card">
        <div class="card-row">
          <div>
            <strong>Warehouse Storage</strong>
            <div style="font-size:11.5px;color:var(--ink-muted);">${Math.floor(stored)} / ${p.warehouseCapacity} units</div>
          </div>
          <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;cursor:pointer;">
            <input type="checkbox" id="market-autobuy" ${p.autoBuyShortage ? 'checked' : ''} />
            Auto-buy build shortages
          </label>
        </div>
        <div class="progress-bar"><div class="progress-fill ${pct > 90 ? 'warn' : 'good'}" style="width:${pct}%"></div></div>
      </div>
    `;

    const rows = this.config.materials
      .map((mat) => {
        const buy = state.market.prices[mat.id];
        const sell = Math.round(buy * this.config.balance.sellSpread);
        const hist = state.market.history[mat.id] ?? [buy];
        const prev = hist.length >= 2 ? hist[hist.length - 2] : buy;
        const trend = buy > prev ? '▲' : buy < prev ? '▼' : '•';
        const trendColor = buy > prev ? 'var(--bad)' : buy < prev ? 'var(--good)' : 'var(--ink-muted)';
        const own = Math.floor(p.materials[mat.id] ?? 0);
        const mult = state.market.activeMultipliers[mat.id] ?? 1;
        return `
          <div class="card">
            <div class="card-row">
              <div style="display:flex;align-items:center;gap:8px;">
                <div style="width:30px;height:30px;">${getMaterialIconSvg(mat.id)}</div>
                <div>
                  <div style="font-weight:800;font-size:13.5px;">${esc(mat.name)} ${mult > 1.15 ? '<span class="badge bad">Shock!</span>' : mult < 0.85 ? '<span class="badge good">Sale!</span>' : ''}</div>
                  <div style="font-size:11px;color:var(--ink-muted);">Owned: <strong>${own}</strong> ${mat.unit} · Base $${mat.basePrice}</div>
                </div>
              </div>
              ${this.renderSparkline(hist, mat.color)}
            </div>
            <div class="card-row" style="margin-top:8px;">
              <div style="font-size:12px;">
                Buy: <strong>$${buy}</strong> <span style="color:${trendColor};font-weight:800;">${trend}</span>
                · Sell: <strong>$${sell}</strong>
              </div>
              <div style="display:flex;gap:4px;">
                <button class="btn btn-sm btn-primary" data-buy-mat="${mat.id}" data-qty="10">+10</button>
                <button class="btn btn-sm" data-buy-mat="${mat.id}" data-qty="50">+50</button>
                <button class="btn btn-sm" data-sell-mat="${mat.id}" data-qty="10" ${own < 10 ? 'disabled' : ''}>-10</button>
                <button class="btn btn-sm btn-good" data-sell-mat="${mat.id}" data-qty="${own}" ${own <= 0 ? 'disabled' : ''}>All</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    return header + rows;
  }

  private renderSparkline(values: number[], color: string): string {
    if (values.length < 2) return '';
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(1, max - min);
    const w = 110;
    const h = 28;
    const pts = values
      .map((v, i) => {
        const x = (i / (values.length - 1)) * (w - 4) + 2;
        const y = h - 3 - ((v - min) / span) * (h - 6);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return `<svg class="sparkline" viewBox="0 0 ${w} ${h}" aria-hidden="true">
      <polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
    </svg>`;
  }

  private renderResearchPanel(state: GameState): string {
    const p = state.companies.player;
    const branches: Array<{ id: ResearchBranch | 'all'; label: string }> = [
      { id: 'all', label: 'All' },
      { id: 'rolling_stock', label: 'Trains' },
      { id: 'civil', label: 'Civil' },
      { id: 'experience', label: 'Comfort' },
      { id: 'operations', label: 'Ops' },
    ];
    const tabs = `
      <div class="card">
        <div class="card-row">
          <strong>Available: ${Math.floor(p.rp)} RP · ${fmtMoney(p.cash)}</strong>
          <span class="badge era">${p.unlockedTechs.length}/${this.config.research.length} Unlocked</span>
        </div>
      </div>
      <div class="tab-strip">
        ${branches
          .map(
            (b) =>
              `<button class="tab-btn ${this.researchBranch === b.id ? 'active' : ''}" data-rbranch="${b.id}">${b.label}</button>`
          )
          .join('')}
      </div>
    `;
    const list = this.config.research
      .filter((n) => this.researchBranch === 'all' || n.branch === this.researchBranch)
      .sort((a, b) => a.era - b.era || a.tier - b.tier)
      .map((n) => {
        const done = p.unlockedTechs.includes(n.id);
        const reqMet = n.requires.every((r) => p.unlockedTechs.includes(r));
        const canAfford = p.rp >= n.costRp && p.cash >= n.costCash;
        const reqNames = n.requires
          .map((r) => this.config.research.find((x) => x.id === r)?.name ?? r)
          .join(', ');
        const prog = !done ? this.getTechRequirementProgress(p, n.id) : null;
        const rpPct = Math.min(100, (Math.floor(p.rp) / Math.max(1, n.costRp)) * 100);
        const cashPct = Math.min(100, (Math.max(0, p.cash) / Math.max(1, n.costCash)) * 100);
        const readyPct = Math.round(Math.min(99, rpPct * 0.65 + cashPct * 0.35));
        const lockLabel = !reqMet
          ? `Requires: ${prog?.missingPrereqs.join(', ') || reqNames}`
          : `Need ${Math.max(0, Math.ceil(n.costRp - p.rp))} more RP${p.cash < n.costCash ? ` & ${fmtMoneyShort(n.costCash - p.cash)}` : ''}`;
        const lockDetail = !reqMet && prog
          ? `Chain remaining: ${prog.rpHave}/${prog.rpTotal} RP · ${fmtMoneyShort(prog.cashHave)}/${fmtMoneyShort(prog.cashTotal)}`
          : `Progress: ${Math.floor(p.rp)}/${n.costRp} RP · ${fmtMoneyShort(Math.max(0, p.cash))}/${fmtMoneyShort(n.costCash)}`;
        return `
          <div class="card" style="${done ? 'border-color:var(--good);background:#effaf2;' : reqMet ? '' : 'opacity:0.86;'}">
            <h4>
              <span>${esc(n.name)}</span>
              <span class="badge era">Tier ${n.era}</span>
            </h4>
            <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:6px;">${esc(n.description)}</div>
            <div class="card-row">
              <div style="font-size:11px;">
                <strong>${n.costRp} RP</strong> · <strong>${fmtMoneyShort(n.costCash)}</strong>
                ${reqNames && !done ? `<div style="color:var(--ink-muted);">Req: ${esc(reqNames)}</div>` : ''}
              </div>
              ${
                done
                  ? `<span class="badge good">${getUiIconSvg('check')} Unlocked</span>`
                  : reqMet
                  ? `<button class="btn btn-sm btn-primary" data-research="${n.id}" ${canAfford ? '' : 'disabled'}>Research</button>`
                  : `<span class="badge">${getUiIconSvg('lock')} Locked</span>`
              }
            </div>
            ${
              !done && (!reqMet || !canAfford)
                ? this.renderLockProgressHtml(lockLabel, lockDetail, !reqMet && prog ? prog.pct : readyPct)
                : ''
            }
          </div>
        `;
      })
      .join('');
    return tabs + list;
  }

  private renderFinancePanel(state: GameState): string {
    const p = state.companies.player;
    const myTrains = state.trains.filter((t) => t.companyId === 'player').length;
    const needsRescue = p.cash < 0 || (p.cash < 18000 && myTrains === 0);
    const bCfg = this.config.balance.bailout;

    const chart = this.renderProfitChart(p.history.map((h) => h.profit));

    const rescueCard =
      needsRescue || p.mailCharterActive
        ? `<div class="card" style="border-color:var(--warn);background:#fff1d6;">
             <h4><span>${getUiIconSvg('shield')} Emergency Recovery</span><span class="badge warn">Zero Dead-Ends</span></h4>
             <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:6px;">
               ${
                 p.mailCharterActive
                   ? `<strong>Public Service Charter ACTIVE</strong> — guaranteeing per-period stipend until cash reaches ${fmtMoney(bCfg.mailCharterExitCash)}.`
                   : `Restructuring Bond adds ${fmtMoney(bCfg.bondCash)} (or clears debt + $25k), pauses interest for ${bCfg.graceMonths} periods, and activates a Public Service Charter.`
               }
             </div>
             ${
               needsRescue
                 ? `<button class="btn btn-sm btn-primary" id="bailout-btn" ${p.bailoutCooldownMonths > 0 ? 'disabled' : ''}>
                      ${p.bailoutCooldownMonths > 0 ? `Cooldown: ${p.bailoutCooldownMonths} periods` : `Activate Restructuring (+${fmtMoneyShort(bCfg.bondCash)})`}
                    </button>`
                 : ''
             }
           </div>`
        : '';

    const loansHtml = this.config.balance.loans
      .map((spec) => {
        const active = p.loans.find((l) => l.id === spec.id);
        return `
          <div class="card-row" style="flex-wrap:nowrap;padding:6px 0;border-bottom:1px solid var(--border);">
            <div style="flex:1;min-width:0;">
              <strong>${esc(spec.name)}</strong> (${fmtMoneyShort(spec.principal)})
              ${active ? `<div style="font-size:11px;color:var(--bad);">Owed: ${fmtMoney(active.remaining)} · ${(active.apr * 100).toFixed(1)}% APR${active.graceMonthsLeft > 0 ? ` · ${active.graceMonthsLeft}p grace` : ''}</div>` : `<div style="font-size:11px;color:var(--ink-muted);">Available capital tranche</div>`}
            </div>
            ${
              active
                ? `<button class="btn btn-sm btn-good" data-repay-loan="${active.id}" ${p.cash < active.remaining ? 'disabled' : ''}>Repay</button>`
                : `<button class="btn btn-sm btn-primary" data-take-loan="${spec.id}">Borrow</button>`
            }
          </div>
        `;
      })
      .join('');

    const restructuringLoans = p.loans
      .filter((l) => l.isRestructuring)
      .map(
        (l) => `
          <div class="card-row" style="flex-wrap:nowrap;padding:6px 0;border-bottom:1px solid var(--border);">
            <div style="flex:1;min-width:0;"><strong>${esc(l.name)}</strong><div style="font-size:11px;">Owed: ${fmtMoney(l.remaining)} (${l.graceMonthsLeft}p grace)</div></div>
            <button class="btn btn-sm btn-good" data-repay-loan="${l.id}" ${p.cash < l.remaining ? 'disabled' : ''}>Repay</button>
          </div>`
      )
      .join('');

    return `
      ${rescueCard}
      <div class="card">
        <h4>Last Period (3h) Profit & Loss</h4>
        <div class="meta-line" style="margin-bottom:6px;">
          <span>Revenue: <strong style="color:var(--good);">${fmtMoney(p.lastMonthRevenue)}</strong></span>
          <span>Expenses: <strong style="color:var(--bad);">${fmtMoney(p.lastMonthExpenses)}</strong></span>
          <span>Net: <strong>${fmtMoney(p.lastMonthProfit)}</strong></span>
        </div>
        ${chart}
      </div>
      <div class="card">
        <h4>Operating Budgets</h4>
        <div class="slider-row" style="margin-bottom:8px;">
          <div class="card-row"><span>Maintenance Budget</span><strong>${Math.round(p.maintenanceBudget * 100)}%</strong></div>
          <input type="range" id="fin-maint-slider" min="0.5" max="1.5" step="0.1" value="${p.maintenanceBudget}" />
        </div>
        <div class="slider-row">
          <div class="card-row"><span>R&D Investment</span><strong>${fmtMoney(p.researchBudget)}/3h</strong></div>
          <input type="range" id="fin-rd-slider" min="0" max="20000" step="500" value="${p.researchBudget}" />
        </div>
      </div>
      <div class="card">
        <h4>Bank Loans & Restructuring</h4>
        ${loansHtml}${restructuringLoans}
      </div>
    `;
  }

  private renderProfitChart(profits: number[]): string {
    if (profits.length < 2) return `<div style="font-size:11px;color:var(--ink-muted);">Profit chart appears after 2 accounting periods (6 game hours).</div>`;
    const w = 360;
    const h = 72;
    const maxAbs = Math.max(5000, ...profits.map((v) => Math.abs(v)));
    const midY = h / 2;
    const pts = profits
      .map((v, i) => {
        const x = (i / (profits.length - 1)) * (w - 8) + 4;
        const y = midY - (v / maxAbs) * (midY - 6);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:72px;background:#f3e7cf;border-radius:8px;">
      <line x1="0" y1="${midY}" x2="${w}" y2="${midY}" stroke="#8c7352" stroke-dasharray="4 4" stroke-width="1" />
      <polyline fill="none" stroke="#1f7a4c" stroke-width="2.4" stroke-linejoin="round" points="${pts}" />
    </svg>`;
  }

  private renderStaffPanel(state: GameState): string {
    const p = state.companies.player;
    const bonuses = getStaffBonuses(p, this.config);
    const roles: StaffRole[] = ['engineer', 'mechanic', 'conductor', 'dispatcher'];
    const summary = `
      <div class="card">
        <h4>Staff Payroll: ${fmtMoney(bonuses.totalSalaries)}/3h</h4>
        <div class="meta-line">
          <span>Speed +${Math.round(bonuses.speedBonus * 100)}%</span>
          <span>Reliability +${Math.round(bonuses.reliabilityBonus * 100)}%</span>
          <span>Comfort +${Math.round(bonuses.comfortBonus)}</span>
          <span>Boarding +${Math.round(bonuses.boardingBonus * 100)}%</span>
        </div>
      </div>
    `;
    const rows = roles
      .map((role) => {
        const spec = this.config.balance.staffRoles[role];
        const count = p.staff[role] ?? 0;
        return `
          <div class="card">
            <div class="card-row">
              <div style="display:flex;align-items:center;gap:9px;flex:1;min-width:0;">
                <div style="width:32px;height:32px;flex-shrink:0;">${getStaffIconSvg(role)}</div>
                <div style="min-width:0;">
                  <strong>${esc(spec.name)} (${count}/${spec.maxCount})</strong>
                  <div style="font-size:11px;color:var(--ink-muted);">${esc(spec.description)}</div>
                  <div style="font-size:11px;">Hire: ${fmtMoneyShort(spec.hireCost)} · Pay: ${fmtMoneyShort(spec.monthlySalary)}/3h</div>
                </div>
              </div>
              <div style="display:flex;gap:5px;flex-shrink:0;">
                <button class="btn btn-sm btn-danger" data-fire-staff="${role}" ${count <= 0 ? 'disabled' : ''}>-</button>
                <button class="btn btn-sm btn-primary" data-hire-staff="${role}" ${count >= spec.maxCount ? 'disabled' : ''}>+</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
    return summary + rows;
  }

  private renderRegionUnlockCard(state: GameState, regionId: ContinentId, compact = false): string {
    const reg = this.config.world.continents.find((c) => c.id === regionId);
    if (!reg) return '';
    const status = this.engine.getRegionUnlockStatus(state, 'player', regionId);
    const cityCount = this.config.world.cities.filter((c) => c.continent === regionId).length;
    const reqItems: string[] = [];
    if (status.citiesReq > 0) {
      reqItems.push(`${status.citiesHave}/${status.citiesReq} cities`);
    }
    if (status.rpReq > 0) {
      reqItems.push(`${status.rpHave}/${status.rpReq} RP`);
    }
    if (status.cashReq > 0) {
      reqItems.push(`${fmtMoneyShort(status.cashHave)}/${fmtMoneyShort(status.cashReq)}`);
    }
    if (status.techId && status.techName) {
      reqItems.push(`${status.techDone ? '✓' : '🔒'} ${status.techName}`);
    }

    return `
      <div class="card" style="${status.unlocked ? 'border-color:var(--good);background:#effaf2;' : 'border-color:var(--brass-dark);'}">
        <h4>
          <span>${status.unlocked ? '✓ ' : '🔒 '}${esc(reg.name)}</span>
          <span class="badge ${status.unlocked ? 'good' : status.canUnlock ? 'era' : 'warn'}">
            ${status.unlocked ? (state.mode === 'sandbox' ? 'Sandbox Open' : 'Unlocked') : status.canUnlock ? 'Ready' : 'Locked'}
          </span>
        </h4>
        ${compact ? '' : `<div style="font-size:12px;color:var(--ink-muted);margin-bottom:6px;">${esc(reg.description ?? '')}</div>`}
        <div class="meta-line" style="margin-bottom:${status.unlocked ? '0' : '6px'};">
          <span>${cityCount} cities</span>
          <span>${esc(reg.countryCode ?? '')}</span>
          ${!status.unlocked ? `<span>${status.pct}% ready</span>` : ''}
        </div>
        ${
          !status.unlocked
            ? `<div class="progress-bar"><div class="progress-fill ${status.canUnlock ? 'good' : ''}" style="width:${status.pct}%"></div></div>
               <div style="font-size:11px;color:var(--ink-muted);margin:5px 0 8px;">${esc(reqItems.join(' · '))}</div>
               <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                 <button class="btn btn-sm btn-primary" data-unlock-region="${reg.id}" ${status.canUnlock ? '' : 'disabled'}>
                   Unlock (${fmtMoneyShort(status.cashReq)}${status.rpReq > 0 ? ` · ${status.rpReq} RP` : ''})
                 </button>
                 ${
                   status.techId && !status.techDone
                     ? `<button class="btn btn-sm" data-goto-tech="${esc(status.techId)}">View Tech</button>`
                     : ''
                 }
               </div>`
            : ''
        }
      </div>
    `;
  }

  private renderWorldPanel(state: GameState): string {
    const totalRegions = this.config.world.continents.length;
    const regionsDone = getCompanyConnectedContinents(state, 'player', this.config).length;
    const lockedRemaining = this.config.world.continents.filter(
      (c) => c.lockedByDefault && !this.engine.isRegionUnlocked(state, 'player', c.id)
    ).length;

    const tabs = `
      <div class="tab-strip">
        <button class="tab-btn ${this.worldSubTab === 'events' ? 'active' : ''}" data-wtab="events">Events</button>
        <button class="tab-btn ${this.worldSubTab === 'regions' ? 'active' : ''}" data-wtab="regions">Regions${lockedRemaining > 0 ? ` (${lockedRemaining})` : ''}</button>
        <button class="tab-btn ${this.worldSubTab === 'rivals' ? 'active' : ''}" data-wtab="rivals">Rivals</button>
        <button class="tab-btn ${this.worldSubTab === 'campaign' ? 'active' : ''}" data-wtab="campaign">Chapters</button>
        <button class="tab-btn ${this.worldSubTab === 'achievements' ? 'active' : ''}" data-wtab="achievements">Awards (${state.unlockedAchievements.length}/30)</button>
      </div>
    `;

    if (this.worldSubTab === 'regions') {
      const p = state.companies.player;
      const techFx = getResearchEffects(p, this.config);
      const icUnlocked = techFx.intercity200Unlock || p.eraReached >= 2;
      const lgvUnlocked = techFx.lgv320Unlock || p.eraReached >= 3;

      const internationalRegions = this.config.world.continents.filter((c) => c.isInternational || c.lockedByDefault);
      const unlockCards = internationalRegions
        .map((r) => this.renderRegionUnlockCard(state, r.id))
        .join('');

      const corridors = this.config.world.internationalCorridors ?? [];
      const corridorCards = corridors
        .map((corr) => {
          const builtSeg = getTrackBetween(state, 'player', corr.fromCityId, corr.toCityId);
          const pickClass: LineClass =
            corr.recommendedClass === 'lgv_320'
              ? lgvUnlocked
                ? 'lgv_320'
                : icUnlocked
                ? 'intercity_200'
                : 'classic_160'
              : corr.recommendedClass === 'intercity_200'
              ? icUnlocked
                ? 'intercity_200'
                : 'classic_160'
              : 'classic_160';
          const preview = builtSeg
            ? null
            : this.engine.getTrackPreview(state, 'player', corr.fromCityId, corr.toCityId, pickClass);
          const fromName = getCityById(this.config, corr.fromCityId)?.name ?? corr.fromCityId;
          const toName = getCityById(this.config, corr.toCityId)?.name ?? corr.toCityId;
          const badgeCls = builtSeg ? 'good' : preview?.allowed ? 'era' : 'warn';
          const statusLabel = builtSeg ? 'Built' : preview?.allowed ? 'Ready' : 'Locked';
          const classLabel = this.config.balance.lineClasses[pickClass].shortName;

          return `
            <div class="card">
              <h4>
                <span>${esc(corr.name)}</span>
                <span class="badge ${badgeCls}">${esc(statusLabel)} · ${esc(corr.badge)}</span>
              </h4>
              <div class="meta-line" style="margin-bottom:6px;">
                <span>${esc(fromName)} ↔ ${esc(toName)}</span>
                ${preview ? `<span>${Math.round(preview.distanceKm)} km</span>` : builtSeg ? `<span>${Math.round(builtSeg.distanceKm)} km · ${builtSeg.speedLimitKmh} km/h</span>` : ''}
              </div>
              ${
                !builtSeg && preview && !preview.allowed && preview.blockReason
                  ? `<div style="font-size:11px;color:var(--bad);margin-bottom:6px;">${esc(preview.blockReason)}</div>`
                  : ''
              }
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-sm" data-focus-city="${esc(corr.toCityId)}">Focus</button>
                ${
                  !builtSeg && preview
                    ? `<button class="btn btn-sm btn-primary" data-build-corridor="${esc(corr.fromCityId)}|${esc(corr.toCityId)}|${pickClass}" ${preview.allowed && p.cash >= preview.cashCost ? '' : 'disabled'}>
                         Build ${esc(classLabel)} (${fmtMoneyShort(preview.cashCost)})
                       </button>`
                    : ''
                }
              </div>
            </div>
          `;
        })
        .join('');

      const summaryCard = `
        <div class="card">
          <h4><span>Expansion Regions (${regionsDone}/${totalRegions} Connected)</span><span class="badge era">${this.config.world.cities.length} Cities</span></h4>
          <div style="font-size:12px;color:var(--ink-muted);">
            All 13 French regions (including Corsica) are open from the start. Unlock neighboring regions below to lay cross-border routes including the Channel Tunnel, Fréjus Alpine line, and Rhine-Main high-speed corridors.${state.mode === 'sandbox' ? ' <strong>Sandbox mode: all regions unlocked.</strong>' : ''}
          </div>
        </div>
      `;

      return `${tabs}${summaryCard}${unlockCards}<div style="font-size:11.5px;font-weight:800;margin:10px 0 6px;color:var(--ink-muted);text-transform:uppercase;letter-spacing:0.05em;">International Corridors</div>${corridorCards}`;
    }

    if (this.worldSubTab === 'events') {
      const live = state.activeEvents.filter((e) => !e.completed && !e.failed);
      const eventsHtml =
        live.length === 0
          ? `<div class="card">No active storms, festivals, or tenders. Regions connected: <strong>${regionsDone}/${totalRegions}</strong>.</div>`
          : live
              .map((ev) => {
                const left = Math.max(0, ev.endMonth - state.monthIndex);
                const badgeClass = ev.kind === 'contract' ? 'good' : ev.kind === 'festival' ? 'era' : 'warn';
                return `
                  <div class="card">
                    <h4><span>${esc(ev.title)}</span><span class="badge ${badgeClass}">${ev.kind.toUpperCase()} · ${left}p left</span></h4>
                    <div style="font-size:12px;color:var(--ink-muted);">${esc(ev.description)}</div>
                    ${
                      ev.targetCount
                        ? `<div class="progress-bar"><div class="progress-fill good" style="width:${Math.min(100, Math.round(((ev.progressCount ?? 0) / ev.targetCount) * 100))}%"></div></div>
                           <div style="font-size:11px;margin-top:3px;">Progress: ${ev.progressCount ?? 0}/${ev.targetCount}</div>`
                        : ''
                    }
                  </div>
                `;
              })
              .join('');
      const feed = `
        <div class="card">
          <h4>Operations Log (${regionsDone}/${totalRegions} Regions)</h4>
          ${state.notifications
            .slice(0, 10)
            .map(
              (n) =>
                `<div style="font-size:11.5px;padding:3px 0;border-bottom:1px solid rgba(0,0,0,0.06);">${esc(n.text)}</div>`
            )
            .join('')}
        </div>
      `;
      return tabs + eventsHtml + feed;
    }

    if (this.worldSubTab === 'rivals') {
      const ids: CompanyId[] = state.includeRivals
        ? ['player', 'ironclad', 'atlas', 'emerald']
        : ['player'];
      const sorted = ids
        .map((id) => ({
          id,
          company: state.companies[id],
          netWorth: this.engine.getNetWorth(state, id),
          cities: getCompanyConnectedCities(state, id).length,
          regions: getCompanyConnectedContinents(state, id, this.config).length,
          trains: state.trains.filter((t) => t.companyId === id).length,
        }))
        .sort((a, b) => b.netWorth - a.netWorth);
      const cards = sorted
        .map((row, idx) => {
          const rival = row.id === 'player' ? null : getRivalConfig(this.config, row.id);
          const color = row.id === 'player' ? this.config.balance.playerCompany.color : (rival?.color ?? '#0072B2');
          const symbol = row.id === 'player' ? 'diamond' : (rival?.symbol ?? 'square');
          return `
            <div class="card">
              <div class="card-row">
                <div style="display:flex;align-items:center;gap:8px;">
                  ${getCompanyBadgeSvg(symbol, color, 26)}
                  <div>
                    <strong>#${idx + 1} ${esc(row.company.name)}</strong>
                    <div style="font-size:11px;color:var(--ink-muted);">${rival ? esc(rival.description) : 'Your European Rail Operator'}</div>
                  </div>
                </div>
                <strong style="font-size:14px;">${fmtMoneyShort(row.netWorth)}</strong>
              </div>
              <div class="meta-line" style="margin-top:6px;">
                <span>${row.cities} cities</span>
                <span>${row.regions}/${totalRegions} regions</span>
                <span>${row.trains} trains</span>
                <span>Tier ${row.company.eraReached}</span>
              </div>
            </div>
          `;
        })
        .join('');
      return tabs + cards;
    }

    if (this.worldSubTab === 'campaign') {
      const chapters = this.config.campaign
        .map((ch, idx) => {
          const done = idx < state.currentChapterIndex || state.campaignComplete;
          const active = idx === state.currentChapterIndex && !state.campaignComplete;
          return `
            <div class="card" style="${done ? 'border-color:var(--good);background:#effaf2;' : active ? 'border-color:var(--brass-dark);background:#fff5d6;' : 'opacity:0.75;'}">
              <h4>
                <span>Ch.${ch.number}: ${esc(ch.title)}</span>
                <span class="badge ${done ? 'good' : active ? 'era' : ''}">${done ? 'Completed' : `+${fmtMoneyShort(ch.rewardCash)}`}</span>
              </h4>
              <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:6px;">${esc(ch.summary)}</div>
              ${ch.objectives
                .map((obj) => {
                  const pr = this.engine.getObjectiveProgress(state, obj);
                  return `<div style="font-size:11px;display:flex;justify-content:space-between;${pr.done ? 'color:var(--good);font-weight:700;' : ''}">
                    <span>${pr.done ? '✓ ' : '• '}${esc(obj.label)}</span>
                    <span>${pr.current.toLocaleString()}/${pr.target.toLocaleString()}</span>
                  </div>`;
                })
                .join('')}
            </div>
          `;
        })
        .join('');
      return tabs + chapters;
    }

    const grid = `
      <div class="ach-grid">
        ${this.config.achievements
          .map((ach) => {
            const unlocked = state.unlockedAchievements.includes(ach.id);
            const cur = unlocked ? ach.target : Math.min(ach.target, Math.max(0, this.engine.getAchievementValue(state, ach)));
            const pct = unlocked ? 100 : Math.min(99, Math.round((cur / Math.max(1, ach.target)) * 100));
            return `
              <div class="ach-card ${unlocked ? '' : 'locked'}">
                ${getAchievementIconSvg(ach.icon, unlocked)}
                <div style="flex:1;min-width:0;">
                  <div style="font-size:12px;font-weight:800;">${esc(ach.name)}</div>
                  <div style="font-size:10.5px;color:var(--ink-muted);">${esc(ach.description)}</div>
                  ${
                    !unlocked
                      ? `<div style="font-size:10px;color:var(--ink-muted);font-weight:700;margin-top:3px;">${cur.toLocaleString()} / ${ach.target.toLocaleString()} (${pct}%)</div>
                         <div class="progress-bar" style="height:5px;margin-top:2px;"><div class="progress-fill" style="width:${pct}%"></div></div>`
                      : ''
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
    return tabs + grid;
  }

  private renderSavePanel(): string {
    const slots = listSaveSlots();
    const cards = slots
      .map((s) => {
        const label = s.slot === 0 ? 'Autosave' : `Save Slot ${s.slot}`;
        return `
          <div class="save-slot">
            <div>
              <strong>${label}</strong>
              ${
                s.empty
                  ? `<div style="font-size:11.5px;color:var(--ink-muted);">Empty slot</div>`
                  : `<div style="font-size:11.5px;color:var(--ink-muted);">
                       ${esc(s.companyName ?? '')} · Day ${s.dayNumber ?? 1} · ${fmtMoneyShort(s.netWorth ?? 0)} · ${s.citiesConnected ?? 0} ${(s.citiesConnected ?? 0) === 1 ? 'city' : 'cities'}
                     </div>
                     <div style="font-size:10px;color:var(--ink-muted);">${s.savedAtIso ? new Date(s.savedAtIso).toLocaleString() : ''}</div>`
              }
            </div>
            <div style="display:flex;gap:5px;">
              ${s.slot !== 0 ? `<button class="btn btn-sm btn-primary" data-save-slot="${s.slot}">Save</button>` : ''}
              <button class="btn btn-sm" data-load-slot="${s.slot}" ${s.empty ? 'disabled' : ''}>Load</button>
              ${s.slot !== 0 && !s.empty ? `<button class="btn btn-sm btn-danger" data-del-slot="${s.slot}">Del</button>` : ''}
            </div>
          </div>
        `;
      })
      .join('');
    return `
      ${cards}
      <div class="card">
        <h4>Backup File (.json)</h4>
        <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:8px;">
          Save a backup copy to Files / Share Sheet, copy the raw JSON, or restore from a <code>.json</code> file or pasted JSON.
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
          <button class="btn btn-sm btn-primary" id="save-export-btn">Export / Save to Files</button>
          <button class="btn btn-sm" id="save-copy-btn">Copy Save JSON</button>
          <label class="btn btn-sm" style="cursor:pointer;">
            Import Backup (.json)
            <input type="file" id="save-import-input" accept=".json,application/json" style="display:none;" />
          </label>
        </div>
        <details style="font-size:11.5px;">
          <summary style="cursor:pointer;color:var(--ink-muted);font-weight:600;">Paste Save JSON instead</summary>
          <textarea id="save-paste-input" rows="3" placeholder="Paste exported Rail Empire JSON here..." style="width:100%;margin-top:6px;font-family:monospace;font-size:11px;padding:6px;border-radius:6px;border:1px solid var(--border);background:#fffdf7;color:var(--ink);"></textarea>
          <button class="btn btn-sm btn-primary" id="save-paste-btn" style="margin-top:6px;">Load Pasted JSON</button>
        </details>
      </div>
      <div class="card">
        <div class="card-row">
          <span>Start a fresh French rail network</span>
          <button class="btn btn-sm btn-danger" id="return-title-btn">Main Menu</button>
        </div>
      </div>
    `;
  }

  private renderSettingsPanel(settings: GameSettings): string {
    return `
      <div class="card">
        <h4>Audio Controls</h4>
        <div class="slider-row" style="margin-bottom:6px;">
          <div class="card-row"><span>Master Volume</span><strong>${Math.round(settings.masterVolume * 100)}%</strong></div>
          <input type="range" id="set-master" min="0" max="1" step="0.05" value="${settings.masterVolume}" />
        </div>
        <div class="slider-row" style="margin-bottom:6px;">
          <div class="card-row"><span>Music Volume</span><strong>${Math.round(settings.musicVolume * 100)}%</strong></div>
          <input type="range" id="set-music" min="0" max="1" step="0.05" value="${settings.musicVolume}" />
        </div>
        <div class="slider-row" style="margin-bottom:8px;">
          <div class="card-row"><span>SFX Volume</span><strong>${Math.round(settings.sfxVolume * 100)}%</strong></div>
          <input type="range" id="set-sfx" min="0" max="1" step="0.05" value="${settings.sfxVolume}" />
        </div>
        <label style="display:flex;gap:8px;align-items:center;font-size:12.5px;">
          <input type="checkbox" id="set-muted" ${settings.muted ? 'checked' : ''} /> Mute all audio
        </label>
      </div>
      <div class="card" style="display:flex;flex-direction:column;gap:8px;font-size:12.5px;">
        <h4>Visuals & Accessibility</h4>
        <label><input type="checkbox" id="set-cb" ${settings.colorblindSymbols ? 'checked' : ''} /> Colorblind-safe track patterns & symbols</label>
        <label><input type="checkbox" id="set-dn" ${settings.dayNightEnabled ? 'checked' : ''} /> Day / night cycle & train headlights</label>
        <label><input type="checkbox" id="set-weather" ${settings.weatherEnabled ? 'checked' : ''} /> Weather particle effects</label>
        <label><input type="checkbox" id="set-rm" ${settings.reducedMotion ? 'checked' : ''} /> Reduced motion</label>
        <label><input type="checkbox" id="set-auto" ${settings.autosaveEnabled ? 'checked' : ''} /> Autosave every 30 seconds</label>
      </div>
      <div class="card">
        <h4>Controls & Clock Scale</h4>
        <div style="font-size:11.5px;line-height:1.6;color:var(--ink-muted);">
          <strong>Clock:</strong> At 1× speed, <strong>1 real second = 1 game minute</strong>.<br/>
          <strong>Touch:</strong> Drag pan · Pinch zoom · Tap city or any car of a train<br/>
          <strong>Keys:</strong> <code>Space</code> Pause · <code>1/2/3</code> Speed · <code>B</code> Build · <code>T</code> Trains · <code>M</code> Market · <code>R</code> Tech · <code>F</code> Fit France · <code>WASD/Arrows</code> Pan · <code>Esc</code> Cancel
        </div>
        <div class="card-row" style="margin-top:8px;">
          <button class="btn btn-sm" id="set-replay-tut">Replay Tutorial</button>
          <button class="btn btn-sm btn-danger" id="return-title-btn">Main Menu</button>
        </div>
      </div>
    `;
  }

  private renderCityPanel(state: GameState): string {
    const city = this.selectedCityId ? getCityById(this.config, this.selectedCityId) : undefined;
    if (!city) return `<div class="card">Select a city on the map.</div>`;
    const p = state.companies.player;
    const st = p.stations[city.id];
    const cs = state.cities[city.id];
    const waiting = cs?.waiting ?? [];
    const totalWait = waiting.reduce((s, w) => s + Math.round(w.count), 0);
    const nextSpec = st
      ? this.config.balance.stationLevels.find((s) => s.level === st.level + 1)
      : null;

    const techFx = getResearchEffects(p, this.config);
    const icUnlocked = techFx.intercity200Unlock || p.eraReached >= 2;
    const lgvUnlocked = techFx.lgv320Unlock || p.eraReached >= 3;
    const lgv580Unlocked = techFx.lgv580Unlock;
    const mgv620Unlocked = techFx.mgv620Unlock;
    const connectedTracks = state.tracks.filter(
      (t) => t.companyId === 'player' && (t.cityA === city.id || t.cityB === city.id)
    );

    const icProg = !icUnlocked ? this.getTechRequirementProgress(p, 'intercity_200_upgrade') : null;
    const lgvProg = !lgvUnlocked ? this.getTechRequirementProgress(p, 'lgv_320_infrastructure') : null;
    const lgv580Prog = !lgv580Unlocked ? this.getTechRequirementProgress(p, 'catenary_31kv_v150') : null;
    const mgvProg = !mgv620Unlocked ? this.getTechRequirementProgress(p, 'maglev_620_guideway') : null;
    const tracksHtml = connectedTracks.length > 0
      ? `<div class="card">
           <h4>Connected Lines (${connectedTracks.length})</h4>
           ${connectedTracks
             .map((seg) => {
               const otherId = seg.cityA === city.id ? seg.cityB : seg.cityA;
               const otherName = getCityById(this.config, otherId)?.name ?? otherId;
               const spec = this.config.balance.lineClasses[seg.lineClass];
               const isNonElec = seg.lineClass === 'nonelec_120';
               const isMgv = seg.lineClass === 'mgv_620';
               const elec160Cost = isNonElec
                 ? this.engine.getTrackUpgradeCost(state, 'player', seg.id, 'classic_160')
                 : 0;
               const icCost =
                 isNonElec || seg.lineClass === 'classic_160'
                   ? this.engine.getTrackUpgradeCost(state, 'player', seg.id, 'intercity_200')
                   : 0;
               const lgvCost =
                 !isMgv && seg.lineClass !== 'lgv_320' && seg.lineClass !== 'lgv_580'
                   ? this.engine.getTrackUpgradeCost(state, 'player', seg.id, 'lgv_320')
                   : 0;
               const lgv580Cost =
                 !isMgv && seg.lineClass !== 'lgv_580'
                   ? this.engine.getTrackUpgradeCost(state, 'player', seg.id, 'lgv_580')
                   : 0;
               const mgvCost = !isMgv
                 ? this.engine.getTrackUpgradeCost(state, 'player', seg.id, 'mgv_620')
                 : 0;
               const badgeCls = isMgv
                 ? 'maglev'
                 : seg.lineClass === 'lgv_580'
                 ? 'warn'
                 : seg.lineClass === 'lgv_320'
                 ? 'bad'
                 : seg.lineClass === 'intercity_200'
                 ? 'era'
                 : isNonElec
                 ? 'warn'
                 : '';
               return `
                 <div style="padding:6px 0;border-bottom:1px solid var(--border);">
                   <div class="card-row">
                     <span style="font-size:12px;"><strong>${esc(otherName)}</strong> · ${Math.round(seg.distanceKm)} km</span>
                     <span class="badge ${badgeCls}">${esc(spec.shortName)} (${seg.speedLimitKmh} km/h)${isNonElec ? ' · Dashed' : seg.lineClass === 'lgv_580' ? ' · Gold' : isMgv ? ' · Maglev' : ''}</span>
                   </div>
                   ${isNonElec ? `<div style="font-size:10.5px;color:#7c4a12;margin-top:2px;">Non-electrified: steam, diesel, bi-mode &amp; TGV 001 (220 km/h)</div>` : ''}
                   ${seg.lineClass === 'lgv_580' ? `<div style="font-size:10.5px;color:#92400e;margin-top:2px;">580 LGV: any normal (non-maglev) train &gt;320 km/h runs at full speed here</div>` : ''}
                   ${isMgv ? `<div style="font-size:10.5px;color:#5b21b6;margin-top:2px;">620 MGV Maglev guideway: Transrapid (431) &amp; L0 Series (603) only</div>` : ''}
                   <div style="display:flex;gap:5px;margin-top:5px;flex-wrap:wrap;">
                     ${
                       isNonElec
                         ? `<button class="btn btn-sm" data-upgrade-track="${seg.id}" data-target-class="classic_160" ${p.cash >= elec160Cost ? '' : 'disabled'}>
                              Upgrade → 160 Elec (${fmtMoneyShort(elec160Cost)})
                            </button>`
                         : ''
                     }
                     ${
                       isNonElec || seg.lineClass === 'classic_160'
                         ? `<button class="btn btn-sm" data-upgrade-track="${seg.id}" data-target-class="intercity_200" ${icUnlocked && p.cash >= icCost ? '' : 'disabled'}>
                              ${icUnlocked ? `Upgrade → 200 IC (${fmtMoneyShort(icCost)})` : '🔒 200 IC (Tech)'}
                            </button>`
                         : ''
                     }
                     ${
                       !isMgv && seg.lineClass !== 'lgv_320' && seg.lineClass !== 'lgv_580'
                         ? `<button class="btn btn-sm btn-primary" data-upgrade-track="${seg.id}" data-target-class="lgv_320" ${lgvUnlocked && p.cash >= lgvCost ? '' : 'disabled'}>
                              ${lgvUnlocked ? `Upgrade → LGV 320 (${fmtMoneyShort(lgvCost)})` : '🔒 LGV 320 (Tech)'}
                            </button>`
                         : ''
                     }
                     ${
                       !isMgv && seg.lineClass !== 'lgv_580'
                         ? `<button class="btn btn-sm" style="${lgv580Unlocked ? 'background:linear-gradient(135deg,#991b1b,#b45309);color:#fff8dc;border-color:#f59e0b;' : ''}" data-upgrade-track="${seg.id}" data-target-class="lgv_580" ${lgv580Unlocked && p.cash >= lgv580Cost ? '' : 'disabled'}>
                              ${lgv580Unlocked ? `Upgrade → 580 LGV (${fmtMoneyShort(lgv580Cost)})` : '🔒 580 LGV (Tech)'}
                            </button>`
                         : ''
                     }
                     ${
                       !isMgv
                         ? `<button class="btn btn-sm" style="${mgv620Unlocked ? 'background:linear-gradient(135deg,#5b21b6,#7c3aed);color:#ffffff;border-color:#c4b5fd;' : ''}" data-upgrade-track="${seg.id}" data-target-class="mgv_620" ${mgv620Unlocked && p.cash >= mgvCost ? '' : 'disabled'}>
                              ${mgv620Unlocked ? `Upgrade → 620 MGV (${fmtMoneyShort(mgvCost)})` : '🔒 620 MGV (Tech)'}
                            </button>`
                         : `<span style="font-size:11px;color:#5b21b6;font-weight:700;">★ Max 620 MGV Maglev Guideway</span>`
                     }
                   </div>
                   ${
                     (isNonElec || seg.lineClass === 'classic_160') && icProg
                       ? this.renderLockProgressHtml(
                           `200 IC: ${icProg.techName}`,
                           `${icProg.missingPrereqs.length > 0 ? `First: ${icProg.missingPrereqs.join(', ')} · ` : ''}${icProg.rpHave}/${icProg.rpTotal} RP · ${fmtMoneyShort(icProg.cashHave)}/${fmtMoneyShort(icProg.cashTotal)}`,
                           icProg.pct,
                           true,
                           'intercity_200_upgrade'
                         )
                       : ''
                   }
                   ${
                     !isMgv && seg.lineClass !== 'lgv_320' && seg.lineClass !== 'lgv_580' && lgvProg
                       ? this.renderLockProgressHtml(
                           `LGV 320: ${lgvProg.techName}`,
                           `${lgvProg.missingPrereqs.length > 0 ? `First: ${lgvProg.missingPrereqs.join(', ')} · ` : ''}${lgvProg.rpHave}/${lgvProg.rpTotal} RP · ${fmtMoneyShort(lgvProg.cashHave)}/${fmtMoneyShort(lgvProg.cashTotal)}`,
                           lgvProg.pct,
                           true,
                           'lgv_320_infrastructure'
                         )
                       : ''
                   }
                   ${
                     !isMgv && seg.lineClass !== 'lgv_580' && lgv580Prog
                       ? this.renderLockProgressHtml(
                           `580 LGV: ${lgv580Prog.techName}`,
                           `${lgv580Prog.missingPrereqs.length > 0 ? `First: ${lgv580Prog.missingPrereqs.join(', ')} · ` : ''}${lgv580Prog.rpHave}/${lgv580Prog.rpTotal} RP · ${fmtMoneyShort(lgv580Prog.cashHave)}/${fmtMoneyShort(lgv580Prog.cashTotal)}`,
                           lgv580Prog.pct,
                           true,
                           'catenary_31kv_v150'
                         )
                       : ''
                   }
                   ${
                     !isMgv && mgvProg
                       ? this.renderLockProgressHtml(
                           `620 MGV: ${mgvProg.techName}`,
                           `${mgvProg.missingPrereqs.length > 0 ? `First: ${mgvProg.missingPrereqs.join(', ')} · ` : ''}${mgvProg.rpHave}/${mgvProg.rpTotal} RP · ${fmtMoneyShort(mgvProg.cashHave)}/${fmtMoneyShort(mgvProg.cashTotal)}`,
                           mgvProg.pct,
                           true,
                           'maglev_620_guideway'
                         )
                       : ''
                   }
                 </div>
               `;
             })
             .join('')}
         </div>`
      : '';

    const regionUnlocked = this.engine.isRegionUnlocked(state, 'player', city.continent);
    const regionUnlockHtml = !regionUnlocked
      ? this.renderRegionUnlockCard(state, city.continent, false)
      : '';
    const regionObj = this.config.world.continents.find((c) => c.id === city.continent);

    return `
      <div class="card">
        <h4>
          <span>${esc(city.name)}</span>
          <span class="badge ${regionUnlocked ? 'era' : 'warn'}">${esc(regionObj?.name ?? city.country)}</span>
        </h4>
        <div class="meta-line">
          <span>Pop: <strong>${city.population.toFixed(2)}M</strong></span>
          <span>Prosperity: <strong>${Math.round(city.prosperity * 100)}%</strong></span>
          <span>${city.lat.toFixed(2)}°N, ${city.lon.toFixed(2)}°E</span>
          ${city.coastal ? `<span>Coastal</span>` : ''}
        </div>
        ${cs && cs.festivalBoost > 1.2 ? `<div style="margin-top:6px;"><span class="badge warn">Festival Active: ×${cs.festivalBoost.toFixed(1)} Demand!</span></div>` : ''}
      </div>
      ${regionUnlockHtml}
      ${this.renderCityStationsSection(state, city.id, regionUnlocked, totalWait, st ? (nextSpec ?? null) : null)}
      ${tracksHtml}
      ${
        waiting.length > 0
          ? `<div class="card">
               <h4>Waiting Destinations</h4>
               ${waiting
                 .slice(0, 8)
                 .map(
                   (w) =>
                     `<div class="card-row" style="font-size:12px;padding:3px 0;border-bottom:1px solid rgba(0,0,0,0.06);">
                        <span>→ ${esc(getCityById(this.config, w.destinationId)?.name ?? w.destinationId)}</span>
                        <strong>${Math.round(w.count)} pax</strong>
                      </div>`
                 )
                 .join('')}
             </div>`
          : ''
      }
    `;
  }

  private renderCityStationsSection(
    state: GameState,
    cityId: string,
    regionUnlocked: boolean,
    totalWait: number,
    _legacyNextSpec: GameConfigBundle['balance']['stationLevels'][number] | null
  ): string {
    void _legacyNextSpec;
    const city = getCityById(this.config, cityId);
    const regionObj = city ? this.config.world.continents.find((c) => c.id === city.continent) : undefined;
    const p = state.companies.player;
    const allInCity = this.engine.getStationsInCity(state, cityId);
    const playerStations = allInCity.filter((s) => s.companyId === 'player');
    const maxPerCity = this.config.balance.stationOps.maxStationsPerCityPerCompany;
    const extraMin = this.config.balance.stationOps.terminusReverseExtraMinutes;

    // Sort player stations first so player manages their hubs effortlessly
    const ordered = [...allInCity].sort((a, b) => {
      if (a.companyId === 'player' && b.companyId !== 'player') return -1;
      if (a.companyId !== 'player' && b.companyId === 'player') return 1;
      return b.level - a.level;
    });

    const activeSt: DetailedStation | undefined =
      ordered.find((s) => s.id === this.selectedStationId) ??
      playerStations[0] ??
      ordered[0];

    if (activeSt && this.selectedStationId !== activeSt.id) {
      this.selectedStationId = activeSt.id;
    }

    const canBuildMore = regionUnlocked && playerStations.length < maxPerCity;
    const newThroughCost = this.engine.getNewStationCost(state, 'player', cityId, 'through');
    const newTermCost = this.engine.getNewStationCost(state, 'player', cityId, 'terminus');
    const buildCost = this.newStationType === 'terminus' ? newTermCost : newThroughCost;

    const switcherHtml = `
      <div class="card">
        <h4>
          <span>Stations in ${esc(city?.name ?? cityId)} (${playerStations.length}/${maxPerCity} yours)</span>
          ${
            canBuildMore
              ? `<button class="btn btn-sm ${this.showBuildStationForm ? '' : 'btn-primary'}" id="toggle-build-station-btn">
                   ${this.showBuildStationForm ? 'Cancel' : '+ Build Station'}
                 </button>`
              : regionUnlocked
              ? `<span class="badge warn">Max ${maxPerCity}</span>`
              : `<span class="badge warn">Locked</span>`
          }
        </h4>
        ${
          ordered.length > 0
            ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">
                 ${ordered
                   .map((s) => {
                     const isSel = activeSt?.id === s.id;
                     const isMine = s.companyId === 'player';
                     const glyph = s.stationType === 'terminus' ? '⇥' : '⇄';
                     const compTag = isMine ? '' : ` · ${esc(getRivalConfig(this.config, s.companyId)?.shortName ?? s.companyId)}`;
                     return `<button class="btn btn-sm ${isSel ? 'btn-primary' : ''}" data-select-station="${s.id}" style="${!isMine && !isSel ? 'opacity:0.85;' : ''}">
                               ${esc(s.name)} (Lv.${s.level} · ${s.platforms}P ${glyph}${compTag})
                             </button>`;
                   })
                   .join('')}
               </div>`
            : regionUnlocked
            ? `<div style="font-size:12px;color:var(--ink-muted);margin:4px 0 8px;">No station here yet. Build a track to ${esc(city?.name ?? cityId)} or open a station above!</div>
               <button class="btn btn-sm btn-primary" id="city-build-from-btn">${getUiIconSvg('track')} Connect City</button>`
            : `<div style="font-size:12px;color:var(--ink-muted);">Unlock <strong>${esc(regionObj?.name ?? city?.continent ?? '')}</strong> above to build stations or tracks in ${esc(city?.name ?? cityId)}.</div>`
        }
        ${
          this.showBuildStationForm && canBuildMore
            ? `<div style="margin-top:9px;padding-top:9px;border-top:1px dashed var(--border);">
                 <div style="font-size:11.5px;font-weight:700;margin-bottom:5px;">New Station in ${esc(city?.name ?? cityId)}</div>
                 <input class="text-input" id="new-station-name" placeholder="Station name (optional)" value="${esc(this.newStationName)}" style="width:100%;padding:5px 9px;font-size:12px;margin-bottom:6px;" />
                 <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px;">
                   <button class="btn btn-sm ${this.newStationType === 'through' ? 'btn-primary' : ''}" data-new-stype="through">
                     ⇄ Through (${fmtMoneyShort(newThroughCost)})
                   </button>
                   <button class="btn btn-sm ${this.newStationType === 'terminus' ? 'btn-primary' : ''}" data-new-stype="terminus">
                     ⇥ Terminus (${fmtMoneyShort(newTermCost)})
                   </button>
                 </div>
                 <div style="font-size:10.5px;color:var(--ink-muted);margin-bottom:6px;">
                   ${this.newStationType === 'terminus'
                     ? `Terminus: dead-end bays, 10% cheaper to build, trains reverse (+${extraMin.toFixed(1)} game min/stop).`
                     : `Through: double-ended tracks, trains continue smoothly without reversal delay.`}
                 </div>
                 <button class="btn btn-sm btn-primary" id="confirm-build-station-btn" ${p.cash >= buildCost ? '' : 'disabled'}>
                   Build ${this.newStationType === 'terminus' ? 'Terminus' : 'Through'} (${fmtMoney(buildCost)})
                 </button>
               </div>`
            : ''
        }
      </div>
    `;

    if (!activeSt) return switcherHtml;

    const isMine = activeSt.companyId === 'player';
    const curSpec = this.config.balance.stationLevels.find((s) => s.level === activeSt.level) ?? this.config.balance.stationLevels[0];
    const nextSpec = this.config.balance.stationLevels.find((s) => s.level === activeSt.level + 1) ?? null;
    const otherType: StationType = activeSt.stationType === 'terminus' ? 'through' : 'terminus';
    const typeChangeCost = isMine ? this.engine.getStationTypeChangeCost(state, 'player', activeSt.id, otherType) : 0;
    const isRelocating = this.relocatingStationId === activeSt.id;
    const maxR = this.config.balance.stationOps.maxOffsetRadius;
    const prevOff = isRelocating && this.relocatePreviewOffset
      ? this.relocatePreviewOffset
      : { x: activeSt.offsetX, y: activeSt.offsetY };
    const relocQuote = isRelocating
      ? this.engine.getStationRelocateQuote(state, 'player', activeSt.id, prevOff.x, prevOff.y)
      : null;

    const demandPct = Math.round((curSpec?.demandBonus ?? 0) * 100);
    const compName = state.companies[activeSt.companyId]?.name ?? activeSt.companyId;
    const typeBadge = activeSt.stationType === 'terminus' ? '⇥ Terminus' : '⇄ Through';

    const detailCardHtml = `
      <div class="card">
        <h4>
          <span>${esc(activeSt.name)}</span>
          <span class="badge ${isMine ? 'good' : 'warn'}">${isMine ? `Lv.${activeSt.level} · ${esc(curSpec.name)}` : esc(compName)}</span>
        </h4>
        <div class="telemetry-grid" style="margin-top:4px;gap:5px;">
          <div class="telemetry-box" style="padding:5px 8px;">
            <div class="t-label">Type</div>
            <div class="t-val" style="font-size:12.5px;">${typeBadge}</div>
            <div class="t-sub">${activeSt.stationType === 'terminus' ? `Reverse +${extraMin.toFixed(1)} min` : 'Trains continue'}</div>
          </div>
          <div class="telemetry-box" style="padding:5px 8px;">
            <div class="t-label">Platforms</div>
            <div class="t-val" style="font-size:12.5px;">${activeSt.platforms} platforms</div>
            <div class="t-sub">Level ${activeSt.level} / 5</div>
          </div>
          <div class="telemetry-box" style="padding:5px 8px;">
            <div class="t-label">Capacity &amp; Demand</div>
            <div class="t-val" style="font-size:12.5px;">${curSpec.capacity} pax</div>
            <div class="t-sub">Waiting: ${totalWait} · +${demandPct}% pax</div>
          </div>
          <div class="telemetry-box" style="padding:5px 8px;">
            <div class="t-label">Rent / Running Cost</div>
            <div class="t-val" style="font-size:12.5px;">+${fmtMoneyShort(curSpec.monthlyRent)} / -${fmtMoneyShort(curSpec.monthlyUpkeep)}</div>
            <div class="t-sub">Per 3h · Board ${curSpec.boardingRate}/s</div>
          </div>
        </div>
        ${
          isMine
            ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;">
                 ${
                   nextSpec
                     ? `<button class="btn btn-sm btn-primary" id="station-upgrade-btn" data-station-id="${activeSt.id}" ${p.cash < nextSpec.upgradeCost ? 'disabled' : ''}>
                          Upgrade Lv.${nextSpec.level} → ${nextSpec.platforms}P (${fmtMoneyShort(nextSpec.upgradeCost)})
                        </button>`
                     : `<span class="badge good">Max Level (12P)</span>`
                 }
                 <button class="btn btn-sm" id="station-switch-type-btn" data-station-id="${activeSt.id}" data-target-type="${otherType}">
                   Switch to ${otherType === 'terminus' ? 'Terminus ⇥' : 'Through ⇄'} (${fmtMoneyShort(typeChangeCost)})
                 </button>
                 <button class="btn btn-sm ${isRelocating ? 'btn-danger' : ''}" id="station-relocate-toggle-btn" data-station-id="${activeSt.id}">
                   ${isRelocating ? 'Cancel Move' : 'Relocate'}
                 </button>
                 <button class="btn btn-sm" id="city-build-from-btn">${getUiIconSvg('track')} Build Line</button>
               </div>
               ${
                 nextSpec
                   ? `<div style="font-size:10.5px;color:var(--ink-muted);margin-top:5px;">
                        Next Lv.${nextSpec.level} (${esc(nextSpec.name)}): <strong>${nextSpec.platforms}P</strong>, ${nextSpec.capacity} pax cap, +${Math.round(nextSpec.demandBonus * 100)}% passengers, running cost ${fmtMoneyShort(nextSpec.monthlyUpkeep)}/3h.
                      </div>`
                   : ''
               }
               ${
                 isRelocating
                   ? `<div style="margin-top:8px;padding:8px 10px;background:#eef9f3;border:1px solid #10b981;border-radius:10px;">
                        <div style="font-size:11.5px;font-weight:700;color:#065f46;margin-bottom:4px;">Relocate ${esc(activeSt.name)} — Tap inside green ring on map or nudge:</div>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px;">
                          <button class="btn btn-sm" data-reloc-nudge="-8,0">← W</button>
                          <button class="btn btn-sm" data-reloc-nudge="8,0">E →</button>
                          <button class="btn btn-sm" data-reloc-nudge="0,-8">↑ N</button>
                          <button class="btn btn-sm" data-reloc-nudge="0,8">S ↓</button>
                          <span style="font-size:10.5px;color:#065f46;align-self:center;margin-left:4px;">Offset: (${prevOff.x.toFixed(0)}, ${prevOff.y.toFixed(0)}) / max ${maxR}</span>
                        </div>
                        ${
                          relocQuote && relocQuote.ok
                            ? `<div style="font-size:11px;margin-bottom:6px;color:#0f2e22;">
                                 Base ${fmtMoneyShort(relocQuote.baseCost)} + Lv.${activeSt.level} ${fmtMoneyShort(relocQuote.levelCost)} + Dist ${fmtMoneyShort(relocQuote.distanceCost)} + ${relocQuote.trackCount} track${relocQuote.trackCount === 1 ? '' : 's'} ${fmtMoneyShort(relocQuote.reconnectCost)} = <strong>${fmtMoney(relocQuote.totalCost)}</strong>
                               </div>
                               <button class="btn btn-sm btn-primary" id="station-relocate-review-btn">
                                 Review &amp; Confirm Move (${fmtMoneyShort(relocQuote.totalCost)})
                               </button>`
                            : `<div style="font-size:11px;color:#7c4a12;">Tap a new spot inside the green circle on the map (or click N/S/E/W) to see total relocation cost.</div>`
                        }
                      </div>`
                   : ''
               }`
            : `<div style="font-size:11px;color:var(--ink-muted);margin-top:6px;">Operated by ${esc(compName)} (read-only view).</div>`
        }
      </div>
    `;

    // Routes card for the selected station (add, move to sibling station, or remove safely!)
    const routeEntries = this.engine.getRoutesAtStation(state, activeSt.id);
    const siblingStations = playerStations.filter((s) => s.id !== activeSt.id);
    const eligibleToAdd = isMine
      ? state.routes.filter((rt) => {
          if (rt.companyId !== 'player') return false;
          const alreadyHere = (rt.stationIds ?? []).includes(activeSt.id);
          if (alreadyHere) return false;
          // Either stops at a different station in this city (move!) OR touches a city with a track to this city (extend!)
          if (rt.cityIds.includes(cityId)) return true;
          const first = rt.cityIds[0];
          const last = rt.cityIds[rt.cityIds.length - 1];
          return Boolean(getTrackBetween(state, 'player', cityId, first) || getTrackBetween(state, 'player', last, cityId));
        })
      : [];

    const routesHtml = `
      <div class="card">
        <h4>
          <span>Routes at ${esc(activeSt.name)} (${routeEntries.length})</span>
        </h4>
        ${
          routeEntries.length === 0
            ? `<div style="font-size:11.5px;color:var(--ink-muted);">No routes stop at this station yet.</div>`
            : routeEntries
                .map(({ route, stopIndices }) => {
                  const trainCount = state.trains.filter((t) => t.routeId === route.id && t.companyId === route.companyId).length;
                  const stopsText = route.cityIds.map((cid) => getCityById(this.config, cid)?.name ?? cid).join(' ↔ ');
                  const stopIdx = stopIndices[0];
                  return `
                    <div style="padding:6px 0;border-bottom:1px solid var(--border);">
                      <div class="card-row">
                        <span style="font-size:12px;"><strong>${esc(route.name)}</strong></span>
                        <span class="badge ${route.active ? 'good' : 'warn'}">${trainCount} ${trainCount === 1 ? 'train' : 'trains'}</span>
                      </div>
                      <div style="font-size:10.5px;color:var(--ink-muted);margin:2px 0 4px;">${esc(stopsText)}</div>
                      ${
                        isMine
                          ? `<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                               ${
                                 siblingStations.length > 0
                                   ? `<select class="text-input" data-move-select="${route.id}|${stopIdx}" style="font-size:11px;padding:3px 6px;">
                                        ${siblingStations.map((sib) => `<option value="${sib.id}">→ ${esc(sib.name)}</option>`).join('')}
                                      </select>
                                      <button class="btn btn-sm" data-move-route="${route.id}" data-stop-idx="${stopIdx}">Move</button>`
                                   : ''
                               }
                               <button class="btn btn-sm btn-danger" data-remove-route-station="${activeSt.id}" data-route-id="${route.id}">Remove</button>
                             </div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')
        }
        ${
          isMine && eligibleToAdd.length > 0
            ? `<div style="display:flex;gap:5px;align-items:center;margin-top:8px;flex-wrap:wrap;">
                 <select class="text-input" id="add-route-station-select" style="flex:1;min-width:140px;font-size:11.5px;padding:4px 6px;">
                   ${eligibleToAdd
                     .map((rt) => {
                       const tag = rt.cityIds.includes(cityId) ? ' (move here)' : ' (extend)';
                       return `<option value="${rt.id}">${esc(rt.name)}${tag}</option>`;
                     })
                     .join('')}
                 </select>
                 <button class="btn btn-sm btn-primary" id="add-route-station-btn" data-station-id="${activeSt.id}">+ Add Route</button>
               </div>`
            : ''
        }
      </div>
    `;

    return switcherHtml + detailCardHtml + routesHtml;
  }

  private renderTrainDetailPanel(state: GameState): string {
    const tr = state.trains.find((t) => t.id === this.selectedTrainId);
    if (!tr) return `<div class="card">Train not found.</div>`;
    const model = getTrainConfig(this.config, tr.modelId);
    const isPlayer = tr.companyId === 'player';
    const companyName = state.companies[tr.companyId].name;
    const repairCost = tr.brokenDown ? 3500 : Math.round((100 - tr.condition) * 45);
    const nextStopName = tr.routeId ? (getCityById(this.config, tr.targetCityId)?.name ?? tr.targetCityId) : 'Depot';

    return `
      <div class="card">
        <div style="display:flex;gap:12px;align-items:center;">
          <div class="train-art">${model ? getTrainSvg(model.silhouette, model.colorAccent, 84, model.liverySecondary, model.liveryStripe) : ''}</div>
          <div style="flex:1;min-width:0;">
            <h4>
              <span>${esc(model?.name ?? tr.name)}</span>
              <span class="badge era">T${model?.era ?? 1}</span>
            </h4>
            <div style="font-size:11.5px;color:var(--ink-muted);">${esc(companyName)} · ${esc(model?.manufacturer ?? '')}</div>
            <div style="font-size:11px;color:var(--ink-muted);" id="re-tr-cond">Condition: ${Math.round(tr.condition)}%</div>
          </div>
        </div>

        ${model ? `<div class="consist-strip">${getTrainConsistSvg(model)}</div>` : ''}

        <div class="telemetry-grid">
          <div class="telemetry-box">
            <div class="t-label">Live Speed</div>
            <div class="t-val" id="re-tr-speed">${Math.round(tr.speedKmh)} km/h</div>
            <div class="t-sub" id="re-tr-limit">Line limit: ${Math.round(tr.lineSpeedLimitKmh)} km/h · Cap: ${Math.round(tr.targetSpeedKmh)} km/h</div>
          </div>
          <div class="telemetry-box">
            <div class="t-label">Status</div>
            <div class="t-val" id="re-tr-phase">${esc(tr.reversingAtStationId ? 'Reversing (Terminus)' : (PHASE_LABELS[tr.motionPhase] ?? tr.motionPhase))}</div>
            <div class="t-sub">Top speed: ${model?.speedKmh ?? 0} km/h</div>
          </div>
          <div class="telemetry-box">
            <div class="t-label">Passengers</div>
            <div class="t-val" id="re-tr-pax">${tr.passengerCount} / ${model?.capacity ?? 0}</div>
            <div class="t-sub">${model?.doubleDeck ? 'Double-deck cars' : 'Single-deck cars'}</div>
          </div>
          <div class="telemetry-box">
            <div class="t-label">Next Stop</div>
            <div class="t-val" id="re-tr-next">${esc(nextStopName)}</div>
            <div class="t-sub" id="re-tr-eta">${tr.routeId ? `${tr.distanceRemainingKm.toFixed(1)} km · ETA ${fmtEta(tr.etaGameMinutes)}` : 'Assign a route to dispatch'}</div>
          </div>
        </div>

        ${
          model
            ? `<div class="meta-line" style="margin-top:9px;">
                 <span>${model.cars} ${model.cars === 1 ? 'car' : 'cars'}</span>
                 <span>${model.lengthMeters} m</span>
                 <span>${(model.powerKw / 1000).toFixed(1)} MW</span>
                 <span>${model.massTonnes} t</span>
                 <span>Accel ${model.accelMs2.toFixed(2)} m/s²</span>
                 <span>Brake ${model.brakeMs2.toFixed(2)} m/s²</span>
                 <span>${esc(model.powerType === 'turbine' ? 'gas turbine' : model.powerType)}</span>
                 <span>${
                   model.powerType === 'maglev'
                     ? '620 MGV guideway ONLY'
                     : model.powerType === 'electric'
                     ? 'Electrified 160+ rail only'
                     : 'All conventional rail (120+)'
                 }</span>
                 ${model.maxSpeedOnNonElecKmh ? `<span style="color:#b45309;font-weight:700;">Non-elec cap: ${model.maxSpeedOnNonElecKmh} km/h</span>` : ''}
                 ${
                   model.powerType === 'maglev'
                     ? `<span style="color:#5b21b6;font-weight:700;">Maglev (${model.speedKmh} km/h on 620 MGV)</span>`
                     : model.speedKmh > 320
                     ? `<span style="color:#92400e;font-weight:700;">580 LGV required &gt;320 km/h (full ${model.speedKmh} km/h)</span>`
                     : ''
                 }
               </div>
               <div style="font-size:10px;color:var(--ink-muted);margin-top:6px;line-height:1.35;">${this.formatSourceNoteHtml(model.sourceNote)}</div>`
            : ''
        }

        ${
          tr.brokenDown
            ? `<div style="margin-top:8px;color:var(--bad);font-weight:700;">Broken down — repairing (${Math.round(tr.repairProgress * 100)}%)</div>`
            : ''
        }
        ${
          isPlayer && repairCost > 0
            ? `<div style="margin-top:8px;">
                 <button class="btn btn-sm btn-primary" data-repair-train="${tr.id}">Rush Repair (${fmtMoneyShort(repairCost)})</button>
               </div>`
            : ''
        }
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // Event Binding
  // -------------------------------------------------------------------------

  private bindHudEvents(state: GameState, settings: GameSettings): void {
    const on = (sel: string, ev: string, fn: (el: HTMLElement, e: Event) => void) => {
      this.hudContainer.querySelectorAll(sel).forEach((el) => {
        el.addEventListener(ev, (e) => {
          fn(el as HTMLElement, e);
          if (ev === 'click' && (el as HTMLElement).tagName === 'BUTTON') {
            (el as HTMLElement).blur();
          }
        });
      });
    };

    on('[data-speed]', 'click', (el) => {
      this.cb.onReplayAudioClick();
      this.cb.onSetSpeed(Number(el.getAttribute('data-speed')) as SpeedMultiplier);
    });
    on('#hud-mute-btn', 'click', () => {
      this.cb.onUpdateSettings({ muted: !settings.muted });
    });
    on('#hud-menu-btn', 'click', () => {
      this.cb.onReplayAudioClick();
      this.openDrawer('settings');
      this.forceRefresh(state, settings);
    });
    on('#zoom-in-btn', 'click', () => this.cb.onZoom(1.25));
    on('#zoom-out-btn', 'click', () => this.cb.onZoom(0.8));
    on('#zoom-fit-btn', 'click', () => this.cb.onFitWorld());
    on('#map-filter-btn', 'click', () => {
      this.filterOpen = !this.filterOpen;
      this.cb.onReplayAudioClick();
      this.forceRefresh(state, settings);
    });
    on('#filter-all-btn', 'click', () => {
      this.cb.onReplayAudioClick();
      this.cb.onUpdateSettings({
        visibleCompanies: { player: true, ironclad: true, atlas: true, emerald: true },
      });
    });
    on('[data-filter-co]', 'change', (el) => {
      const cid = el.getAttribute('data-filter-co') as CompanyId;
      const checked = (el as HTMLInputElement).checked;
      const prev = settings.visibleCompanies ?? {
        player: true,
        ironclad: true,
        atlas: true,
        emerald: true,
      };
      this.cb.onUpdateSettings({
        visibleCompanies: { ...prev, [cid]: checked },
      });
    });
    on('#build-cancel-btn', 'click', () => this.cb.onCancelBuild());
    on('[data-lclass]', 'click', (el) => {
      if ((el as HTMLButtonElement).disabled) return;
      this.buildLineClass = el.getAttribute('data-lclass') as LineClass;
      this.cb.onReplayAudioClick();
      this.forceRefresh(state, settings);
    });
    on('#tut-skip-btn', 'click', () => {
      state.tutorialStep = -1;
      this.forceRefresh(state, settings);
    });
    on('#event-pill-btn', 'click', () => {
      this.activeDrawer = 'world';
      this.worldSubTab = 'events';
      this.forceRefresh(state, settings);
    });

    on('[data-dock]', 'click', (el) => {
      this.cb.onReplayAudioClick();
      const target = el.getAttribute('data-dock');
      if (target === 'build') {
        this.cb.onToggleBuildMode();
      } else {
        this.openDrawer(target as DrawerTab);
      }
      this.forceRefresh(state, settings);
    });

    on('#drawer-close-btn', 'click', () => {
      this.activeDrawer = null;
      this.hoveredCityId = null;
      this.forceRefresh(state, settings);
    });

    // Trains panel
    on('[data-ttab]', 'click', (el) => {
      this.trainsSubTab = el.getAttribute('data-ttab') as 'fleet' | 'buy' | 'routes';
      this.forceRefresh(state, settings);
    });
    on('[data-inspect-train]', 'click', (el) => {
      this.openTrain(el.getAttribute('data-inspect-train')!);
      this.forceRefresh(state, settings);
    });
    on('[data-buy-train]', 'click', (el) => {
      const modelId = el.getAttribute('data-buy-train')!;
      const connected = getCompanyConnectedCities(state, 'player');
      const res = this.engine.buyTrain(state, 'player', modelId, connected[0] ?? '');
      if (res.ok) this.cb.onFlushAutosave();
      this.cb.onShowToast(res.ok ? 'Trainset delivered to depot!' : (res.reason ?? 'Cannot buy train'), res.ok ? 'good' : 'bad');
      this.forceRefresh(state, settings);
    });
    on('[data-sell-train]', 'click', (el) => {
      const res = this.engine.sellTrain(state, 'player', el.getAttribute('data-sell-train')!);
      if (!res.ok) this.cb.onShowToast(res.reason ?? 'Error', 'bad');
      else this.cb.onFlushAutosave();
      this.forceRefresh(state, settings);
    });
    on('[data-repair-train]', 'click', (el) => {
      const res = this.engine.repairTrain(state, 'player', el.getAttribute('data-repair-train')!);
      this.cb.onShowToast(res.ok ? 'Trainset repaired!' : (res.reason ?? 'Error'), res.ok ? 'good' : 'bad');
      this.forceRefresh(state, settings);
    });
    on('[data-assign-train]', 'change', (el) => {
      const tid = el.getAttribute('data-assign-train')!;
      const val = (el as HTMLSelectElement).value || null;
      const res = this.engine.assignTrainToRoute(state, 'player', tid, val);
      if (res.ok) this.cb.onFlushAutosave();
      this.cb.onShowToast(res.ok ? (val ? 'Train dispatched!' : 'Train parked in depot') : (res.reason ?? 'Error'), res.ok ? 'good' : 'bad');
      this.forceRefresh(state, settings);
    });

    // Routes builder
    on('[data-add-stop]', 'click', (el) => {
      this.routeStops.push(el.getAttribute('data-add-stop')!);
      this.forceRefresh(state, settings);
    });
    on('#route-clear-btn', 'click', () => {
      this.routeStops = [];
      this.forceRefresh(state, settings);
    });
    on('#route-fare-slider', 'input', (el) => {
      this.routeFare = Number((el as HTMLInputElement).value);
    });
    on('#route-name-input', 'input', (el) => {
      this.routeName = (el as HTMLInputElement).value;
    });
    on('#route-create-btn', 'click', () => {
      const autoName =
        this.routeName.trim() ||
        this.routeStops.map((id) => getCityById(this.config, id)?.name.slice(0, 3) ?? id).join('-');
      const res = this.engine.createRoute(state, 'player', this.routeStops, autoName, this.routeFare);
      if (res.ok) {
        const createdStops = [...this.routeStops];
        this.routeStops = [];
        this.routeName = '';
        const idleTrains = state.trains.filter((t) => t.companyId === 'player' && !t.routeId);
        const compatibleIdle = idleTrains.find(
          (t) =>
            this.engine.checkTrainRouteCompatibility(state, 'player', t.modelId, createdStops, false).ok
        );
        if (compatibleIdle && res.id) {
          const aRes = this.engine.assignTrainToRoute(state, 'player', compatibleIdle.id, res.id);
          if (aRes.ok) {
            this.cb.onShowToast(`Service "${autoName}" created & ${compatibleIdle.name} dispatched!`, 'good');
          } else {
            this.cb.onShowToast(`Service "${autoName}" created. ${aRes.reason ?? ''}`, 'warn');
          }
        } else if (idleTrains.length > 0) {
          const compat = this.engine.checkTrainRouteCompatibility(
            state,
            'player',
            idleTrains[0].modelId,
            createdStops,
            false
          );
          this.cb.onShowToast(
            `Service "${autoName}" created. ${compat.reason ?? 'Assign a compatible train in Fleet.'}`,
            'warn'
          );
        } else {
          this.cb.onShowToast(`Service "${autoName}" created! Assign a train in Fleet.`, 'good');
        }
        this.cb.onFlushAutosave();
      } else {
        this.cb.onShowToast(res.reason ?? 'Could not create route', 'bad');
      }
      this.forceRefresh(state, settings);
    });
    on('[data-route-fare]', 'change', (el) => {
      this.engine.updateRouteFare(state, 'player', el.getAttribute('data-route-fare')!, Number((el as HTMLInputElement).value));
      this.forceRefresh(state, settings);
    });
    on('[data-toggle-route]', 'click', (el) => {
      this.engine.toggleRouteActive(state, 'player', el.getAttribute('data-toggle-route')!);
      this.forceRefresh(state, settings);
    });
    on('[data-delete-route]', 'click', (el) => {
      this.engine.deleteRoute(state, 'player', el.getAttribute('data-delete-route')!);
      this.forceRefresh(state, settings);
    });

    // Market
    on('#market-autobuy', 'change', (el) => {
      state.companies.player.autoBuyShortage = (el as HTMLInputElement).checked;
      this.cb.onShowToast(state.companies.player.autoBuyShortage ? 'Auto-buy enabled' : 'Auto-buy disabled', 'info');
    });
    on('[data-buy-mat]', 'click', (el) => {
      const m = el.getAttribute('data-buy-mat') as MaterialId;
      const qty = Number(el.getAttribute('data-qty'));
      const res = this.engine.buyMaterial(state, 'player', m, qty);
      if (!res.ok) this.cb.onShowToast(res.reason ?? 'Buy failed', 'bad');
      this.forceRefresh(state, settings);
    });
    on('[data-sell-mat]', 'click', (el) => {
      const m = el.getAttribute('data-sell-mat') as MaterialId;
      const qty = Number(el.getAttribute('data-qty'));
      const res = this.engine.sellMaterial(state, 'player', m, qty);
      if (!res.ok) this.cb.onShowToast(res.reason ?? 'Sell failed', 'bad');
      this.forceRefresh(state, settings);
    });

    // Research
    on('[data-goto-tech]', 'click', () => {
      this.researchBranch = 'all';
      this.activeDrawer = 'research';
      this.forceRefresh(state, settings);
    });
    on('[data-rbranch]', 'click', (el) => {
      this.researchBranch = el.getAttribute('data-rbranch') as ResearchBranch | 'all';
      this.forceRefresh(state, settings);
    });
    on('[data-research]', 'click', (el) => {
      const res = this.engine.researchTech(state, 'player', el.getAttribute('data-research')!);
      this.cb.onShowToast(res.ok ? 'Technology unlocked!' : (res.reason ?? 'Cannot research'), res.ok ? 'good' : 'bad');
      this.forceRefresh(state, settings);
    });

    // Finance
    on('#bailout-btn', 'click', () => {
      const res = this.engine.triggerBailout(state, 'player');
      this.cb.onShowToast(res.ok ? 'Restructuring approved!' : (res.reason ?? 'Unavailable'), res.ok ? 'warn' : 'bad');
      this.forceRefresh(state, settings);
    });
    on('#fin-maint-slider', 'change', (el) => {
      state.companies.player.maintenanceBudget = Number((el as HTMLInputElement).value);
      this.forceRefresh(state, settings);
    });
    on('#fin-rd-slider', 'change', (el) => {
      state.companies.player.researchBudget = Number((el as HTMLInputElement).value);
      this.forceRefresh(state, settings);
    });
    on('[data-take-loan]', 'click', (el) => {
      const res = this.engine.takeLoan(state, 'player', el.getAttribute('data-take-loan')!);
      if (!res.ok) this.cb.onShowToast(res.reason ?? 'Error', 'bad');
      this.forceRefresh(state, settings);
    });
    on('[data-repay-loan]', 'click', (el) => {
      const res = this.engine.repayLoan(state, 'player', el.getAttribute('data-repay-loan')!);
      if (!res.ok) this.cb.onShowToast(res.reason ?? 'Error', 'bad');
      this.forceRefresh(state, settings);
    });

    // Staff
    on('[data-hire-staff]', 'click', (el) => {
      const res = this.engine.hireStaff(state, 'player', el.getAttribute('data-hire-staff') as StaffRole);
      if (!res.ok) this.cb.onShowToast(res.reason ?? 'Error', 'bad');
      this.forceRefresh(state, settings);
    });
    on('[data-fire-staff]', 'click', (el) => {
      this.engine.fireStaff(state, 'player', el.getAttribute('data-fire-staff') as StaffRole);
      this.forceRefresh(state, settings);
    });

    // World & International Regions
    on('[data-wtab]', 'click', (el) => {
      this.worldSubTab = el.getAttribute('data-wtab') as 'events' | 'regions' | 'rivals' | 'campaign' | 'achievements';
      this.forceRefresh(state, settings);
    });
    on('[data-unlock-region]', 'click', (el) => {
      const regionId = el.getAttribute('data-unlock-region') as ContinentId;
      const res = this.engine.unlockRegion(state, 'player', regionId);
      const regName = this.config.world.continents.find((c) => c.id === regionId)?.name ?? regionId;
      this.cb.onShowToast(
        res.ok ? `${regName} unlocked! Cross-border lines open.` : (res.reason ?? 'Cannot unlock region'),
        res.ok ? 'good' : 'bad'
      );
      if (res.ok) this.cb.onFlushAutosave();
      this.forceRefresh(state, settings);
    });
    on('[data-focus-city]', 'click', (el) => {
      const cityId = el.getAttribute('data-focus-city')!;
      this.activeDrawer = null;
      this.selectedCityId = cityId;
      this.cb.onFocusCity(cityId);
      this.forceRefresh(state, settings);
    });
    on('[data-build-corridor]', 'click', (el) => {
      const raw = el.getAttribute('data-build-corridor') ?? '';
      const [fromId, toId, cls] = raw.split('|');
      if (fromId && toId && cls) {
        this.cb.onConfirmBuildTrack(fromId, toId, cls as LineClass);
        this.cb.onFocusCity(toId);
        this.forceRefresh(state, settings);
      }
    });

    // Save/Load
    on('[data-save-slot]', 'click', (el) => {
      this.cb.onSaveSlot(Number(el.getAttribute('data-save-slot')));
      this.forceRefresh(state, settings);
    });
    on('[data-load-slot]', 'click', (el) => {
      this.cb.onLoadSlot(Number(el.getAttribute('data-load-slot')));
    });
    on('[data-del-slot]', 'click', (el) => {
      this.cb.onDeleteSlot(Number(el.getAttribute('data-del-slot')));
      this.forceRefresh(state, settings);
    });
    on('#save-export-btn', 'click', () => {
      this.cb.onExportSave();
    });
    on('#save-copy-btn', 'click', () => {
      this.cb.onCopySaveJson();
    });
    on('#save-paste-btn', 'click', () => {
      const ta = this.root.querySelector('#save-paste-input') as HTMLTextAreaElement | null;
      const text = ta?.value?.trim() ?? '';
      if (text) this.cb.onImportSaveText(text);
    });
    on('#save-import-input', 'change', (el) => {
      const input = el as HTMLInputElement;
      const file = input.files?.[0];
      if (file) {
        this.cb.onImportSave(file);
        input.value = '';
      }
    });
    on('#return-title-btn', 'click', () => {
      this.cb.onReturnToTitle();
    });

    // Settings
    on('#set-master', 'input', (el) => this.cb.onUpdateSettings({ masterVolume: Number((el as HTMLInputElement).value) }));
    on('#set-music', 'input', (el) => this.cb.onUpdateSettings({ musicVolume: Number((el as HTMLInputElement).value) }));
    on('#set-sfx', 'input', (el) => this.cb.onUpdateSettings({ sfxVolume: Number((el as HTMLInputElement).value) }));
    on('#set-muted', 'change', (el) => this.cb.onUpdateSettings({ muted: (el as HTMLInputElement).checked }));
    on('#set-cb', 'change', (el) => this.cb.onUpdateSettings({ colorblindSymbols: (el as HTMLInputElement).checked }));
    on('#set-dn', 'change', (el) => this.cb.onUpdateSettings({ dayNightEnabled: (el as HTMLInputElement).checked }));
    on('#set-weather', 'change', (el) => this.cb.onUpdateSettings({ weatherEnabled: (el as HTMLInputElement).checked }));
    on('#set-rm', 'change', (el) => this.cb.onUpdateSettings({ reducedMotion: (el as HTMLInputElement).checked }));
    on('#set-auto', 'change', (el) => this.cb.onUpdateSettings({ autosaveEnabled: (el as HTMLInputElement).checked }));
    on('#set-replay-tut', 'click', () => {
      state.tutorialStep = 0;
      this.activeDrawer = null;
      this.forceRefresh(state, settings);
    });

    // City & detailed station panel bindings
    on('[data-select-station]', 'click', (el) => {
      const sid = el.getAttribute('data-select-station');
      if (!sid) return;
      this.selectedStationId = sid;
      this.relocatingStationId = null;
      this.relocatePreviewOffset = null;
      this.confirmRelocateModal = false;
      this.confirmTypeChange = null;
      this.forceRefresh(state, settings);
    });
    on('#toggle-build-station-btn', 'click', () => {
      this.showBuildStationForm = !this.showBuildStationForm;
      this.newStationName = '';
      this.forceRefresh(state, settings);
    });
    on('#new-station-name', 'input', (el) => {
      this.newStationName = (el as HTMLInputElement).value;
    });
    on('[data-new-stype]', 'click', (el) => {
      const t = el.getAttribute('data-new-stype') as StationType;
      if (t === 'through' || t === 'terminus') {
        this.newStationType = t;
        this.forceRefresh(state, settings);
      }
    });
    on('#confirm-build-station-btn', 'click', () => {
      if (!this.selectedCityId) return;
      const res = this.engine.buildStation(state, 'player', this.selectedCityId, {
        name: this.newStationName.trim() || undefined,
        stationType: this.newStationType,
      });
      if (res.ok && res.id) {
        this.selectedStationId = res.id;
        this.showBuildStationForm = false;
        this.newStationName = '';
        this.cb.onFlushAutosave();
        this.cb.onShowToast('New station opened!', 'good');
      } else {
        this.cb.onShowToast(res.reason ?? 'Could not build station', 'bad');
      }
      this.forceRefresh(state, settings);
    });
    on('#station-upgrade-btn', 'click', (el) => {
      const sid = el.getAttribute('data-station-id');
      if (!sid) return;
      const res = this.engine.upgradeDetailedStation(state, 'player', sid);
      if (res.ok) this.cb.onFlushAutosave();
      this.cb.onShowToast(res.ok ? 'Station upgraded!' : (res.reason ?? 'Cannot upgrade'), res.ok ? 'good' : 'bad');
      this.forceRefresh(state, settings);
    });
    on('#station-switch-type-btn', 'click', (el) => {
      const sid = el.getAttribute('data-station-id');
      const targetType = el.getAttribute('data-target-type') as StationType;
      if (!sid || (targetType !== 'through' && targetType !== 'terminus')) return;
      const st = this.engine.getStationById(state, sid);
      if (!st) return;
      const cost = this.engine.getStationTypeChangeCost(state, 'player', sid, targetType);
      this.confirmTypeChange = { stationId: sid, stationName: st.name, targetType, cost };
      this.forceRefresh(state, settings);
    });
    on('#stype-cancel-btn', 'click', () => {
      this.confirmTypeChange = null;
      this.forceRefresh(state, settings);
    });
    on('#stype-cancel-x', 'click', () => {
      this.confirmTypeChange = null;
      this.forceRefresh(state, settings);
    });
    on('#stype-confirm-btn', 'click', () => {
      const tc = this.confirmTypeChange;
      this.confirmTypeChange = null;
      if (!tc) return;
      const res = this.engine.changeStationType(state, 'player', tc.stationId, tc.targetType);
      if (res.ok) this.cb.onFlushAutosave();
      this.cb.onShowToast(
        res.ok ? `Converted to ${tc.targetType === 'terminus' ? 'Terminus' : 'Through'} station!` : (res.reason ?? 'Cannot convert'),
        res.ok ? 'good' : 'bad'
      );
      this.forceRefresh(state, settings);
    });
    on('#station-relocate-toggle-btn', 'click', (el) => {
      const sid = el.getAttribute('data-station-id');
      if (!sid) return;
      if (this.relocatingStationId === sid) {
        this.relocatingStationId = null;
        this.relocatePreviewOffset = null;
        this.confirmRelocateModal = false;
      } else {
        const st = this.engine.getStationById(state, sid);
        this.relocatingStationId = sid;
        this.relocatePreviewOffset = st ? { x: st.offsetX, y: st.offsetY } : { x: 0, y: 0 };
        this.confirmRelocateModal = false;
      }
      this.forceRefresh(state, settings);
    });
    on('[data-reloc-nudge]', 'click', (el) => {
      if (!this.relocatingStationId) return;
      const raw = el.getAttribute('data-reloc-nudge') ?? '0,0';
      const [dx, dy] = raw.split(',').map(Number);
      const st = this.engine.getStationById(state, this.relocatingStationId);
      const base = this.relocatePreviewOffset ?? { x: st?.offsetX ?? 0, y: st?.offsetY ?? 0 };
      const clamped = clampStationOffset(base.x + dx, base.y + dy, this.config.balance.stationOps.maxOffsetRadius);
      this.relocatePreviewOffset = clamped;
      this.forceRefresh(state, settings);
    });
    on('#station-relocate-review-btn', 'click', () => {
      if (!this.relocatingStationId || !this.relocatePreviewOffset) return;
      this.confirmRelocateModal = true;
      this.forceRefresh(state, settings);
    });
    on('#reloc-modal-cancel-btn', 'click', () => {
      this.confirmRelocateModal = false;
      this.forceRefresh(state, settings);
    });
    on('#reloc-modal-cancel-x', 'click', () => {
      this.confirmRelocateModal = false;
      this.forceRefresh(state, settings);
    });
    on('#reloc-modal-confirm-btn', 'click', () => {
      const sid = this.relocatingStationId;
      const off = this.relocatePreviewOffset;
      this.confirmRelocateModal = false;
      if (!sid || !off) return;
      const res = this.engine.relocateStation(state, 'player', sid, off.x, off.y);
      if (res.ok) {
        this.relocatingStationId = null;
        this.relocatePreviewOffset = null;
        this.cb.onFlushAutosave();
      }
      this.cb.onShowToast(
        res.ok ? 'Station relocated & tracks reconnected!' : (res.reason ?? 'Cannot relocate'),
        res.ok ? 'good' : 'bad'
      );
      this.forceRefresh(state, settings);
    });
    on('[data-move-route]', 'click', (el) => {
      const routeId = el.getAttribute('data-move-route')!;
      const stopIdx = Number(el.getAttribute('data-stop-idx'));
      const sel = this.hudContainer.querySelector(`[data-move-select="${routeId}|${stopIdx}"]`) as HTMLSelectElement | null;
      const targetId = sel?.value;
      if (!targetId) return;
      const res = this.engine.moveRouteToStation(state, 'player', routeId, stopIdx, targetId);
      if (res.ok) {
        this.cb.onFlushAutosave();
        this.cb.onShowToast('Route moved to selected station!', 'good');
      } else {
        this.cb.onShowToast(res.reason ?? 'Could not move route', 'bad');
      }
      this.forceRefresh(state, settings);
    });
    on('[data-remove-route-station]', 'click', (el) => {
      const sid = el.getAttribute('data-remove-route-station')!;
      const routeId = el.getAttribute('data-route-id')!;
      const res = this.engine.removeRouteFromStation(state, 'player', sid, routeId);
      if (res.ok) {
        this.cb.onFlushAutosave();
        this.cb.onShowToast(res.note ?? 'Route removed from station.', 'info');
      } else {
        this.cb.onShowToast(res.reason ?? 'Could not remove route', 'bad');
      }
      this.forceRefresh(state, settings);
    });
    on('#add-route-station-btn', 'click', (el) => {
      const sid = el.getAttribute('data-station-id')!;
      const sel = this.hudContainer.querySelector('#add-route-station-select') as HTMLSelectElement | null;
      const routeId = sel?.value;
      if (!routeId) return;
      const res = this.engine.addRouteToStation(state, 'player', sid, routeId, 'auto');
      if (res.ok) {
        this.cb.onFlushAutosave();
        this.cb.onShowToast('Route added to station!', 'good');
      } else {
        this.cb.onShowToast(res.reason ?? 'Could not add route', 'bad');
      }
      this.forceRefresh(state, settings);
    });
    on('#city-upgrade-btn', 'click', () => {
      if (!this.selectedCityId) return;
      const res = this.engine.upgradeStation(state, 'player', this.selectedCityId);
      if (res.ok) this.cb.onFlushAutosave();
      this.cb.onShowToast(res.ok ? 'Station upgraded!' : (res.reason ?? 'Cannot upgrade'), res.ok ? 'good' : 'bad');
      this.forceRefresh(state, settings);
    });
    on('#city-build-from-btn', 'click', () => {
      if (!this.selectedCityId) return;
      this.cb.onToggleBuildMode(this.selectedCityId);
      this.forceRefresh(state, settings);
    });
    on('[data-upgrade-track]', 'click', (el) => {
      const trackId = el.getAttribute('data-upgrade-track')!;
      const targetClass = el.getAttribute('data-target-class') as LineClass;
      if (targetClass === 'mgv_620') {
        const seg = state.tracks.find((t) => t.id === trackId && t.companyId === 'player');
        if (!seg) return;
        const impact = this.engine.getMgvUpgradeImpact(state, 'player', trackId);
        if (impact.routes.length > 0 || impact.trains.length > 0) {
          const aName = getCityById(this.config, seg.cityA)?.name ?? seg.cityA;
          const bName = getCityById(this.config, seg.cityB)?.name ?? seg.cityB;
          const cost = this.engine.getTrackUpgradeCost(state, 'player', trackId, 'mgv_620');
          this.pendingMgvUpgrade = {
            trackId,
            label: `${aName} ↔ ${bName}`,
            cost,
            routes: impact.routes,
            trains: impact.trains,
          };
          this.forceRefresh(state, settings);
          return;
        }
      }
      const res = this.engine.upgradeTrackLineClass(state, 'player', trackId, targetClass);
      if (res.ok) this.cb.onFlushAutosave();
      this.cb.onShowToast(res.ok ? 'Line upgraded!' : (res.reason ?? 'Upgrade failed'), res.ok ? 'good' : 'bad');
      this.forceRefresh(state, settings);
    });
    on('#mgv-cancel-btn', 'click', () => {
      this.pendingMgvUpgrade = null;
      this.forceRefresh(state, settings);
    });
    on('#mgv-cancel-x', 'click', () => {
      this.pendingMgvUpgrade = null;
      this.forceRefresh(state, settings);
    });
    on('#mgv-confirm-btn', 'click', () => {
      const pending = this.pendingMgvUpgrade;
      this.pendingMgvUpgrade = null;
      if (!pending) return;
      const res = this.engine.upgradeTrackLineClass(state, 'player', pending.trackId, 'mgv_620');
      if (res.ok) this.cb.onFlushAutosave();
      const movedNote =
        res.ok && pending.trains.length > 0
          ? ` — ${pending.trains.length} train${pending.trains.length === 1 ? '' : 's'} moved to storage`
          : '';
      this.cb.onShowToast(
        res.ok ? `Upgraded to 620 MGV Maglev${movedNote}!` : (res.reason ?? 'Upgrade failed'),
        res.ok ? 'good' : 'bad'
      );
      this.forceRefresh(state, settings);
    });
  }
}
