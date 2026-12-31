import Phaser from 'phaser';
import './ui/styles.css';
import { GAME_CONFIG, getCityById } from './sim/config.ts';
import { RailEmpireEngine, type NewGameOptions } from './sim/engine.ts';
import type {
  GameSettings,
  GameState,
  LineClass,
  SimVisualEvent,
  SpeedMultiplier,
} from './sim/types.ts';
import {
  exportSaveToJson,
  importSaveFromJson,
  loadGameFromSlotDetailed,
  loadSettings,
  saveGameToSlot,
  saveSettings,
  deleteSaveSlot,
} from './sim/storage.ts';
import { AudioEngine, type WeatherAudioType } from './audio/AudioEngine.ts';
import { WorldScene } from './game/WorldScene.ts';
import { GameUI } from './ui/GameUI.ts';

class RailEmpireApp {
  private engine: RailEmpireEngine;
  private audio: AudioEngine;
  private ui: GameUI;
  private phaserGame: Phaser.Game;
  private scene?: WorldScene;

  private state: GameState | null = null;
  private settings: GameSettings;
  private lastRafTime = 0;
  private autosaveAccum = 0;
  private autosaveFailNotified = false;
  private rafId = 0;
  private resizeObserver?: ResizeObserver;
  private resizeHandler?: () => void;
  private pageHideHandler?: () => void;
  private visChangeHandler?: () => void;

  constructor() {
    this.settings = loadSettings();
    this.audio = new AudioEngine();
    this.audio.setVolumes(
      this.settings.masterVolume,
      this.settings.musicVolume,
      this.settings.sfxVolume,
      this.settings.muted
    );

    this.engine = new RailEmpireEngine(GAME_CONFIG, (ev) => this.handleSimFx(ev));

    const overlay = document.getElementById('ui-overlay')!;
    this.ui = new GameUI(overlay, this.engine, {
      onStartNewGame: (opts) => this.startNewGame(opts),
      onLoadSlot: (slot) => this.loadSlot(slot),
      onSaveSlot: (slot) => this.saveSlot(slot),
      onDeleteSlot: (slot) => this.deleteSlot(slot),
      onExportSave: () => this.exportSave(),
      onCopySaveJson: () => this.copySaveJson(),
      onImportSave: (file) => this.importSave(file),
      onImportSaveText: (text) => this.importSaveText(text),
      onFlushAutosave: () => this.flushAutosave(false),
      onSetSpeed: (speed) => this.setSpeed(speed),
      onToggleBuildMode: (fromCityId) => this.toggleBuildMode(fromCityId),
      onCancelBuild: () => this.cancelBuild(),
      onConfirmBuildTrack: (a, b, lineClass) => this.confirmBuild(a, b, lineClass),
      onUpdateSettings: (patch) => this.updateSettings(patch),
      onZoom: (factor) => this.scene?.zoomBy(factor),
      onFitWorld: () => this.scene?.fitFrance(),
      onFocusCity: (cityId) => {
        const c = getCityById(GAME_CONFIG, cityId);
        if (c) this.scene?.focusCamera(c.x, c.y, 2.2);
      },
      onReplayAudioClick: () => {
        this.audio.unlock();
        this.audio.playCue('click');
      },
      onShowToast: (msg, tone) => this.ui.pushToast(msg, tone),
      onTriggerRenderSync: () => this.ui.forceRefresh(this.state, this.settings),
      onReturnToTitle: () => {
        this.flushAutosave(true);
        this.audio.setPlaying(false, 0);
        this.scene?.clearTransientFx();
        this.ui.openTitle();
      },
    });

    const container = document.getElementById('phaser-container')!;
    const initW = Math.max(1, container.clientWidth || window.innerWidth);
    const initH = Math.max(1, container.clientHeight || window.innerHeight);

    this.phaserGame = new Phaser.Game({
      type: Phaser.AUTO,
      parent: container,
      width: initW,
      height: initH,
      backgroundColor: '#24495C',
      scale: {
        mode: Phaser.Scale.RESIZE,
      },
      input: {
        activePointers: 3,
      },
      scene: [],
      render: {
        antialias: true,
        powerPreference: 'default',
      },
    });

    const worldScene = new WorldScene();
    this.scene = worldScene;
    this.phaserGame.scene.add('WorldScene', worldScene, true, {
      engine: this.engine,
      getState: () => this.state,
      getViewState: () => ({
        ...this.ui.getViewFlags(),
        settings: this.settings,
      }),
      callbacks: {
        onCityClick: (cityId: string) => this.handleCityClick(cityId),
        onStationClick: (stationId: string, cityId: string) => {
          this.audio.unlock();
          this.audio.playCue('click');
          this.ui.openStation(stationId, cityId);
          this.ui.forceRefresh(this.state, this.settings);
        },
        onRelocateMapPick: (stationId: string, offsetX: number, offsetY: number) => {
          this.audio.unlock();
          this.audio.playCue('click');
          this.ui.setRelocatePreviewOffset(stationId, offsetX, offsetY);
          this.ui.forceRefresh(this.state, this.settings);
        },
        onCityHover: (cityId: string | null, sx: number, sy: number) =>
          this.ui.setHover(cityId, sx, sy),
        onTrainClick: (trainId: string) => {
          this.audio.unlock();
          this.audio.playCue('click');
          this.ui.openTrain(trainId);
          this.ui.forceRefresh(this.state, this.settings);
        },
        onBackgroundClick: () => {
          this.ui.setHover(null, 0, 0);
          if (this.ui.getViewFlags().buildMode && this.ui.getViewFlags().buildFromCityId) {
            this.ui.setBuildState(true, null);
            this.ui.forceRefresh(this.state, this.settings);
          }
        },
      },
    });

    const applyResize = () => {
      const w = Math.max(1, container.clientWidth || window.innerWidth);
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      this.phaserGame.scale.resize(w, h);
      this.scene?.handleViewportResize(w, h);
      this.ui.setHover(null, 0, 0);
    };

    // ResizeObserver catches Playwright/DevTools/iframe/mobile-keyboard resizes reliably!
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(applyResize);
      this.resizeObserver.observe(container);
    }
    this.resizeHandler = applyResize;
    window.addEventListener('resize', this.resizeHandler);

    // Flush autosave cleanly before mobile backgrounding, tab close, or page reload
    this.pageHideHandler = () => {
      this.flushAutosave(false);
    };
    this.visChangeHandler = () => {
      if (document.visibilityState === 'hidden') this.flushAutosave(false);
    };
    window.addEventListener('pagehide', this.pageHideHandler);
    document.addEventListener('visibilitychange', this.visChangeHandler);

    // Unlock audio cleanly on first gesture anywhere
    const unlockOnce = () => {
      this.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });

    // Capture-phase keyboard shortcuts (Space toggles Pause reliably)
    window.addEventListener('keydown', (e) => this.handleKeydown(e), true);

    // Register offline PWA service worker
    this.registerServiceWorker();

    // Start main loop
    this.lastRafTime = performance.now();
    this.loop(this.lastRafTime);

    // Expose read-only test handle for automated browser QA inspection
    (window as unknown as Record<string, unknown>).__RAIL_EMPIRE__ = {
      getState: () => this.state,
      getNetWorth: () => (this.state ? this.engine.getNetWorth(this.state, 'player') : 0),
      getConfig: () => GAME_CONFIG,
      engine: this.engine,
      fitFrance: () => this.scene?.fitFrance(),
    };
  }

  private registerServiceWorker(): void {
    if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // dev server has no generated sw.js until build
      });
    }
  }

  private startNewGame(opts: NewGameOptions): void {
    this.audio.unlock();
    this.state = this.engine.createNewGame({
      ...opts,
      startingRegion: 'ile_de_france',
      tutorialEnabled: this.settings.tutorialEnabled,
      seed: Date.now() & 0x7fffffff,
    });
    this.ui.closeTitle();
    this.ui.setBuildState(false, null);
    this.scene?.clearTransientFx();

    const region = GAME_CONFIG.world.startingRegions[0];
    this.scene?.focusCamera(
      region.cameraCenter.x,
      region.cameraCenter.y,
      region.cameraZoom * (window.innerWidth < 720 ? 0.68 : 0.92),
      true
    );

    this.audio.setEra(this.state.companies.player.eraReached);
    this.audio.setPlaying(true, this.state.speed);
    this.audio.playCue('whistle', 0.75);
    this.ui.pushToast(`Welcome to ${region.name}! Tap Build to lay your first line from Paris.`, 'good');
    this.ui.forceRefresh(this.state, this.settings);
    this.autosaveAccum = 0;
  }

  private flushAutosave(notifyOnError: boolean): boolean {
    if (!this.state || !this.settings.autosaveEnabled || this.ui.isTitleVisible()) return false;
    const res = saveGameToSlot(0, this.state, this.engine.getNetWorth(this.state, 'player'));
    if (res.ok) {
      this.autosaveFailNotified = false;
      return true;
    }
    if (notifyOnError || !this.autosaveFailNotified) {
      this.autosaveFailNotified = true;
      this.ui.pushToast(`Autosave failed: ${res.error ?? 'Unknown error'}`, 'bad');
    }
    return false;
  }

  private loadSlot(slot: number): void {
    const res = loadGameFromSlotDetailed(slot);
    if (!res.state) {
      this.ui.pushToast(`Load failed: ${res.error ?? 'Could not load save slot.'}`, 'bad');
      return;
    }
    this.state = res.state;
    this.engine.hydrateLoadedState(this.state);
    this.ui.closeTitle();
    this.ui.setBuildState(false, null);
    this.scene?.clearTransientFx();
    const region = GAME_CONFIG.world.startingRegions[0];
    this.scene?.focusCamera(region.cameraCenter.x, region.cameraCenter.y, region.cameraZoom * 0.75, true);
    this.audio.unlock();
    this.audio.setEra(res.state.companies.player.eraReached);
    this.audio.setPlaying(true, res.state.speed);
    const label = slot === 0 ? 'Autosave' : `Save Slot ${slot}`;
    this.ui.pushToast(`Loaded ${label} (Day ${res.state.dayNumber}, ${res.state.tracks.filter((t) => t.companyId === 'player').length} tracks)!`, 'good');
    this.ui.forceRefresh(this.state, this.settings);
    this.autosaveAccum = 0;
  }

  private saveSlot(slot: number): void {
    if (!this.state) return;
    const res = saveGameToSlot(slot, this.state, this.engine.getNetWorth(this.state, 'player'));
    if (res.ok) {
      const kb = res.bytes ? ` (${Math.max(1, Math.round(res.bytes / 1024))} KB)` : '';
      this.ui.pushToast(`Saved & verified in Slot ${slot}${kb}!`, 'good');
    } else {
      this.ui.pushToast(`Save failed: ${res.error ?? 'Storage unavailable.'}`, 'bad');
    }
  }

  private async exportSave(): Promise<void> {
    if (!this.state) return;
    try {
      const json = exportSaveToJson(this.state, this.engine.getNetWorth(this.state, 'player'));
      const slug = (this.state.companies.player.name || 'hexagone-rail')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const filename = `rail-empire-${slug || 'save'}-day${this.state.dayNumber}.json`;
      const blob = new Blob([json], { type: 'application/json' });

      // 1. Desktop Chromium File System Access API (native Save dialog)
      const picker = (window as unknown as {
        showSaveFilePicker?: (opts: unknown) => Promise<{
          createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
        }>;
      }).showSaveFilePicker;
      if (typeof picker === 'function') {
        try {
          const handle = await picker({
            suggestedName: filename,
            types: [{ description: 'Rail Empire Save (.json)', accept: { 'application/json': ['.json'] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          this.ui.pushToast(`Saved ${filename}!`, 'good');
          return;
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError') return;
        }
      }

      // 2. iOS / iPadOS / macOS Web Share Sheet -> "Save to Files"
      if (typeof navigator.share === 'function' && typeof File !== 'undefined') {
        try {
          const file = new File([json], filename, { type: 'application/json' });
          const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
          if (!nav.canShare || nav.canShare({ files: [file] })) {
            await nav.share({ files: [file], title: filename });
            this.ui.pushToast('Shared backup — choose "Save to Files"!', 'good');
            return;
          }
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError') return;
        }
      }

      // 3. Standard browser <a download> fallback (keep blob URL alive 60s for Safari/WebKit)
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      this.ui.pushToast(`Download started (${filename}). If blocked in preview, use "Copy Save JSON" below.`, 'good');
    } catch (err) {
      this.ui.pushToast(`Export failed: ${err instanceof Error ? err.message : 'Unknown error'}`, 'bad');
    }
  }

  private async copySaveJson(): Promise<void> {
    if (!this.state) return;
    try {
      const json = exportSaveToJson(this.state, this.engine.getNetWorth(this.state, 'player'));
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      } else {
        const ta = document.createElement('textarea');
        ta.value = json;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      this.ui.pushToast('Save JSON copied to clipboard! Paste into Notes or Files to back up.', 'good');
    } catch (err) {
      this.ui.pushToast(`Copy failed: ${err instanceof Error ? err.message : 'Clipboard blocked'}`, 'bad');
    }
  }

  private importSave(file: File): void {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      this.importSaveText(text);
    };
    reader.onerror = () => {
      this.ui.pushToast('Import failed: could not read file.', 'bad');
    };
    reader.readAsText(file);
  }

  private importSaveText(text: string): void {
    const res = importSaveFromJson(text);
    if (!res.state) {
      this.ui.pushToast(`Import failed: ${res.error ?? 'Invalid backup file.'}`, 'bad');
      return;
    }
    this.state = res.state;
    this.engine.hydrateLoadedState(this.state);
    const saveRes = saveGameToSlot(0, res.state, this.engine.getNetWorth(res.state, 'player'));
    this.ui.closeTitle();
    this.ui.setBuildState(false, null);
    this.scene?.clearTransientFx();
    const region = GAME_CONFIG.world.startingRegions[0];
    this.scene?.focusCamera(region.cameraCenter.x, region.cameraCenter.y, region.cameraZoom * 0.75, true);
    this.audio.unlock();
    this.audio.setEra(res.state.companies.player.eraReached);
    this.audio.setPlaying(true, res.state.speed);
    this.ui.pushToast(
      saveRes.ok
        ? `Imported backup (Day ${res.state.dayNumber}) & saved to Autosave!`
        : `Imported backup in memory, but browser storage failed: ${saveRes.error}`,
      saveRes.ok ? 'good' : 'warn'
    );
    this.ui.forceRefresh(this.state, this.settings);
  }

  private deleteSlot(slot: number): void {
    deleteSaveSlot(slot);
    this.ui.pushToast(`Cleared Slot ${slot}.`, 'info');
  }

  private setSpeed(speed: SpeedMultiplier): void {
    if (!this.state) return;
    this.state.speed = speed;
    this.audio.setPlaying(speed > 0, speed);
    this.ui.forceRefresh(this.state, this.settings);
  }

  private toggleBuildMode(fromCityId?: string | null): void {
    if (!this.state) return;
    const flags = this.ui.getViewFlags();
    if (fromCityId) {
      this.ui.setBuildState(true, fromCityId);
      this.ui.forceRefresh(this.state, this.settings);
      return;
    }
    const next = !flags.buildMode;
    this.ui.setBuildState(next, null);
    if (next) {
      const stations = Object.keys(this.state.companies.player.stations);
      if (stations.length === 1) {
        this.ui.setBuildState(true, stations[0]);
      }
    }
    this.ui.forceRefresh(this.state, this.settings);
  }

  private cancelBuild(): void {
    this.ui.setBuildState(false, null);
    this.ui.forceRefresh(this.state, this.settings);
  }

  private handleCityClick(cityId: string): void {
    if (!this.state) return;
    this.audio.unlock();
    const flags = this.ui.getViewFlags();
    if (flags.buildMode) {
      if (!flags.buildFromCityId) {
        this.ui.setBuildState(true, cityId);
        this.audio.playCue('click');
      } else if (flags.buildFromCityId === cityId) {
        this.ui.setBuildState(true, null);
      } else {
        this.confirmBuild(flags.buildFromCityId, cityId, flags.buildLineClass);
      }
      this.ui.forceRefresh(this.state, this.settings);
      return;
    }

    this.audio.playCue('click');
    this.ui.openCity(cityId);
    this.ui.forceRefresh(this.state, this.settings);
  }

  private confirmBuild(fromCityId: string, toCityId: string, lineClass: LineClass): void {
    if (!this.state) return;
    const res = this.engine.buildTrack(this.state, 'player', fromCityId, toCityId, lineClass);
    if (res.ok) {
      this.ui.setBuildState(true, toCityId);
      this.flushAutosave(false);
    } else {
      this.audio.playCue('error');
      this.ui.pushToast(res.reason ?? 'Cannot build track here', 'bad');
    }
  }

  private updateSettings(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.audio.setVolumes(
      this.settings.masterVolume,
      this.settings.musicVolume,
      this.settings.sfxVolume,
      this.settings.muted
    );
    this.ui.forceRefresh(this.state, this.settings);
  }

  private handleSimFx(ev: SimVisualEvent): void {
    this.scene?.handleSimEvent(ev);
    if (ev.soundCue) {
      const intensity = ev.amount ? Math.min(1, Math.max(0.25, ev.amount / 2500)) : 0.6;
      this.audio.playCue(ev.soundCue, intensity);
    }
    if (ev.type === 'era_unlock' || ev.type === 'achievement' || ev.type === 'chapter_complete') {
      this.ui.pushToast(ev.label, 'good');
      if (this.state) this.audio.setEra(this.state.companies.player.eraReached);
    } else if (ev.type === 'event_start' || ev.type === 'breakdown') {
      this.ui.pushToast(ev.label, 'warn');
    }
  }

  private handleKeydown(e: KeyboardEvent): void {
    if (!this.state || this.ui.isTitleVisible()) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (
      !e.repeat &&
      (e.code === 'Space' || e.key === ' ' || e.key === 'Space' || e.key === 'Spacebar')
    ) {
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur?.();
      this.setSpeed(this.state.speed === 0 ? 1 : 0);
      return;
    }

    switch (e.key.toLowerCase()) {
      case '0':
        this.setSpeed(0);
        break;
      case '1':
        this.setSpeed(1);
        break;
      case '2':
        this.setSpeed(2);
        break;
      case '3':
      case '4':
        this.setSpeed(4);
        break;
      case 'b':
        this.toggleBuildMode();
        break;
      case 't':
        this.ui.openDrawer('trains');
        this.ui.forceRefresh(this.state, this.settings);
        break;
      case 'm':
        this.ui.openDrawer('market');
        this.ui.forceRefresh(this.state, this.settings);
        break;
      case 'r':
        this.ui.openDrawer('research');
        this.ui.forceRefresh(this.state, this.settings);
        break;
      case 'f':
        this.scene?.fitFrance();
        break;
      case 'escape':
        this.cancelBuild();
        this.ui.openDrawer(null);
        this.ui.forceRefresh(this.state, this.settings);
        break;
      case '+':
      case '=':
        this.scene?.zoomBy(1.22);
        break;
      case '-':
        this.scene?.zoomBy(0.82);
        break;
    }
  }

  private loop = (now: number): void => {
    const rawDt = Math.max(0, (now - this.lastRafTime) / 1000);
    this.lastRafTime = now;
    // Cap burst at 1.5s (tab switch guard) and sub-step at 0.25s so 1 real sec = 1 game min holds true even on slow 3–5 FPS frames!
    const frameDt = Math.min(1.5, rawDt);

    if (this.state && !this.ui.isTitleVisible()) {
      let rem = frameDt;
      while (rem > 1e-6) {
        const chunk = Math.min(0.25, rem);
        this.engine.step(this.state, chunk);
        rem -= chunk;
      }

      const activeStorm = this.state.activeEvents.find(
        (e) => !e.completed && !e.failed && e.kind === 'storm' && e.weatherType
      );
      this.audio.setWeather((activeStorm?.weatherType ?? 'none') as WeatherAudioType);

      if (this.settings.autosaveEnabled) {
        this.autosaveAccum += frameDt;
        if (this.autosaveAccum >= 30) {
          this.autosaveAccum = 0;
          this.flushAutosave(false);
        }
      }
    }

    this.ui.update(this.state, this.settings);
    this.rafId = requestAnimationFrame(this.loop);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    if (this.resizeHandler) window.removeEventListener('resize', this.resizeHandler);
    if (this.pageHideHandler) window.removeEventListener('pagehide', this.pageHideHandler);
    if (this.visChangeHandler) document.removeEventListener('visibilitychange', this.visChangeHandler);
    this.audio.dispose();
    this.phaserGame.destroy(true);
  }
}

new RailEmpireApp();
