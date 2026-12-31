import Phaser from 'phaser';
import type {
  CompanyId,
  DetailedStation,
  GameConfigBundle,
  GameSettings,
  GameState,
  LineClass,
  Point2D,
  SimVisualEvent,
  TrackSegment,
  TrainConfig,
} from '../sim/types.ts';
import type { RailEmpireEngine } from '../sim/engine.ts';
import { getCityById, getRivalConfig, getTrainConfig } from '../sim/config.ts';
import { getTrackBetween } from '../sim/graph.ts';
import {
  getStationCanonicalMetrics,
  getStationVisualScale,
  getStationWorldPos,
} from '../sim/stations.ts';

export interface WorldSceneCallbacks {
  onCityClick: (cityId: string) => void;
  onStationClick?: (stationId: string, cityId: string) => void;
  onRelocateMapPick?: (stationId: string, offsetX: number, offsetY: number) => void;
  onCityHover: (cityId: string | null, screenX: number, screenY: number) => void;
  onTrainClick: (trainId: string) => void;
  onBackgroundClick: () => void;
}

export interface WorldSceneViewState {
  buildMode: boolean;
  buildLineClass: LineClass;
  selectedCityId: string | null;
  selectedStationId?: string | null;
  relocatingStationId?: string | null;
  relocatePreviewOffset?: Point2D | null;
  buildFromCityId: string | null;
  hoveredCityId: string | null;
  selectedTrainId: string | null;
  settings: GameSettings;
}

interface SmokeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  dark: boolean;
}

interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  obj: Phaser.GameObjects.Text;
}

interface CachedSpline {
  pts: Point2D[];
  cumLen: number[];
  totalLen: number;
}

const ATLAS_TEX_KEY = 'rail-empire-france-atlas-bg';

export class WorldScene extends Phaser.Scene {
  private engine!: RailEmpireEngine;
  private configBundle!: GameConfigBundle;
  private getState!: () => GameState | null;
  private getViewState!: () => WorldSceneViewState;
  private callbacks!: WorldSceneCallbacks;

  private mapImage?: Phaser.GameObjects.Image;
  private lockedRegionGraphics!: Phaser.GameObjects.Graphics;
  private guideGraphics!: Phaser.GameObjects.Graphics;
  private trackGraphics!: Phaser.GameObjects.Graphics;
  private stationGraphics!: Phaser.GameObjects.Graphics;
  private trainGraphics!: Phaser.GameObjects.Graphics;
  private cityGraphics!: Phaser.GameObjects.Graphics;
  private fxGraphics!: Phaser.GameObjects.Graphics;
  private weatherGraphics!: Phaser.GameObjects.Graphics;
  private dayNightGraphics!: Phaser.GameObjects.Graphics;
  private nightGlowGraphics!: Phaser.GameObjects.Graphics;

  private regionLabels: Array<{ id: string; text: Phaser.GameObjects.Text }> = [];
  private neighborLabels: Phaser.GameObjects.Text[] = [];
  private cityLabels = new Map<string, Phaser.GameObjects.Text>();
  private stationLabels = new Map<string, Phaser.GameObjects.Text>();
  private trainTagText!: Phaser.GameObjects.Text;
  private smoke: SmokeParticle[] = [];
  private popups: FloatingPopup[] = [];
  private weatherTime = 0;
  private lastLockedKey = '';

  // Cached spline arc lengths for smooth constant-spacing articulated car placement
  private splineCache = new Map<string, CachedSpline>();
  // Screen/world hit circles for every rendered train car so tapping ANY car selects the train
  private renderedTrainHitPts: Array<{ trainId: string; x: number; y: number; r: number }> = [];
  // Hit circles for zoomed-in individual stations
  private renderedStationHitPts: Array<{ stationId: string; cityId: string; x: number; y: number; r: number }> = [];
  private placedCityLabelRects: Array<{ l: number; r: number; t: number; b: number }> = [];

  // Pointer & touch gesture tracking
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private camStartX = 0;
  private camStartY = 0;
  private dragMoved = false;
  private activePointers = new Map<number, Phaser.Input.Pointer>();
  private lastPinchDist: number | null = null;
  private panKeys?: {
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
  };
  private cameraTarget: { x: number; y: number; zoom: number } | null = null;
  private cityHitRadius = 18;

  constructor() {
    super({ key: 'WorldScene' });
  }

  init(data: {
    engine: RailEmpireEngine;
    getState: () => GameState | null;
    getViewState: () => WorldSceneViewState;
    callbacks: WorldSceneCallbacks;
  }): void {
    this.engine = data.engine;
    this.configBundle = data.engine.config;
    this.getState = data.getState;
    this.getViewState = data.getViewState;
    this.callbacks = data.callbacks;
  }

  create(): void {
    const world = this.configBundle.world;
    this.cameras.main.setBounds(-200, -180, world.width + 400, world.height + 360);
    this.cameras.main.setBackgroundColor('#204558');

    // Bake high-detail vintage cartographic atlas onto offscreen canvas texture
    this.bakeAtlasTexture();
    this.mapImage = this.add.image(0, 0, ATLAS_TEX_KEY).setOrigin(0, 0).setDepth(0);
    void this.mapImage;

    // Layer hierarchy
    this.lockedRegionGraphics = this.add.graphics().setDepth(2);
    this.guideGraphics = this.add.graphics().setDepth(5);
    this.trackGraphics = this.add.graphics().setDepth(10);
    this.nightGlowGraphics = this.add.graphics().setDepth(14);
    this.cityGraphics = this.add.graphics().setDepth(20);
    this.stationGraphics = this.add.graphics().setDepth(21);
    this.trainGraphics = this.add.graphics().setDepth(26);
    this.fxGraphics = this.add.graphics().setDepth(30);
    this.weatherGraphics = this.add.graphics().setDepth(35);
    this.dayNightGraphics = this.add.graphics().setDepth(38);

    const textRes = this.getTextResolution();

    // Subtle neighboring country labels
    for (const nb of world.neighbors ?? []) {
      const lbl = this.add
        .text(nb.labelPos.x, nb.labelPos.y, nb.name.toUpperCase(), {
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontSize: '18px',
          color: '#5A615B',
          fontStyle: 'bold',
          letterSpacing: 4,
          resolution: textRes,
        })
        .setOrigin(0.5)
        .setAlpha(0.45)
        .setDepth(4);
      this.neighborLabels.push(lbl);
    }

    // Playable region labels (13 French regions incl. Corse + Western Germany, Northern Italy, Southern England)
    for (const cont of world.continents) {
      const lbl = this.add
        .text(cont.labelPos.x, cont.labelPos.y, cont.name.toUpperCase(), {
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontSize: cont.isInternational ? '17px' : '13px',
          color: '#3B2D1F',
          fontStyle: 'bold',
          letterSpacing: cont.isInternational ? 2.5 : 1.5,
          resolution: textRes,
        })
        .setOrigin(0.5)
        .setAlpha(0.28)
        .setDepth(6);
      this.regionLabels.push({ id: cont.id, text: lbl });
    }

    // City labels (zoom-culled cleanly in update loop)
    for (const city of world.cities) {
      const label = this.add
        .text(city.x, city.y + 11, city.name, {
          fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
          fontSize: city.isHub ? '11.5px' : '9.5px',
          fontStyle: city.isHub ? '700' : '600',
          color: '#2B1D0E',
          backgroundColor: 'rgba(248, 240, 220, 0.86)',
          padding: { x: 4, y: 1 },
          resolution: textRes,
        })
        .setOrigin(0.5, 0)
        .setDepth(22);
      this.cityLabels.set(city.id, label);
    }

    // Floating live label for selected train
    this.trainTagText = this.add
      .text(0, 0, '', {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: '700',
        color: '#FFF8E7',
        backgroundColor: 'rgba(24, 30, 40, 0.90)',
        padding: { x: 6, y: 2 },
        resolution: textRes,
      })
      .setOrigin(0.5, 1)
      .setDepth(42)
      .setVisible(false);

    // Frame France + Corsica neatly by default
    const fitZoom = this.computeFitZoom(this.scale.width, this.scale.height);
    this.cameras.main.setZoom(fitZoom);
    this.cameras.main.centerOn(world.width * 0.5, world.height * 0.5);

    // Enable multi-touch (for pinch zoom)
    this.input.addPointer(2);
    this.setupInputHandlers();

    // IMPORTANT: Never call createCursorKeys(), which attaches a capture on SPACE and blocks pause shortcut!
    if (this.input.keyboard) {
      const K = Phaser.Input.Keyboard.KeyCodes;
      this.panKeys = {
        w: this.input.keyboard.addKey(K.W, false),
        a: this.input.keyboard.addKey(K.A, false),
        s: this.input.keyboard.addKey(K.S, false),
        d: this.input.keyboard.addKey(K.D, false),
        up: this.input.keyboard.addKey(K.UP, false),
        down: this.input.keyboard.addKey(K.DOWN, false),
        left: this.input.keyboard.addKey(K.LEFT, false),
        right: this.input.keyboard.addKey(K.RIGHT, false),
      };
    }

    // Listen for Phaser scale resize events
    this.scale.on('resize', (gameSize: Phaser.Structs.Size) => {
      this.handleViewportResize(gameSize.width, gameSize.height);
    });
  }

  public computeFitZoom(viewportW: number, viewportH: number): number {
    const world = this.configBundle.world;
    const availW = Math.max(240, viewportW - 36);
    const availH = Math.max(220, viewportH - 130);
    const zW = availW / world.width;
    const zH = availH / world.height;
    return Phaser.Math.Clamp(Math.min(zW, zH), 0.18, 1.35);
  }

  public handleViewportResize(width: number, height: number): void {
    if (!this.configBundle?.world || !this.cameras?.main) return;
    const world = this.configBundle.world;
    this.cameras.main.setViewport(0, 0, Math.max(1, width), Math.max(1, height));
    this.cameras.main.setSize(Math.max(1, width), Math.max(1, height));
    this.cameras.main.setBounds(-200, -180, world.width + 400, world.height + 360);
    // Clear stale hover tooltip on resize/orientation change
    this.callbacks.onCityHover(null, 0, 0);
  }

  public focusCamera(x: number, y: number, zoom: number, instant = false): void {
    const clampedZoom = Phaser.Math.Clamp(zoom, 0.18, 4.5);
    if (instant) {
      // Must setZoom BEFORE centerOn so scroll bounds clamp against the target zoom!
      this.cameras.main.setZoom(clampedZoom);
      this.cameras.main.centerOn(x, y);
      this.cameraTarget = null;
    } else {
      this.cameraTarget = { x, y, zoom: clampedZoom };
    }
  }

  public fitFrance(): void {
    const world = this.configBundle.world;
    const z = this.computeFitZoom(this.scale.width, this.scale.height);
    this.focusCamera(world.width * 0.5, world.height * 0.5, z, false);
  }

  public zoomBy(deltaFactor: number): void {
    const cam = this.cameras.main;
    const nextZoom = Phaser.Math.Clamp(cam.zoom * deltaFactor, 0.18, 4.5);
    cam.setZoom(nextZoom);
    this.cameraTarget = null;
  }

  public clearTransientFx(): void {
    this.smoke.length = 0;
    this.splineCache.clear();
    this.lastLockedKey = '';
    this.trainTagText?.setVisible(false);
    for (const p of this.popups) {
      p.obj.destroy();
    }
    this.popups.length = 0;
  }

  public handleSimEvent(ev: SimVisualEvent): void {
    if (ev.x === undefined || ev.y === undefined) return;
    if (ev.type === 'fare_popup' && ev.amount && ev.amount > 0) {
      this.spawnPopup(ev.x, ev.y, ev.label, '#FFE08A');
    } else if (ev.type === 'build_track') {
      this.spawnPopup(ev.x, ev.y, ev.label || 'Track Built!', '#F6E9CE');
      this.spawnBurstSmoke(ev.x, ev.y, 10, false);
    } else if (ev.type === 'build_station') {
      this.spawnPopup(ev.x, ev.y, ev.label, '#9CF0B4');
    } else if (ev.type === 'buy_train') {
      this.spawnPopup(ev.x, ev.y - 12, ev.label, '#FFD27A');
      this.spawnBurstSmoke(ev.x, ev.y, 10, false);
    } else if (ev.type === 'breakdown') {
      this.spawnPopup(ev.x, ev.y - 16, 'Fault!', '#FF8A65');
      this.spawnBurstSmoke(ev.x, ev.y, 12, true);
    } else if (ev.type === 'repair') {
      this.spawnPopup(ev.x, ev.y - 14, 'Repaired', '#8AE8A8');
    }
  }

  private getTextResolution(): number {
    if (typeof window === 'undefined') return 2;
    return Math.min(3, Math.max(2, window.devicePixelRatio || 2));
  }

  private spawnPopup(x: number, y: number, text: string, color: string): void {
    if (this.popups.length > 26) {
      const old = this.popups.shift();
      old?.obj.destroy();
    }
    const obj = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '12px',
        fontStyle: '800',
        color,
        stroke: '#2B1D0E',
        strokeThickness: 3,
        resolution: this.getTextResolution(),
      })
      .setOrigin(0.5)
      .setDepth(45);
    this.popups.push({
      x,
      y,
      vy: -24,
      text,
      color,
      life: 0,
      maxLife: 1.5,
      obj,
    });
  }

  private spawnBurstSmoke(x: number, y: number, count: number, dark: boolean): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count;
      this.smoke.push({
        x,
        y,
        vx: Math.cos(ang) * (8 + Math.random() * 14),
        vy: Math.sin(ang) * (8 + Math.random() * 14) - 8,
        life: 0,
        maxLife: 0.7 + Math.random() * 0.55,
        size: 3 + Math.random() * 3.5,
        dark,
      });
    }
  }

  private bakeAtlasTexture(): void {
    if (this.textures.exists(ATLAS_TEX_KEY)) return;
    const world = this.configBundle.world;
    const canvas = this.textures.createCanvas(ATLAS_TEX_KEY, world.width, world.height);
    if (!canvas) return;
    const ctx = canvas.getContext();

    // 1. Marine Slate-Teal Ocean Gradient (Channel, Atlantic, Mediterranean)
    const oceanGrad = ctx.createLinearGradient(0, 0, world.width * 0.4, world.height);
    oceanGrad.addColorStop(0, '#23495E');
    oceanGrad.addColorStop(0.52, '#2F6178');
    oceanGrad.addColorStop(1, '#204558');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, world.width, world.height);

    // Subtle vintage atlas radial vignette
    const vig = ctx.createRadialGradient(
      world.width * 0.5,
      world.height * 0.48,
      world.width * 0.16,
      world.width * 0.5,
      world.height * 0.5,
      world.width * 0.68
    );
    vig.addColorStop(0, 'rgba(255, 244, 214, 0.08)');
    vig.addColorStop(1, 'rgba(12, 24, 34, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, world.width, world.height);

    // 2. Accurate Lat/Lon Graticule from projection metadata
    const proj = world.projection;
    ctx.save();
    ctx.strokeStyle = 'rgba(246, 233, 206, 0.08)';
    ctx.lineWidth = 1;
    if (proj) {
      const xOf = (lon: number) =>
        proj.padX + ((lon - proj.lonMin) / (proj.lonMax - proj.lonMin)) * (world.width - 2 * proj.padX);
      const yOf = (lat: number) =>
        proj.padY + ((proj.latMax - lat) / (proj.latMax - proj.latMin)) * (world.height - 2 * proj.padY);
      for (let lon = Math.ceil(proj.lonMin); lon <= Math.floor(proj.lonMax); lon += 2) {
        const gx = xOf(lon);
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, world.height);
        ctx.stroke();
      }
      for (let lat = Math.ceil(proj.latMin); lat <= Math.floor(proj.latMax); lat += 2) {
        const gy = yOf(lat);
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(world.width, gy);
        ctx.stroke();
      }
    }
    ctx.restore();

    const tracePolySet = (polys: Point2D[][]) => {
      ctx.beginPath();
      for (const poly of polys) {
        if (poly.length < 3) continue;
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          ctx.lineTo(poly[i].x, poly[i].y);
        }
        ctx.closePath();
      }
    };

    // Helper to project lon/lat onto canvas pixels when projection metadata exists
    const xOf = (lon: number) =>
      proj
        ? proj.padX + ((lon - proj.lonMin) / (proj.lonMax - proj.lonMin)) * (world.width - 2 * proj.padX)
        : world.width * 0.5;
    const yOf = (lat: number) =>
      proj
        ? proj.padY + ((proj.latMax - lat) / (proj.latMax - proj.latMin)) * (world.height - 2 * proj.padY)
        : world.height * 0.5;

    const landPolys =
      world.landmasses && world.landmasses.length > 0
        ? world.landmasses
        : world.continents.flatMap((c) => c.polygons);
    const allCoastPolys: Point2D[][] = [
      ...landPolys,
      ...(world.neighbors ?? []).flatMap((nb) => nb.polygons),
    ];

    // 3. Bathymetry Coastal Shelf Halos drawn BEFORE land/neighbors so inland borders have zero cyan glow
    ctx.save();
    tracePolySet(allCoastPolys);
    ctx.strokeStyle = 'rgba(116, 184, 204, 0.24)';
    ctx.lineWidth = 28;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(164, 214, 228, 0.34)';
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.restore();

    // 4. Neighboring Countries (muted parchment backdrop so playable regions stand out clearly)
    for (const nb of world.neighbors ?? []) {
      ctx.save();
      tracePolySet(nb.polygons);
      ctx.fillStyle = '#C2C7BA';
      ctx.fill();
      ctx.strokeStyle = '#7E867B';
      ctx.lineWidth = 1.25;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 5. Outer Perimeter Ink Outline drawn BEFORE fill so internal state borders inside Germany/Italy vanish cleanly
    ctx.save();
    tracePolySet(landPolys);
    ctx.strokeStyle = '#3A2D1E';
    ctx.lineWidth = 4.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // Base Playable Landmass Fill (Warm sunlit sage-ivory)
    ctx.save();
    tracePolySet(landPolys);
    ctx.fillStyle = '#DDE2C2';
    ctx.fill();
    ctx.clip();

    // Smooth watercolor biome washes (Alps, Pyrenees, Apennines, Black Forest, Massif Central, Jura, Vosges, Landes, etc.)
    const tMap = this.engine.terrainMap;
    const biomeFill: Record<'forest' | 'desert' | 'mountain', [string, string]> = {
      forest: ['rgba(114, 156, 98, 0.48)', 'rgba(114, 156, 98, 0)'],
      desert: ['rgba(228, 198, 146, 0.62)', 'rgba(228, 198, 146, 0)'],
      mountain: ['rgba(148, 134, 118, 0.56)', 'rgba(148, 134, 118, 0)'],
    };
    for (const b of world.biomes) {
      const [inner, outer] = biomeFill[b.type];
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(b.rx * 1.15, b.ry * 1.15);
      const grad = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1.0);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.65, inner.replace(/0\.\d+\)/, '0.24)'));
      grad.addColorStop(1, outer);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle regional administrative boundaries (13 French regions + international expansions)
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(72, 56, 38, 0.28)';
    ctx.lineWidth = 1.25;
    for (const cont of world.continents) {
      tracePolySet(cont.polygons);
      ctx.stroke();
    }
    ctx.restore();

    // Hand-drawn cartographic biome glyphs (mountain chevrons with snow caps, pine tufts)
    for (let r = 0; r < tMap.rows; r += 2) {
      for (let c = 0; c < tMap.cols; c += 2) {
        const t = tMap.grid[r * tMap.cols + c];
        const jx = Math.sin(c * 12.3 + r * 4.7) * 4.5;
        const jy = Math.cos(r * 9.1 + c * 3.1) * 4;
        const x = (c + 0.5) * tMap.cellW + jx;
        const y = (r + 0.5) * tMap.cellH + jy;
        if (t === 'mountain') {
          ctx.fillStyle = 'rgba(104, 92, 80, 0.65)';
          ctx.beginPath();
          ctx.moveTo(x, y - 8);
          ctx.lineTo(x + 8, y + 5.5);
          ctx.lineTo(x - 8, y + 5.5);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(250, 247, 240, 0.78)';
          ctx.beginPath();
          ctx.moveTo(x, y - 8);
          ctx.lineTo(x + 3.2, y - 2.2);
          ctx.lineTo(x - 1.8, y - 1.2);
          ctx.closePath();
          ctx.fill();
        } else if (t === 'forest' && (r + c) % 4 === 0) {
          ctx.fillStyle = 'rgba(76, 118, 68, 0.42)';
          ctx.beginPath();
          ctx.moveTo(x, y - 5);
          ctx.lineTo(x + 3.8, y + 2.8);
          ctx.lineTo(x - 3.8, y + 2.8);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // 6. Real European Rivers (smooth quadratic splines & balanced widths for tributaries)
    for (const river of world.rivers) {
      const pts = river.points;
      if (pts.length < 2) continue;
      const rw = pts.length <= 10 ? Math.min(river.width, 2.2) : Math.min(river.width, 3.2);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      if (pts.length === 2) {
        ctx.lineTo(pts[1].x, pts[1].y);
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const midX = (pts[i].x + pts[i + 1].x) * 0.5;
          const midY = (pts[i].y + pts[i + 1].y) * 0.5;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
        }
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3B7C9A';
      ctx.lineWidth = rw + 1.8;
      ctx.stroke();
      ctx.strokeStyle = '#75B8D2';
      ctx.lineWidth = Math.max(1.1, rw - 0.5);
      ctx.stroke();
    }
    ctx.restore();

    // 8. Ornate Sea Compass Rose, Channel Tunnel dashed indicator & Subtle Sea Titles
    ctx.save();
    const cx = proj ? xOf(-4.2) : 290;
    const cy = proj ? yOf(45.35) : 1320;
    ctx.strokeStyle = 'rgba(235, 195, 110, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 39, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const len = i % 2 === 0 ? 58 : 34;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(246, 233, 206, 0.5)';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - 64);

    // Subtle dashed Channel Tunnel guide between Coquelles (Calais) and Folkestone
    if (proj) {
      const tx1 = xOf(1.815);
      const ty1 = yOf(50.935);
      const tx2 = xOf(1.18);
      const ty2 = yOf(51.085);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(246, 233, 206, 0.52)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(tx1, ty1);
      ctx.lineTo(tx2, ty2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(246, 233, 206, 0.65)';
      ctx.beginPath();
      ctx.arc(tx1, ty1, 2.8, 0, Math.PI * 2);
      ctx.arc(tx2, ty2, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'italic 11px Georgia, serif';
      ctx.fillStyle = 'rgba(232, 244, 248, 0.62)';
      ctx.fillText('Channel Tunnel', (tx1 + tx2) * 0.5, (ty1 + ty2) * 0.5 - 8);
      ctx.restore();
    }

    ctx.font = 'italic 16px Georgia, serif';
    ctx.fillStyle = 'rgba(220, 236, 242, 0.36)';
    if (proj) {
      ctx.fillText('La Manche / English Channel', xOf(-1.6), yOf(50.02));
      ctx.fillText('Golfe de Gascogne', xOf(-3.6), yOf(46.25));
      ctx.fillText('Mer Méditerranée', xOf(5.8), yOf(42.2));
      ctx.fillText('North Sea', xOf(3.2), yOf(53.3));
      ctx.fillText('Adriatic Sea', xOf(15.1), yOf(42.9));
    } else {
      ctx.fillText('La Manche / English Channel', 560, 250);
      ctx.fillText('Golfe de Gascogne', 260, 825);
      ctx.fillText('Mer Méditerranée', 1245, 1295);
    }
    ctx.restore();

    canvas.refresh();
  }

  private setupInputHandlers(): void {
    const pruneInactive = () => {
      for (const [id, ptr] of this.activePointers) {
        if (!ptr.isDown) this.activePointers.delete(id);
      }
    };

    const zoomAroundScreenPoint = (sx: number, sy: number, factor: number) => {
      if (!Number.isFinite(factor) || factor <= 0) return;
      const cam = this.cameras.main;
      const before = cam.getWorldPoint(sx, sy);
      const nextZoom = Phaser.Math.Clamp(cam.zoom * factor, 0.18, 4.5);
      cam.setZoom(nextZoom);
      const after = cam.getWorldPoint(sx, sy);
      cam.scrollX += before.x - after.x;
      cam.scrollY += before.y - after.y;
      this.cameraTarget = null;
    };

    const handleTapAt = (sx: number, sy: number) => {
      const worldPt = this.cameras.main.getWorldPoint(sx, sy);
      const view = this.getViewState();
      const state = this.getState();

      // Interactive relocation mode: tap inside/near the city radius ring to preview new site!
      if (state && view.relocatingStationId && this.callbacks.onRelocateMapPick) {
        const st = this.engine.getStationById(state, view.relocatingStationId);
        const city = st ? getCityById(this.configBundle, st.cityId) : undefined;
        if (st && city) {
          const maxR = this.configBundle.balance.stationOps.maxOffsetRadius;
          const dist = Math.hypot(worldPt.x - city.x, worldPt.y - city.y);
          if (dist <= maxR * 2.2) {
            this.callbacks.onRelocateMapPick(st.id, worldPt.x - city.x, worldPt.y - city.y);
            return;
          }
        }
      }

      // Check trains first when NOT in build mode so players can tap running trains near stations easily
      if (!view.buildMode) {
        const trainId = this.findTrainAt(worldPt.x, worldPt.y);
        if (trainId) {
          this.callbacks.onTrainClick(trainId);
          return;
        }
        // At zoomed-in detail view, check individual station footprints before city fallback
        const detailHit = this.findStationAt(worldPt.x, worldPt.y);
        if (detailHit && this.callbacks.onStationClick) {
          this.callbacks.onStationClick(detailHit.stationId, detailHit.cityId);
          return;
        }
      }
      const cityId = this.findCityAt(worldPt.x, worldPt.y);
      if (cityId) {
        this.callbacks.onCityClick(cityId);
        return;
      }
      if (view.buildMode) {
        const trainId = this.findTrainAt(worldPt.x, worldPt.y);
        if (trainId) {
          this.callbacks.onTrainClick(trainId);
          return;
        }
      }
      this.callbacks.onCityHover(null, 0, 0);
      this.callbacks.onBackgroundClick();
    };

    const resetGestureState = () => {
      this.activePointers.clear();
      this.isDragging = false;
      this.lastPinchDist = null;
      this.dragMoved = false;
    };

    // --- 1. Native DOM touch listeners (rock-solid pinch-to-zoom & 1-finger swipe on iOS/Android) ---
    const canvas = this.game.canvas;
    let usingNativeTouch = false;
    let touchPinchActive = false;
    let touchLastDist: number | null = null;
    let touchLastMidX = 0;
    let touchLastMidY = 0;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchCamStartX = 0;
    let touchCamStartY = 0;
    let touchMoved = false;

    const getLocalXY = (t: Touch) => {
      const rect = canvas.getBoundingClientRect();
      return { x: t.clientX - rect.left, y: t.clientY - rect.top };
    };

    const onTouchStart = (e: TouchEvent) => {
      usingNativeTouch = true;
      resetGestureState();
      if (e.touches.length === 1) {
        e.preventDefault();
        const p = getLocalXY(e.touches[0]);
        touchPinchActive = false;
        touchLastDist = null;
        touchMoved = false;
        touchStartX = p.x;
        touchStartY = p.y;
        touchCamStartX = this.cameras.main.scrollX;
        touchCamStartY = this.cameras.main.scrollY;
        this.cameraTarget = null;
      } else if (e.touches.length >= 2) {
        e.preventDefault();
        touchPinchActive = true;
        touchMoved = true;
        const a = getLocalXY(e.touches[0]);
        const b = getLocalXY(e.touches[1]);
        touchLastDist = Math.hypot(a.x - b.x, a.y - b.y);
        touchLastMidX = (a.x + b.x) * 0.5;
        touchLastMidY = (a.y + b.y) * 0.5;
        this.cameraTarget = null;
        this.callbacks.onCityHover(null, 0, 0);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && !touchPinchActive) {
        e.preventDefault();
        const p = getLocalXY(e.touches[0]);
        const dx = p.x - touchStartX;
        const dy = p.y - touchStartY;
        if (Math.hypot(dx, dy) > 8) touchMoved = true;
        if (touchMoved) {
          const cam = this.cameras.main;
          cam.scrollX = touchCamStartX - dx / cam.zoom;
          cam.scrollY = touchCamStartY - dy / cam.zoom;
          this.callbacks.onCityHover(null, 0, 0);
        }
      } else if (e.touches.length >= 2) {
        e.preventDefault();
        const a = getLocalXY(e.touches[0]);
        const b = getLocalXY(e.touches[1]);
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        const cam = this.cameras.main;
        if (touchLastDist !== null && touchLastDist > 8) {
          // Pan along midpoint drift first
          cam.scrollX -= (midX - touchLastMidX) / cam.zoom;
          cam.scrollY -= (midY - touchLastMidY) / cam.zoom;
          // Then zoom smoothly around the pinch midpoint
          zoomAroundScreenPoint(midX, midY, dist / touchLastDist);
        }
        touchPinchActive = true;
        touchMoved = true;
        touchLastDist = dist;
        touchLastMidX = midX;
        touchLastMidY = midY;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        if (!touchMoved && !touchPinchActive && e.changedTouches.length > 0) {
          const p = getLocalXY(e.changedTouches[0]);
          handleTapAt(p.x, p.y);
        }
        touchPinchActive = false;
        touchLastDist = null;
        touchMoved = false;
      } else if (e.touches.length === 1) {
        // Seamlessly re-anchor single-finger pan after lifting one finger from a pinch
        const p = getLocalXY(e.touches[0]);
        touchPinchActive = false;
        touchLastDist = null;
        touchMoved = true; // prevent accidental tap after pinch
        touchStartX = p.x;
        touchStartY = p.y;
        touchCamStartX = this.cameras.main.scrollX;
        touchCamStartY = this.cameras.main.scrollY;
      }
    };

    const onTouchCancel = () => {
      touchPinchActive = false;
      touchLastDist = null;
      touchMoved = false;
      resetGestureState();
    };

    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });
    canvas.addEventListener('touchcancel', onTouchCancel, { passive: true });

    // --- 2. Phaser mouse / pen handlers (desktop drag, hover, click, wheel & trackpad pinch) ---
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (usingNativeTouch && pointer.wasTouch) return;
      pruneInactive();
      this.activePointers.set(pointer.id, pointer);
      if (this.activePointers.size === 1) {
        this.isDragging = true;
        this.dragMoved = false;
        this.dragStartX = pointer.x;
        this.dragStartY = pointer.y;
        this.camStartX = this.cameras.main.scrollX;
        this.camStartY = this.cameras.main.scrollY;
        this.cameraTarget = null;
      } else if (this.activePointers.size >= 2) {
        this.isDragging = false;
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (usingNativeTouch && pointer.wasTouch) return;
      pruneInactive();
      if (this.activePointers.has(pointer.id) && pointer.isDown) {
        this.activePointers.set(pointer.id, pointer);
      }

      if (this.activePointers.size >= 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        if (this.lastPinchDist && this.lastPinchDist > 10) {
          zoomAroundScreenPoint(midX, midY, dist / this.lastPinchDist);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.isDragging && pointer.isDown) {
        const dx = pointer.x - this.dragStartX;
        const dy = pointer.y - this.dragStartY;
        if (Math.hypot(dx, dy) > 8) this.dragMoved = true;
        if (this.dragMoved) {
          const cam = this.cameras.main;
          cam.scrollX = this.camStartX - dx / cam.zoom;
          cam.scrollY = this.camStartY - dy / cam.zoom;
          this.callbacks.onCityHover(null, 0, 0);
        }
        return;
      }

      if (!pointer.wasTouch) {
        const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        const hit = this.findCityAt(worldPt.x, worldPt.y);
        this.callbacks.onCityHover(hit, pointer.x, pointer.y);
      }
    });

    const onPointerRelease = (pointer: Phaser.Input.Pointer, allowTap: boolean) => {
      if (usingNativeTouch && pointer.wasTouch) return;
      const wasSingleTap = allowTap && this.activePointers.size === 1 && !this.dragMoved;
      this.activePointers.delete(pointer.id);
      pruneInactive();
      if (this.activePointers.size < 2) this.lastPinchDist = null;
      if (this.activePointers.size === 1) {
        const remaining = Array.from(this.activePointers.values())[0];
        this.isDragging = true;
        this.dragMoved = true;
        this.dragStartX = remaining.x;
        this.dragStartY = remaining.y;
        this.camStartX = this.cameras.main.scrollX;
        this.camStartY = this.cameras.main.scrollY;
      } else {
        this.isDragging = false;
      }

      if (wasSingleTap) {
        handleTapAt(pointer.x, pointer.y);
      }
    };

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => onPointerRelease(pointer, true));
    this.input.on('pointerupoutside', (pointer: Phaser.Input.Pointer) => onPointerRelease(pointer, false));
    this.input.on('pointercancel', resetGestureState);

    this.input.on('wheel', (pointer: Phaser.Input.Pointer, _objs: unknown, _dx: number, dy: number) => {
      const factor = dy < 0 ? 1.15 : 0.87;
      zoomAroundScreenPoint(pointer.x, pointer.y, factor);
    });

    // Clear stuck gesture pointers if user switches tabs/apps
    const onBlur = () => {
      touchPinchActive = false;
      touchLastDist = null;
      touchMoved = false;
      resetGestureState();
    };
    window.addEventListener('blur', onBlur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchCancel);
      window.removeEventListener('blur', onBlur);
    });
  }

  private findCityAt(wx: number, wy: number): string | null {
    const camZoom = this.cameras.main.zoom;
    const hitR = Math.max(13, this.cityHitRadius / Math.pow(camZoom, 0.45));
    const hitRSq = hitR * hitR;
    let best: string | null = null;
    let bestD = hitRSq;
    for (const city of this.configBundle.world.cities) {
      const dx = wx - city.x;
      const dy = wy - city.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestD) {
        bestD = d2;
        best = city.id;
      }
    }
    return best;
  }

  private findStationAt(wx: number, wy: number): { stationId: string; cityId: string } | null {
    let best: { stationId: string; cityId: string } | null = null;
    let bestDistSq = Infinity;
    for (const p of this.renderedStationHitPts) {
      const dx = wx - p.x;
      const dy = wy - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= p.r * p.r && d2 < bestDistSq) {
        bestDistSq = d2;
        best = { stationId: p.stationId, cityId: p.cityId };
      }
    }
    return best;
  }

  private findTrainAt(wx: number, wy: number): string | null {
    let best: string | null = null;
    let bestDistSq = Infinity;
    for (const p of this.renderedTrainHitPts) {
      const dx = wx - p.x;
      const dy = wy - p.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= p.r * p.r && d2 < bestDistSq) {
        bestDistSq = d2;
        best = p.trainId;
      }
    }
    return best;
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.weatherTime += dt;

    // Smooth keyboard camera panning (WASD + Arrows; Space intentionally unbound)
    const cam = this.cameras.main;
    const panSpeed = 560 / Math.max(0.30, cam.zoom);
    if (this.panKeys?.left.isDown || this.panKeys?.a.isDown) {
      cam.scrollX -= panSpeed * dt;
      this.cameraTarget = null;
    }
    if (this.panKeys?.right.isDown || this.panKeys?.d.isDown) {
      cam.scrollX += panSpeed * dt;
      this.cameraTarget = null;
    }
    if (this.panKeys?.up.isDown || this.panKeys?.w.isDown) {
      cam.scrollY -= panSpeed * dt;
      this.cameraTarget = null;
    }
    if (this.panKeys?.down.isDown || this.panKeys?.s.isDown) {
      cam.scrollY += panSpeed * dt;
      this.cameraTarget = null;
    }

    if (this.cameraTarget) {
      const lerp = 1 - Math.exp(-dt * 6.5);
      const nextZoom = Phaser.Math.Linear(cam.zoom, this.cameraTarget.zoom, lerp);
      cam.setZoom(nextZoom);
      const cx = Phaser.Math.Linear(cam.midPoint.x, this.cameraTarget.x, lerp);
      const cy = Phaser.Math.Linear(cam.midPoint.y, this.cameraTarget.y, lerp);
      cam.centerOn(cx, cy);
      if (
        Math.hypot(cx - this.cameraTarget.x, cy - this.cameraTarget.y) < 1.5 &&
        Math.abs(nextZoom - this.cameraTarget.zoom) < 0.01
      ) {
        cam.centerOn(this.cameraTarget.x, this.cameraTarget.y);
        cam.setZoom(this.cameraTarget.zoom);
        this.cameraTarget = null;
      }
    }

    const state = this.getState();
    const view = this.getViewState();
    if (!state) return;

    this.renderLockedRegions(state);
    this.renderGuides(state, view);
    this.renderTracks(state, view);
    this.renderCities(state, view);
    this.renderDetailedStations(state, view);
    this.renderTrains(state, view, dt);
    this.renderSmokeAndPopups(dt, view.settings.reducedMotion);
    this.renderWeather(state, view.settings);
    this.renderDayNight(state, view.settings);
  }

  private getCompanyColor(companyId: CompanyId): string {
    if (companyId === 'player') return this.configBundle.balance.playerCompany.color;
    return getRivalConfig(this.configBundle, companyId)?.color ?? '#0072B2';
  }

  private hexToInt(hex: string): number {
    return parseInt(hex.replace('#', ''), 16);
  }

  private getSpline(seg: TrackSegment): CachedSpline {
    let cached = this.splineCache.get(seg.id);
    const pts = seg.waypoints;
    if (
      cached &&
      cached.pts.length === pts.length &&
      pts.length >= 2 &&
      Math.abs(cached.pts[0].x - pts[0].x) < 0.05 &&
      Math.abs(cached.pts[0].y - pts[0].y) < 0.05 &&
      Math.abs(cached.pts[pts.length - 1].x - pts[pts.length - 1].x) < 0.05 &&
      Math.abs(cached.pts[pts.length - 1].y - pts[pts.length - 1].y) < 0.05
    ) {
      return cached;
    }
    const cumLen: number[] = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      cumLen.push(total);
    }
    cached = { pts, cumLen, totalLen: Math.max(1, total) };
    this.splineCache.set(seg.id, cached);
    return cached;
  }

  private getLegSpline(
    stA: DetailedStation,
    stB: DetailedStation,
    laneOffset: number
  ): CachedSpline {
    // Canonical order ensures outbound and return trains share the exact same cached spline
    const flip = stA.cityId <= stB.cityId;
    const s0 = flip ? stA : stB;
    const s1 = flip ? stB : stA;
    const key = `leg|${s0.id}|${s1.id}|${s0.offsetX.toFixed(1)},${s0.offsetY.toFixed(1)},${s0.angle.toFixed(3)},${s0.stationType},${s0.level}|${s1.offsetX.toFixed(1)},${s1.offsetY.toFixed(1)},${s1.angle.toFixed(3)},${s1.stationType},${s1.level}|${Math.round(laneOffset * 10)}`;
    let cached = this.splineCache.get(key);
    if (cached) return cached;
    const pts = this.engine.getStationWaypointsForLeg(s0, s1, laneOffset);
    const cumLen: number[] = [0];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      cumLen.push(total);
    }
    cached = { pts, cumLen, totalLen: Math.max(1, total) };
    if (this.splineCache.size > 2400) this.splineCache.clear();
    this.splineCache.set(key, cached);
    return cached;
  }

  private sampleSplineAtDist(
    spline: CachedSpline,
    dist: number
  ): { x: number; y: number; angle: number } {
    const { pts, cumLen, totalLen } = spline;
    if (pts.length === 0) return { x: 0, y: 0, angle: 0 };
    if (pts.length === 1) return { x: pts[0].x, y: pts[0].y, angle: 0 };
    const d = Math.max(0, Math.min(totalLen, dist));
    let idx = 0;
    while (idx < cumLen.length - 2 && cumLen[idx + 1] < d) idx++;
    const segStart = cumLen[idx];
    const segLen = Math.max(0.001, cumLen[idx + 1] - segStart);
    const localT = (d - segStart) / segLen;
    const p0 = pts[idx];
    const p1 = pts[idx + 1];
    return {
      x: p0.x + (p1.x - p0.x) * localT,
      y: p0.y + (p1.y - p0.y) * localT,
      angle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
    };
  }

  private renderGuides(state: GameState, view: WorldSceneViewState): void {
    const g = this.guideGraphics;
    g.clear();

    if (!view.buildMode || !view.buildFromCityId) return;
    const fromCity = this.configBundle.world.cities.find((c) => c.id === view.buildFromCityId);
    if (!fromCity) return;

    for (const city of this.configBundle.world.cities) {
      if (city.id === fromCity.id) continue;
      const preview = this.engine.getTrackPreview(
        state,
        'player',
        fromCity.id,
        city.id,
        view.buildLineClass
      );
      if (!preview) continue;
      if (preview.allowed) {
        g.lineStyle(1.4, 0xf6e9ce, 0.34);
        this.drawDashedPolyline(g, preview.waypoints, 6, 8);
      }
    }

    if (view.hoveredCityId && view.hoveredCityId !== view.buildFromCityId) {
      const preview = this.engine.getTrackPreview(
        state,
        'player',
        view.buildFromCityId,
        view.hoveredCityId,
        view.buildLineClass
      );
      if (preview) {
        const col = preview.allowed
          ? view.buildLineClass === 'mgv_620'
            ? 0xa855f7
            : view.buildLineClass === 'lgv_580'
            ? 0xffd700
            : view.buildLineClass === 'lgv_320'
            ? 0xff5a6e
            : view.buildLineClass === 'intercity_200'
            ? 0x4cc9f0
            : view.buildLineClass === 'nonelec_120'
            ? 0xd4a373
            : 0x5be39d
          : 0xff7052;
        g.lineStyle(6.5, 0x2b1d0e, 0.58);
        this.drawSolidPolyline(g, preview.waypoints);
        g.lineStyle(3.2, col, 0.96);
        this.drawDashedPolyline(
          g,
          preview.waypoints,
          view.buildLineClass === 'nonelec_120' ? 5 : 9,
          view.buildLineClass === 'nonelec_120' ? 8 : 5
        );
      }
    }
  }

  private isCompanyVisible(view: WorldSceneViewState, companyId: CompanyId): boolean {
    const vis = view.settings.visibleCompanies;
    if (!vis) return true;
    return vis[companyId] !== false;
  }

  /**
   * Computes a deterministic perpendicular lane offset so competing operators sharing
   * the same city pair always render cleanly side by side at every zoom level.
   */
  private getCorridorLaneOffset(
    state: GameState,
    view: WorldSceneViewState,
    seg: TrackSegment,
    zoom: number
  ): number {
    const keyA = seg.cityA < seg.cityB ? seg.cityA : seg.cityB;
    const keyB = seg.cityA < seg.cityB ? seg.cityB : seg.cityA;
    const shared = state.tracks.filter(
      (t) =>
        this.isCompanyVisible(view, t.companyId) &&
        ((t.cityA === keyA && t.cityB === keyB) || (t.cityA === keyB && t.cityB === keyA))
    );
    if (shared.length <= 1) return 0;

    // Player always occupies the center lane (0); rivals fan cleanly on both sides
    const spacing = Phaser.Math.Clamp(11.5 / Math.pow(zoom, 0.28), 7.5, 16.0);
    const hasPlayer = shared.some((t) => t.companyId === 'player');
    const rivals = shared
      .filter((t) => t.companyId !== 'player')
      .sort((a, b) => a.companyId.localeCompare(b.companyId));
    if (seg.companyId === 'player') return 0;

    const rIdx = rivals.findIndex((t) => t.id === seg.id);
    if (hasPlayer) {
      const slots = [-1, 1, -2, 2];
      return (slots[rIdx] ?? rIdx + 1) * spacing;
    }
    return (rIdx - (rivals.length - 1) / 2) * spacing;
  }

  /** Returns a gently bowed offset polyline anchored at both station dots. */
  private buildOffsetWaypoints(seg: TrackSegment, laneOffset: number): Point2D[] {
    if (Math.abs(laneOffset) < 0.05 || seg.waypoints.length < 2) return seg.waypoints;
    const canonicalFlip = seg.cityA < seg.cityB ? 1 : -1;
    const n = seg.waypoints.length;
    const out: Point2D[] = [];
    for (let i = 0; i < n; i++) {
      const prev = seg.waypoints[Math.max(0, i - 1)];
      const next = seg.waypoints[Math.min(n - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * canonicalFlip;
      const ny = (dx / len) * canonicalFlip;
      const t = i / (n - 1);
      // Smooth sine arch keeps ends neatly attached to station circles while fanning parallel tracks wide
      const env = Math.pow(Math.sin(t * Math.PI), 0.55);
      out.push({
        x: seg.waypoints[i].x + nx * laneOffset * env,
        y: seg.waypoints[i].y + ny * laneOffset * env,
      });
    }
    return out;
  }

  private drawParallelOffsets(
    g: Phaser.GameObjects.Graphics,
    pts: Point2D[],
    halfSep: number
  ): void {
    const n = pts.length;
    if (n < 2) return;
    for (const side of [-1, 1]) {
      const shifted: Point2D[] = [];
      for (let i = 0; i < n; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(n - 1, i + 1)];
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        shifted.push({
          x: pts[i].x + (-dy / len) * halfSep * side,
          y: pts[i].y + (dx / len) * halfSep * side,
        });
      }
      this.drawSolidPolyline(g, shifted);
    }
  }

  private getTrackStationPairs(state: GameState, seg: TrackSegment): Array<{ stA: DetailedStation; stB: DetailedStation }> {
    const pairs: Array<{ stA: DetailedStation; stB: DetailedStation }> = [];
    const seen = new Set<string>();
    for (const rt of state.routes) {
      if (rt.companyId !== seg.companyId || !rt.stationIds || rt.stationIds.length !== rt.cityIds.length) continue;
      for (let i = 0; i < rt.cityIds.length; i++) {
        const isWrap = rt.loop && i === rt.cityIds.length - 1;
        if (i === rt.cityIds.length - 1 && !isWrap) continue;
        const j = (i + 1) % rt.cityIds.length;
        const cA = rt.cityIds[i];
        const cB = rt.cityIds[j];
        const matchesForward = cA === seg.cityA && cB === seg.cityB;
        const matchesReverse = cA === seg.cityB && cB === seg.cityA;
        if (!matchesForward && !matchesReverse) continue;
        const sA = this.engine.getStationById(state, rt.stationIds[matchesForward ? i : j]);
        const sB = this.engine.getStationById(state, rt.stationIds[matchesForward ? j : i]);
        if (!sA || !sB) continue;
        const key = `${sA.id}|${sB.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          pairs.push({ stA: sA, stB: sB });
        }
      }
    }
    if (pairs.length > 0) return pairs;
    const stA = this.engine.getStationForTrackEndpoint(state, seg.companyId, seg.cityA, seg.cityB);
    const stB = this.engine.getStationForTrackEndpoint(state, seg.companyId, seg.cityB, seg.cityA);
    if (stA && stB) return [{ stA, stB }];
    return [];
  }

  private renderTracks(state: GameState, view: WorldSceneViewState): void {
    const g = this.trackGraphics;
    g.clear();
    const zoom = this.cameras.main.zoom;
    // Zoom-adaptive width: bold when zoomed out, crisp and slim alongside platforms when zoomed in
    const baseWidth = Phaser.Math.Clamp(3.6 / Math.pow(zoom, 0.34), 1.65, 5.2);
    const dashScale = Phaser.Math.Clamp(1 / Math.pow(zoom, 0.25), 0.58, 1.0);

    // Draw rival networks FIRST (underneath, thinner, partly transparent), then player bold on top!
    const orderedTracks = [...state.tracks]
      .filter((seg) => this.isCompanyVisible(view, seg.companyId))
      .sort((a, b) => {
        if (a.companyId === 'player' && b.companyId !== 'player') return 1;
        if (a.companyId !== 'player' && b.companyId === 'player') return -1;
        return a.companyId.localeCompare(b.companyId);
      });

    for (const seg of orderedTracks) {
      const companyCol = this.hexToInt(this.getCompanyColor(seg.companyId));
      const isPlayer = seg.companyId === 'player';
      const isNonElec = seg.lineClass === 'nonelec_120' || seg.electrified === false;
      const isMgv = seg.lineClass === 'mgv_620';
      const isLgv580 = seg.lineClass === 'lgv_580';
      const isLgv = seg.lineClass === 'lgv_320' || isLgv580;
      const isIc = seg.lineClass === 'intercity_200';
      const laneOffset = this.getCorridorLaneOffset(state, view, seg, zoom);
      const stationPairs = this.getTrackStationPairs(state, seg);
      const polylines =
        stationPairs.length > 0
          ? stationPairs.map(({ stA, stB }) => this.getLegSpline(stA, stB, laneOffset).pts)
          : [this.buildOffsetWaypoints(seg, laneOffset)];

      for (const pts of polylines) {
        if (isPlayer) {
          if (isNonElec) {
            // Non-electrified 120 km/h track: subtle thin ballast bed + bold dashed timber/bronze dashes
            g.lineStyle(Math.max(1.0, baseWidth * 0.48), 0x5c4a38, 0.36);
            this.drawSolidPolyline(g, pts);
            g.lineStyle(baseWidth + 1.4 * dashScale + (seg.hasSeaCrossing ? 1.8 : 0), 0x2b1d0e, 0.88);
            this.drawDashedPolyline(g, pts, 9 * dashScale, 7 * dashScale);
          } else {
            // Dark guideway/ballast casing (widest for 620 MGV purple maglev guideway and 580 LGV!)
            const casingExtra = (isMgv ? 6.0 : isLgv580 ? 5.2 : isLgv ? 3.5 : isIc ? 2.7 : 2.1) * dashScale;
            g.lineStyle(
              baseWidth + casingExtra + (seg.hasSeaCrossing ? 1.8 : 0),
              isMgv ? 0x2e1065 : isLgv ? 0x1a0e12 : 0x2b1d0e,
              0.94
            );
            this.drawSolidPolyline(g, pts);
          }

          // Bridge girders / subsea tunnel piers
          if (seg.hasBridge && !seg.hasSeaCrossing) {
            g.lineStyle(baseWidth + (isMgv ? 7.2 : isLgv580 ? 6.4 : 4.8) * dashScale, isMgv ? 0xc4b5fd : 0xd8c39b, 0.56);
            this.drawDashedPolyline(g, pts, 5 * dashScale, 11 * dashScale);
          } else if (seg.hasSeaCrossing) {
            g.lineStyle(baseWidth + (isMgv ? 7.6 : isLgv580 ? 6.8 : 5.2) * dashScale, 0x7fd4ec, 0.62);
            this.drawDashedPolyline(g, pts, 6 * dashScale, 7 * dashScale);
          }

          if (isNonElec) {
            g.lineStyle(Math.max(1.3, baseWidth * 0.76), 0x9c7b52, 0.98);
            this.drawDashedPolyline(g, pts, 8 * dashScale, 8 * dashScale);
            g.lineStyle(Math.max(0.65, baseWidth * 0.28), 0xf2e4c8, 0.72);
            this.drawDashedPolyline(g, pts, 3 * dashScale, 13 * dashScale);
          } else if (isMgv) {
            // 620 MGV Maglev Guideway: thick vivid PURPLE line with gleaming WHITE center!
            g.lineStyle(baseWidth + 3.4 * dashScale, 0x6d28d9, 1.0);
            this.drawSolidPolyline(g, pts);
            g.lineStyle(baseWidth + 1.8 * dashScale, 0x8b5cf6, 1.0);
            this.drawSolidPolyline(g, pts);
            g.lineStyle(Math.max(1.0, baseWidth * 0.52), 0xffffff, 1.0);
            this.drawSolidPolyline(g, pts);
          } else if (isLgv580) {
            // 580 LGV Record Line: LGV DOUBLE PARALLEL RED LINES with gleaming GOLD center line!
            const redSep = Math.max(1.25, baseWidth * 0.7);
            const redW = Math.max(0.95, baseWidth * 0.5);
            g.lineStyle(redW, 0xd9142a, 1.0);
            this.drawParallelOffsets(g, pts, redSep);
            // Gleaming gold center line between the two parallel red LGV rails
            g.lineStyle(Math.max(0.85, baseWidth * 0.42), 0xffd700, 1.0);
            this.drawSolidPolyline(g, pts);
            g.lineStyle(Math.max(0.5, baseWidth * 0.2), 0xfff8c4, 0.85);
            this.drawSolidPolyline(g, pts);
          } else if (isLgv) {
            // Dedicated High-Speed LGV 320: vivid double red rails with warm cream gap
            const redSep = Math.max(1.05, baseWidth * 0.52);
            const redW = Math.max(0.9, baseWidth * 0.46);
            g.lineStyle(redW + 0.7 * dashScale, 0xc41e3a, 1);
            this.drawParallelOffsets(g, pts, redSep);
            g.lineStyle(Math.max(0.65, baseWidth * 0.28), 0xffe066, 0.92);
            this.drawSolidPolyline(g, pts);
            g.lineStyle(Math.max(0.5, baseWidth * 0.22), 0xffffff, 0.72);
            this.drawDashedPolyline(g, pts, 6 * dashScale, 10 * dashScale);
          } else if (isIc) {
            // InterCity 200: steel-blue twin corridor
            g.lineStyle(baseWidth + 0.35 * dashScale, 0x0072b2, 1);
            this.drawSolidPolyline(g, pts);
            g.lineStyle(Math.max(0.65, baseWidth * 0.28), 0xbde8ff, 0.9);
            this.drawDashedPolyline(g, pts, 8 * dashScale, 6 * dashScale);
          } else {
            // Classic Electrified 160: warm amber with cream sleepers
            g.lineStyle(baseWidth, companyCol, 1);
            this.drawSolidPolyline(g, pts);
            g.lineStyle(Math.max(0.65, baseWidth * 0.28), 0xf6e9ce, 0.74);
            this.drawDashedPolyline(g, pts, 3 * dashScale, 7 * dashScale);
          }
        } else {
          // Rival networks: thinner, partly transparent, distinct teal/pink/brown colors underneath player
          const rival = getRivalConfig(this.configBundle, seg.companyId);
          const rWidth = Math.max(1.1, baseWidth * (isMgv ? 0.88 : isLgv ? 0.7 : 0.56));
          g.lineStyle(rWidth + 0.95 * dashScale, isMgv ? 0x2e1065 : 0x1b1510, isMgv ? 0.45 : 0.28);
          if (isNonElec) {
            this.drawDashedPolyline(g, pts, 7 * dashScale, 7 * dashScale);
          } else {
            this.drawSolidPolyline(g, pts);
          }

          g.lineStyle(rWidth, isMgv ? 0x7c3aed : companyCol, isMgv ? 0.8 : isLgv ? 0.72 : 0.58);
          if (isNonElec) {
            this.drawDashedPolyline(g, pts, 6 * dashScale, 6 * dashScale);
          } else if (isMgv) {
            // Rival 620 MGV: thinner semi-transparent purple guideway with soft white center
            this.drawSolidPolyline(g, pts);
            g.lineStyle(Math.max(0.65, rWidth * 0.36), 0xffffff, 0.78);
            this.drawSolidPolyline(g, pts);
          } else if (rival?.lineStyle === 'dotted' && !isLgv) {
            this.drawSolidPolyline(g, pts);
            g.lineStyle(Math.max(0.55, rWidth * 0.42), 0xfff8ea, 0.45);
            this.drawDashedPolyline(g, pts, 3 * dashScale, 5 * dashScale);
          } else if (isLgv580) {
            g.lineStyle(Math.max(0.75, rWidth * 0.48), 0xd9142a, 0.72);
            this.drawParallelOffsets(g, pts, Math.max(0.95, rWidth * 0.54));
            g.lineStyle(Math.max(0.6, rWidth * 0.35), 0xffd700, 0.8);
            this.drawSolidPolyline(g, pts);
          } else if (isLgv) {
            this.drawSolidPolyline(g, pts);
            g.lineStyle(Math.max(0.55, rWidth * 0.3), 0xffffff, 0.55);
            this.drawSolidPolyline(g, pts);
          } else {
            this.drawSolidPolyline(g, pts);
            if (rival?.lineStyle === 'dashed') {
              g.lineStyle(Math.max(0.55, rWidth * 0.34), 0xfff8ea, 0.4);
              this.drawDashedPolyline(g, pts, 6 * dashScale, 5 * dashScale);
            }
          }
        }

        // Tunnel portal markers at mountain midpoints
        if (seg.hasTunnel && pts.length >= 4) {
          const pStart = pts[Math.floor(pts.length * 0.35)];
          const pEnd = pts[Math.floor(pts.length * 0.65)];
          const mR = Math.max(2.0, (isPlayer ? 3.8 : 2.8) * dashScale);
          g.fillStyle(0x2b1d0e, isPlayer ? 0.92 : 0.55);
          g.fillCircle(pStart.x, pStart.y, mR);
          g.fillCircle(pEnd.x, pEnd.y, mR);
          g.lineStyle(Math.max(0.7, 1.1 * dashScale), isPlayer ? 0xf6e9ce : companyCol, isPlayer ? 0.88 : 0.6);
          g.strokeCircle(pStart.x, pStart.y, mR);
          g.strokeCircle(pEnd.x, pEnd.y, mR);
        }
      }
    }
  }

  private renderLockedRegions(state: GameState): void {
    const lockedIds = this.configBundle.world.continents
      .filter((c) => !this.engine.isRegionUnlocked(state, 'player', c.id))
      .map((c) => c.id);
    const key = `${state.mode}|${lockedIds.join(',')}`;
    if (key === this.lastLockedKey) return;
    this.lastLockedKey = key;

    const g = this.lockedRegionGraphics;
    g.clear();
    if (lockedIds.length === 0) return;

    for (const id of lockedIds) {
      const cont = this.configBundle.world.continents.find((c) => c.id === id);
      if (!cont) continue;
      g.fillStyle(0x6c6b5f, 0.20);
      for (const poly of cont.polygons) {
        if (poly.length < 3) continue;
        g.beginPath();
        g.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) g.lineTo(poly[i].x, poly[i].y);
        g.closePath();
        g.fillPath();
      }
      g.lineStyle(1.1, 0x8f5b28, 0.24);
      for (const poly of cont.polygons) {
        if (poly.length < 3) continue;
        this.drawDashedPolyline(g, [...poly, poly[0]], 8, 7);
      }
    }
  }

  private renderCities(state: GameState, view: WorldSceneViewState): void {
    const g = this.cityGraphics;
    const ng = this.nightGlowGraphics;
    g.clear();
    ng.clear();

    const cam = this.cameras.main;
    const zoom = cam.zoom;
    const vw = cam.width;
    const vh = cam.height;
    const midX = cam.midPoint.x;
    const midY = cam.midPoint.y;

    const nightAlpha = view.settings.dayNightEnabled
      ? Math.max(0, Math.sin((state.timeOfDay - 0.55) * Math.PI * 2) * 0.85)
      : 0;

    const playerStations = state.companies.player.stations;
    const unlockedCache = new Map<string, boolean>();
    for (const cont of this.configBundle.world.continents) {
      unlockedCache.set(cont.id, this.engine.isRegionUnlocked(state, 'player', cont.id));
    }

    const labelCandidates: Array<{
      cityId: string;
      label: Phaser.GameObjects.Text;
      priority: number;
      force: boolean;
      locked: boolean;
      screenX: number;
      screenY: number;
      originY: number;
      scale: number;
    }> = [];

    const detailStartZoom = this.configBundle.balance.stationOps.detailZoomThreshold - 0.15;
    const isDetailZoom = zoom >= detailStartZoom;

    for (const city of this.configBundle.world.cities) {
      const st = playerStations[city.id];
      const cityState = state.cities[city.id];
      const festival = (cityState?.festivalBoost ?? 1) > 1.2;
      const isSelected = view.selectedCityId === city.id || view.buildFromCityId === city.id;
      const isHovered = view.hoveredCityId === city.id;
      const isRegionOpen = unlockedCache.get(city.continent) ?? true;
      const waitingTotal = (cityState?.waiting ?? []).reduce((s, w) => s + w.count, 0);
      const cityDetailedStations = this.engine
        .getStationsInCity(state, city.id)
        .filter((node) => this.isCompanyVisible(view, node.companyId));
      const hideDotForDetail = isDetailZoom && cityDetailedStations.length > 0 && !view.buildMode;

      const baseR = city.isHub ? 6.2 : city.population >= 0.6 ? 4.8 : city.population >= 0.25 ? 4.0 : 3.4;
      const radius = baseR + (st ? st.level * 0.75 : 0);

      if (nightAlpha > 0.05) {
        const glowR = radius * (city.isHub ? 3.8 : 2.6);
        ng.fillStyle(0xffcb66, nightAlpha * (st ? 0.36 : isRegionOpen ? 0.16 : 0.08));
        ng.fillCircle(city.x, city.y, glowR);
      }

      if (festival) {
        const pulse = 0.5 + 0.5 * Math.sin(this.weatherTime * 4.5);
        g.lineStyle(2.4, 0xf6b93b, 0.4 + pulse * 0.55);
        g.strokeCircle(city.x, city.y, radius + 5 + pulse * 5);
      }

      if (!hideDotForDetail) {
        if (isSelected || isHovered) {
          g.lineStyle(2.6, isSelected ? 0x5be39d : 0xf6e9ce, 0.96);
          g.strokeCircle(city.x, city.y, radius + 4.2);
        }

        if (st && this.isCompanyVisible(view, 'player')) {
          g.fillStyle(0xe69f00, 1);
          g.lineStyle(2.0, 0x2b1d0e, 1);
          g.fillCircle(city.x, city.y, radius);
          g.strokeCircle(city.x, city.y, radius);
          g.fillStyle(0xf6e9ce, 1);
          g.fillCircle(city.x, city.y, Math.max(1.8, radius * 0.36));
          // Subtle extra-station ring pip when player operates multiple stations in this city
          const playerNodeCount = cityDetailedStations.filter((n) => n.companyId === 'player').length;
          if (playerNodeCount > 1) {
            g.lineStyle(1.3, 0xf6e9ce, 0.92);
            g.strokeCircle(city.x, city.y, radius + 2.3);
          }
        } else if (!isRegionOpen) {
          // Subtle locked international marker: clickable to preview/unlock
          g.fillStyle(0xc8c3ad, 0.92);
          g.lineStyle(1.6, 0x8f5b28, 0.88);
          g.fillCircle(city.x, city.y, radius);
          g.strokeCircle(city.x, city.y, radius);
          if (city.isHub) {
            g.lineStyle(1.1, 0x2b1d0e, 0.5);
            g.strokeCircle(city.x, city.y, radius + 2.2);
          }
        } else {
          let rivalOwner: CompanyId | null = null;
          for (const rId of ['ironclad', 'atlas', 'emerald'] as const) {
            if (this.isCompanyVisible(view, rId) && state.companies[rId]?.stations[city.id]) {
              rivalOwner = rId;
              break;
            }
          }
          g.fillStyle(rivalOwner ? this.hexToInt(this.getCompanyColor(rivalOwner)) : 0xf6e9ce, 1);
          g.lineStyle(1.6, 0x2b1d0e, 0.9);
          g.fillCircle(city.x, city.y, radius);
          g.strokeCircle(city.x, city.y, radius);
        }

        if (st && waitingTotal >= 15) {
          const px = city.x + radius + 1.2;
          const py = city.y - radius - 0.5;
          g.fillStyle(0x2b1d0e, 0.95);
          g.fillCircle(px, py, 3.3);
          g.fillStyle(waitingTotal > 90 ? 0xff9f43 : 0x5be39d, 1);
          g.fillCircle(px, py, 2.0);
        }
      }

      const label = this.cityLabels.get(city.id);
      if (!label) continue;

      // Zoom-level visibility tiers so 270 European cities never clutter the map
      const force = Boolean(isSelected || isHovered);
      const passesZoom =
        force ||
        Boolean(st) ||
        festival ||
        city.isHub ||
        (zoom >= 0.72 && city.population >= 0.45) ||
        (zoom >= 1.05 && city.population >= 0.16) ||
        zoom >= 1.45;

      if (!passesZoom) {
        label.setVisible(false);
        continue;
      }

      // Position city title cleanly above ALL visible stations in this city at detail zoom (never covering headhouses!)
      let labelX = city.x;
      let labelY = city.y + 11;
      let originY = 0;
      if (hideDotForDetail && cityDetailedStations.length > 0) {
        const vScale = getStationVisualScale(zoom);
        let minTopY = Infinity;
        let sumX = 0;
        for (const n of cityDetailedStations) {
          const p = getStationWorldPos(this.configBundle, n);
          const m = getStationCanonicalMetrics(n);
          const rotExtentY =
            Math.abs(Math.sin(n.angle)) * (m.halfL + 1.8) * vScale +
            Math.abs(Math.cos(n.angle)) * (m.halfW + 1.5) * vScale;
          minTopY = Math.min(minTopY, p.y - rotExtentY);
          sumX += p.x;
        }
        labelX = sumX / cityDetailedStations.length;
        labelY = minTopY - 4.5 / Math.max(1, zoom * 0.6);
        originY = 1;
      }
      label.setOrigin(0.5, originY);
      label.setPosition(labelX, labelY);

      const sx = (labelX - midX) * zoom + vw * 0.5;
      const sy = (labelY - midY) * zoom + vh * 0.5;
      if (sx < -120 || sx > vw + 120 || sy < -60 || sy > vh + 60) {
        label.setVisible(false);
        continue;
      }

      const priority =
        (isSelected ? 10000 : 0) +
        (isHovered ? 9000 : 0) +
        (st ? 5000 : 0) +
        (festival ? 4000 : 0) +
        (city.isHub ? 3000 : 0) +
        city.population * 100 +
        (isRegionOpen ? 20 : 0);

      labelCandidates.push({
        cityId: city.id,
        label,
        priority,
        force,
        locked: !isRegionOpen,
        screenX: sx,
        screenY: sy,
        originY,
        scale: Phaser.Math.Clamp(1 / Math.pow(zoom, 0.48), 0.56, 1.62),
      });
    }

    // Greedy screen-space bounding-box collision culling: highest-priority city labels win cleanly
    labelCandidates.sort((a, b) => b.priority - a.priority);
    const placed: Array<{ l: number; r: number; t: number; b: number }> = [];
    const padX = 4;
    const padY = 2;

    for (const c of labelCandidates) {
      const boxW = c.label.width * c.scale * zoom + padX * 2;
      const boxH = c.label.height * c.scale * zoom + padY * 2;
      const l = c.screenX - boxW * 0.5;
      const r = c.screenX + boxW * 0.5;
      const t = c.originY === 1 ? c.screenY - boxH + padY : c.screenY - padY;
      const b = c.originY === 1 ? c.screenY + padY : c.screenY + boxH - padY;

      let collides = false;
      if (!c.force) {
        for (const p of placed) {
          if (l < p.r && r > p.l && t < p.b && b > p.t) {
            collides = true;
            break;
          }
        }
      }

      if (collides) {
        c.label.setVisible(false);
      } else {
        c.label.setVisible(true);
        c.label.setScale(c.scale);
        c.label.setAlpha(c.locked ? 0.78 : 1.0);
        placed.push({ l, r, t, b });
      }
    }
    this.placedCityLabelRects = placed;

    for (const rl of this.regionLabels) {
      const isOpen = unlockedCache.get(rl.id) ?? true;
      rl.text.setVisible(zoom < 1.9);
      rl.text.setAlpha(
        isOpen
          ? Phaser.Math.Clamp(0.45 - zoom * 0.16, 0.1, 0.34)
          : Phaser.Math.Clamp(0.58 - zoom * 0.14, 0.22, 0.48)
      );
    }
    for (const nl of this.neighborLabels) {
      nl.setVisible(zoom < 1.75);
      nl.setAlpha(Phaser.Math.Clamp(0.55 - zoom * 0.18, 0.18, 0.45));
    }
  }

  /**
   * Draws individual stations (platforms, parallel tracks, train sheds, through vs terminus buffer stops,
   * local track feeder spurs, and relocate preview) in the vintage atlas map style when zoomed in.
   */
  private renderDetailedStations(state: GameState, view: WorldSceneViewState): void {
    const g = this.stationGraphics;
    g.clear();
    this.renderedStationHitPts.length = 0;

    const cam = this.cameras.main;
    const zoom = cam.zoom;
    const detailThreshold = this.configBundle.balance.stationOps.detailZoomThreshold;
    const startZoom = detailThreshold - 0.15;
    const nodes = state.stationNodes ?? [];

    const relocating = view.relocatingStationId
      ? this.engine.getStationById(state, view.relocatingStationId)
      : undefined;

    if (zoom < startZoom && !relocating) {
      for (const lbl of this.stationLabels.values()) lbl.setVisible(false);
      return;
    }

    const alpha = relocating
      ? 1.0
      : Phaser.Math.Clamp((zoom - startZoom) / 0.28, 0.38, 1.0);
    const vw = cam.width;
    const vh = cam.height;
    const midX = cam.midPoint.x;
    const midY = cam.midPoint.y;
    const activeLabelIds = new Set<string>();

    // Determine visible cities on screen
    const visibleStations = nodes.filter((st) => {
      if (!this.isCompanyVisible(view, st.companyId)) return false;
      const pos = getStationWorldPos(this.configBundle, st);
      const sx = (pos.x - midX) * zoom + vw * 0.5;
      const sy = (pos.y - midY) * zoom + vh * 0.5;
      return sx >= -160 && sx <= vw + 160 && sy >= -120 && sy <= vh + 120;
    });

    // Draw faint urban district halo ONLY for the currently selected or relocating city
    const focusCityId = relocating?.cityId ?? view.selectedCityId;
    if (focusCityId) {
      const city = getCityById(this.configBundle, focusCityId);
      const inCity = visibleStations.filter((n) => n.cityId === focusCityId);
      if (city && inCity.length > 0 && !relocating) {
        const ringR = Math.max(
          18,
          inCity.reduce((m, n) => Math.max(m, Math.hypot(n.offsetX, n.offsetY) + 12), 18)
        );
        g.fillStyle(0xd9c7a3, 0.08 * alpha);
        g.fillCircle(city.x, city.y, ringR);
        g.lineStyle(0.8, 0x7c5a37, 0.14 * alpha);
        g.strokeCircle(city.x, city.y, ringR);
      }
    }

    const vScale = getStationVisualScale(zoom);

    // Draw relocation radius ring & reconnected ghost tracks BEFORE station shapes
    if (relocating) {
      const city = getCityById(this.configBundle, relocating.cityId);
      if (city) {
        const maxR = this.configBundle.balance.stationOps.maxOffsetRadius;
        g.fillStyle(0x5be39d, 0.1);
        g.fillCircle(city.x, city.y, maxR);
        g.lineStyle(1.6, 0x1b5e3c, 0.78);
        g.strokeCircle(city.x, city.y, maxR);

        if (view.relocatePreviewOffset) {
          const px = city.x + view.relocatePreviewOffset.x;
          const py = city.y + view.relocatePreviewOffset.y;
          const ghostSt: DetailedStation = {
            ...relocating,
            offsetX: view.relocatePreviewOffset.x,
            offsetY: view.relocatePreviewOffset.y,
          };
          // Dashed preview curves connecting only tracks anchored to this station via exact portals
          const connTracks = state.tracks.filter((t) => {
            if (t.companyId !== relocating.companyId) return false;
            if (t.cityA !== city.id && t.cityB !== city.id) return false;
            const otherId = t.cityA === city.id ? t.cityB : t.cityA;
            return this.engine.getStationForTrackEndpoint(state, relocating.companyId, city.id, otherId)?.id === relocating.id;
          });
          g.lineStyle(Math.max(1.2, 2.0 * vScale), 0x059669, 0.9);
          for (const seg of connTracks) {
            const otherId = seg.cityA === city.id ? seg.cityB : seg.cityA;
            const otherSt = this.engine.getStationForTrackEndpoint(state, relocating.companyId, otherId, city.id);
            if (!otherSt) continue;
            const previewPts = this.engine.getStationWaypointsForLeg(ghostSt, otherSt, 0);
            this.drawDashedPolyline(g, previewPts, 4, 3);
          }
          // Ghost station blueprint at candidate offset
          this.drawStationFootprint(g, ghostSt, px, py, 0x10b981, 0.68, true, false, vScale);
        }
      }
    }

    // Draw player stations on top of rivals for crisp legibility
    const ordered = [...visibleStations].sort((a, b) => {
      if (a.companyId === 'player' && b.companyId !== 'player') return 1;
      if (a.companyId !== 'player' && b.companyId === 'player') return -1;
      return a.id.localeCompare(b.id);
    });

    const labelScale = Phaser.Math.Clamp(0.84 / Math.pow(zoom, 0.58), 0.3, 0.8);
    const labelJobs: Array<{
      st: DetailedStation;
      pos: Point2D;
      lbl: Phaser.GameObjects.Text;
      isSelected: boolean;
      isPlayer: boolean;
      priority: number;
      yOff: number;
    }> = [];

    const textRes = this.getTextResolution();
    for (const st of ordered) {
      const pos = getStationWorldPos(this.configBundle, st);
      const companyCol = this.hexToInt(this.getCompanyColor(st.companyId));
      const isSelected = view.selectedStationId === st.id || view.relocatingStationId === st.id;
      const isPlayer = st.companyId === 'player';

      this.drawStationFootprint(g, st, pos.x, pos.y, companyCol, alpha, false, isSelected, vScale);
      const metrics = getStationCanonicalMetrics(st);
      const hitR = Math.max(7, (metrics.halfL * 0.85 + metrics.halfW) * vScale);
      this.renderedStationHitPts.push({ stationId: st.id, cityId: st.cityId, x: pos.x, y: pos.y, r: hitR });

      activeLabelIds.add(st.id);
      let lbl = this.stationLabels.get(st.id);
      if (!lbl) {
        lbl = this.add
          .text(pos.x, pos.y, '', {
            fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
            fontSize: '9px',
            fontStyle: '700',
            color: '#2B1D0E',
            backgroundColor: 'rgba(250, 241, 222, 0.94)',
            padding: { x: 3, y: 1 },
            resolution: textRes,
          })
          .setOrigin(0.5, 0)
          .setDepth(23);
        this.stationLabels.set(st.id, lbl);
      }

      const typeTag = st.stationType === 'terminus' ? 'TERM' : '⇄';
      const labelText = `${st.name} · ${st.platforms}P · ${typeTag}`;
      if (lbl.text !== labelText) lbl.setText(labelText);
      const yOff = (metrics.halfW + 3.2) * vScale;
      lbl.setScale(labelScale);
      lbl.setColor(isSelected ? '#0b4a2f' : isPlayer ? '#2B1D0E' : '#4a3d31');
      const priority = (isSelected ? 1000 : 0) + (isPlayer ? 500 : 0) + st.level * 10;
      labelJobs.push({ st, pos, lbl, isSelected, isPlayer, priority, yOff });
    }

    // Place highest-priority station labels first (selected > player > rivals) while avoiding city labels & siblings!
    labelJobs.sort((a, b) => b.priority - a.priority);
    const labelPlaced: Array<{ l: number; r: number; t: number; b: number }> = [...this.placedCityLabelRects];
    const padX = 5;
    const padY = 3;

    for (const job of labelJobs) {
      const boxW = job.lbl.width * labelScale * zoom + padX * 2;
      const boxH = job.lbl.height * labelScale * zoom + padY * 2;
      const metrics = getStationCanonicalMetrics(job.st);
      const sideOff = (metrics.halfL * 0.65 + metrics.halfW + 3.0) * vScale;
      const candidates = [
        { originX: 0.5, originY: 0, worldX: job.pos.x, worldY: job.pos.y + job.yOff },
        { originX: 0.5, originY: 1, worldX: job.pos.x, worldY: job.pos.y - job.yOff - 1.5 },
        { originX: 0, originY: 0.5, worldX: job.pos.x + sideOff, worldY: job.pos.y },
        { originX: 1, originY: 0.5, worldX: job.pos.x - sideOff, worldY: job.pos.y },
      ];
      let chosen: {
        originX: number;
        originY: number;
        worldX: number;
        worldY: number;
        rect: { l: number; r: number; t: number; b: number };
      } | null = null;
      for (const cand of candidates) {
        const sx = (cand.worldX - midX) * zoom + vw * 0.5;
        const sy = (cand.worldY - midY) * zoom + vh * 0.5;
        const l = cand.originX === 0 ? sx - padX : cand.originX === 1 ? sx - boxW + padX : sx - boxW * 0.5;
        const r = l + boxW;
        const t = cand.originY === 0 ? sy - padY : cand.originY === 1 ? sy - boxH + padY : sy - boxH * 0.5;
        const b = t + boxH;
        const rect = { l, r, t, b };
        const collides = labelPlaced.some((p) => rect.l < p.r && rect.r > p.l && rect.t < p.b && rect.b > p.t);
        if (!collides) {
          chosen = { ...cand, rect };
          break;
        }
      }

      if (chosen) {
        job.lbl.setOrigin(chosen.originX, chosen.originY);
        job.lbl.setPosition(chosen.worldX, chosen.worldY);
        job.lbl.setVisible(true);
        job.lbl.setAlpha(alpha);
        labelPlaced.push(chosen.rect);
      } else if (job.isSelected || job.isPlayer) {
        // Fallback for player/selected station if screen is very tight: keep visible neatly right-aligned or below
        const cand = candidates[job.st.stationType === 'terminus' ? 2 : 0];
        const sx = (cand.worldX - midX) * zoom + vw * 0.5;
        const sy = (cand.worldY - midY) * zoom + vh * 0.5;
        const l = cand.originX === 0 ? sx - padX : sx - boxW * 0.5;
        const t = cand.originY === 0 ? sy - padY : sy - boxH * 0.5;
        job.lbl.setOrigin(cand.originX, cand.originY);
        job.lbl.setPosition(cand.worldX, cand.worldY);
        job.lbl.setVisible(true);
        job.lbl.setAlpha(job.isSelected ? 1.0 : alpha);
        labelPlaced.push({ l, r: l + boxW, t, b: t + boxH });
      } else {
        job.lbl.setVisible(false);
      }
    }

    for (const [id, lbl] of this.stationLabels) {
      if (!activeLabelIds.has(id)) lbl.setVisible(false);
    }
  }

  private drawStationFootprint(
    g: Phaser.GameObjects.Graphics,
    st: DetailedStation,
    cx: number,
    cy: number,
    companyCol: number,
    alpha: number,
    isGhost: boolean,
    isSelected: boolean,
    vScale: number
  ): void {
    const cos = Math.cos(st.angle);
    const sin = Math.sin(st.angle);
    const pt = (lx: number, ly: number): Point2D => ({
      x: cx + lx * cos - ly * sin,
      y: cy + lx * sin + ly * cos,
    });
    const fillQuad = (x0: number, y0: number, x1: number, y1: number) => {
      const a = pt(x0, y0);
      const b = pt(x1, y0);
      const c = pt(x1, y1);
      const d = pt(x0, y1);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(c.x, c.y);
      g.lineTo(d.x, d.y);
      g.closePath();
      g.fillPath();
    };
    const strokeQuad = (x0: number, y0: number, x1: number, y1: number) => {
      const a = pt(x0, y0);
      const b = pt(x1, y0);
      const c = pt(x1, y1);
      const d = pt(x0, y1);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(c.x, c.y);
      g.lineTo(d.x, d.y);
      g.closePath();
      g.strokePath();
    };

    // Shared canonical geometry scaled smoothly by zoom so stations stay compact & crisp at close zoom
    const metrics = getStationCanonicalMetrics(st);
    const visualTracks = metrics.visualTracks;
    const halfL = metrics.halfL * vScale;
    const lanePitch = metrics.lanePitch * vScale;
    const halfW = metrics.halfW * vScale;
    const isTerminus = st.stationType === 'terminus';

    // Selection glow ring
    if (isSelected) {
      g.fillStyle(0x5be39d, 0.22 * alpha);
      fillQuad(-halfL - 2.4 * vScale, -halfW - 2.1 * vScale, halfL + 2.4 * vScale, halfW + 2.1 * vScale);
      g.lineStyle(Math.max(0.9, 1.45 * vScale), 0x10b981, 0.96 * alpha);
      strokeQuad(-halfL - 2.0 * vScale, -halfW - 1.7 * vScale, halfL + 2.0 * vScale, halfW + 1.7 * vScale);
    }

    // Soft drop shadow + gravel trackbed apron
    if (!isGhost) {
      g.fillStyle(0x2b1d0e, 0.18 * alpha);
      fillQuad(-halfL - 0.5 * vScale, -halfW + 0.15 * vScale, halfL + 0.9 * vScale, halfW + 1.1 * vScale);
    }
    g.fillStyle(isGhost ? 0xd1fae5 : 0x4b3b2c, (isGhost ? 0.5 : 0.92) * alpha);
    fillQuad(-halfL - 0.6 * vScale, -halfW, halfL + 0.6 * vScale, halfW);
    g.lineStyle(Math.max(0.55, 0.85 * vScale), isGhost ? 0x059669 : 0x2b1d0e, 0.95 * alpha);
    strokeQuad(-halfL - 0.6 * vScale, -halfW, halfL + 0.6 * vScale, halfW);

    // Individual parallel tracks & warm parchment passenger platforms
    for (let i = 0; i < visualTracks; i++) {
      const ty = (i - (visualTracks - 1) * 0.5) * lanePitch;
      // Approach rails meet exact portal ends cleanly (open throat at +halfL for terminus!)
      const leftExt = isTerminus ? -halfL + 1.3 * vScale : -halfL - 1.6 * vScale;
      const rightExt = halfL + 1.6 * vScale;
      const r0 = pt(leftExt, ty);
      const r1 = pt(rightExt, ty);
      g.lineStyle(Math.max(0.55, 0.85 * vScale), isGhost ? 0x065f46 : 0x1f160d, 0.96 * alpha);
      g.lineBetween(r0.x, r0.y, r1.x, r1.y);
      g.lineStyle(Math.max(0.22, 0.32 * vScale), isGhost ? 0xffffff : 0xdccbb0, 0.85 * alpha);
      g.lineBetween(r0.x, r0.y, r1.x, r1.y);

      // Platform slab between tracks
      if (i < visualTracks - 1) {
        const py = ty + lanePitch * 0.5;
        g.fillStyle(isGhost ? 0xa7f3d0 : 0xf4e8ce, 0.96 * alpha);
        fillQuad(
          -halfL + (isTerminus ? 1.5 : 0.45) * vScale,
          py - 0.46 * vScale,
          halfL - 0.45 * vScale,
          py + 0.46 * vScale
        );
        // Brass/company platform edge stripe on larger stations
        if (st.level >= 3 && !isGhost) {
          const e0 = pt(-halfL + 1.5 * vScale, py);
          const e1 = pt(halfL - 0.9 * vScale, py);
          g.lineStyle(Math.max(0.24, 0.36 * vScale), companyCol, 0.72 * alpha);
          g.lineBetween(e0.x, e0.y, e1.x, e1.y);
        }
      }

      // Red dead-end buffer stop on every bay of a Terminus station!
      if (isTerminus && !isGhost) {
        const buf = pt(-halfL + 1.45 * vScale, ty);
        g.fillStyle(0xc41e3a, 0.98 * alpha);
        g.fillCircle(buf.x, buf.y, Math.max(0.35, 0.54 * vScale));
      }
    }

    // Outer side platforms (top & bottom)
    for (const side of [-1, 1]) {
      const py = side * (halfW - 0.55 * vScale);
      g.fillStyle(isGhost ? 0xa7f3d0 : 0xf4e8ce, 0.95 * alpha);
      fillQuad(
        -halfL + (isTerminus ? 1.35 : 0.35) * vScale,
        py - 0.42 * vScale,
        halfL - 0.35 * vScale,
        py + 0.42 * vScale
      );
    }

    // Architectural roof / station hall distinguishes Terminus vs Through AND station level!
    if (isTerminus) {
      // Iconic U-shaped headhouse terminal capping the dead end (-halfL)
      g.fillStyle(companyCol, 0.96 * alpha);
      fillQuad(-halfL - 1.3 * vScale, -halfW - 0.5 * vScale, -halfL + 1.25 * vScale, halfW + 0.5 * vScale);
      g.lineStyle(Math.max(0.55, 0.85 * vScale), 0x2b1d0e, 0.95 * alpha);
      strokeQuad(-halfL - 1.3 * vScale, -halfW - 0.5 * vScale, -halfL + 1.25 * vScale, halfW + 0.5 * vScale);
      g.fillStyle(0xfff5dc, 0.92 * alpha);
      fillQuad(-halfL - 0.65 * vScale, -halfW * 0.64, -halfL + 0.6 * vScale, halfW * 0.64);
    } else {
      // Through station: central overpass concourse + side station pavilion
      const shedHalfL = st.level >= 4 ? halfL * 0.66 : st.level >= 2 ? halfL * 0.46 : 1.9 * vScale;
      if (st.level >= 2) {
        g.fillStyle(0xfff5dc, 0.36 * alpha);
        fillQuad(-shedHalfL, -halfW + 0.25 * vScale, shedHalfL, halfW - 0.25 * vScale);
        g.lineStyle(Math.max(0.42, 0.6 * vScale), companyCol, 0.82 * alpha);
        strokeQuad(-shedHalfL, -halfW + 0.25 * vScale, shedHalfL, halfW - 0.25 * vScale);
      }
      g.fillStyle(companyCol, 0.96 * alpha);
      fillQuad(-2.0 * vScale, -halfW - 1.15 * vScale, 2.0 * vScale, -halfW + 0.1 * vScale);
      g.lineStyle(Math.max(0.52, 0.8 * vScale), 0x2b1d0e, 0.95 * alpha);
      strokeQuad(-2.0 * vScale, -halfW - 1.15 * vScale, 2.0 * vScale, -halfW + 0.1 * vScale);
      g.fillStyle(0xfff5dc, 0.9 * alpha);
      fillQuad(-1.1 * vScale, -halfW - 0.8 * vScale, 1.1 * vScale, -halfW - 0.25 * vScale);
    }

    // Grand train-shed rib arches on Lv 4–5 hubs
    if (st.level >= 4 && !isGhost) {
      const archCount = st.level === 5 ? 4 : 3;
      g.lineStyle(Math.max(0.4, 0.6 * vScale), 0xfff8e7, 0.65 * alpha);
      for (let i = 0; i < archCount; i++) {
        const ax = -halfL * 0.45 + (i / (archCount - 1)) * (halfL * 0.9);
        const a0 = pt(ax, -halfW + 0.3 * vScale);
        const a1 = pt(ax, halfW - 0.3 * vScale);
        g.lineBetween(a0.x, a0.y, a1.x, a1.y);
      }
    }
  }

  /**
   * Renders every running train as an articulated top-down multi-car consist that bends accurately
   * around spline track curves, distinguishes model silhouette & exact car count, and stays legible
   * at EVERY zoom level.
   */
  private renderTrains(state: GameState, view: WorldSceneViewState, dt: number): void {
    const g = this.trainGraphics;
    g.clear();
    this.renderedTrainHitPts.length = 0;

    const zoom = this.cameras.main.zoom;
    // Smooth zoom-adaptive scale: bold & visible zoomed out, compact & crisp inside station platforms zoomed in
    const sc = Phaser.Math.Clamp(1.0 / Math.pow(zoom, 0.62), 0.44, 1.95);
    const nightHeadlights =
      view.settings.dayNightEnabled && Math.sin((state.timeOfDay - 0.55) * Math.PI * 2) > 0;

    let selectedTagPos: { x: number; y: number; text: string } | null = null;

    for (const tr of state.trains) {
      if (!tr.routeId) continue; // Parked trains wait inside depot
      if (!this.isCompanyVisible(view, tr.companyId)) continue;
      const model = getTrainConfig(this.configBundle, tr.modelId);
      if (!model) continue;

      const isSelected = view.selectedTrainId === tr.id;
      const isPlayer = tr.companyId === 'player';
      const companyCol = this.hexToInt(this.getCompanyColor(tr.companyId));
      const primaryCol = this.hexToInt(model.colorAccent);
      const secondaryCol = this.hexToInt(model.liverySecondary);
      const stripeCol = this.hexToInt(model.liveryStripe);

      // Look up actual route-leg stations & exact track spline (with rival lane offset if shared!)
      const seg = getTrackBetween(state, tr.companyId, tr.currentCityId, tr.targetCityId);
      const laneOffset = seg ? this.getCorridorLaneOffset(state, view, seg, zoom) : 0;
      const route = state.routes.find((r) => r.id === tr.routeId);
      const fromSt =
        (route?.stationIds ? this.engine.getStationById(state, route.stationIds[tr.stopIndex]) : undefined) ??
        this.engine.getPrimaryStationInCity(state, tr.companyId, tr.currentCityId);
      let toSt: DetailedStation | undefined;
      if (route?.stationIds && route.stationIds.length === route.cityIds.length) {
        const toIdx = route.cityIds.indexOf(tr.targetCityId);
        if (toIdx >= 0) toSt = this.engine.getStationById(state, route.stationIds[toIdx]);
      }
      if (!toSt) {
        toSt = this.engine.getPrimaryStationInCity(state, tr.companyId, tr.targetCityId);
      }

      let spline: CachedSpline | null = null;
      let forwardOnSpline = true;
      if (fromSt && toSt && fromSt.id !== toSt.id) {
        spline = this.getLegSpline(fromSt, toSt, laneOffset);
        forwardOnSpline = fromSt.cityId <= toSt.cityId;
      } else if (seg) {
        if (Math.abs(laneOffset) >= 0.05) {
          const pts = this.buildOffsetWaypoints(seg, laneOffset);
          const cumLen: number[] = [0];
          let total = 0;
          for (let i = 1; i < pts.length; i++) {
            total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            cumLen.push(total);
          }
          spline = { pts, cumLen, totalLen: Math.max(1, total) };
        } else {
          spline = this.getSpline(seg);
        }
        forwardOnSpline = seg.cityA === tr.currentCityId;
      }

      const isStoppedAtStation = Boolean(fromSt && (tr.dwellTimer > 0 || tr.segmentProgress < 0.005));
      const noseDist = spline
        ? (forwardOnSpline ? tr.segmentProgress : 1 - tr.segmentProgress) * spline.totalLen
        : 0;
      const dirSign = forwardOnSpline ? 1 : -1;

      const headSample = spline && !isStoppedAtStation ? this.sampleSplineAtDist(spline, noseDist) : null;
      let headX = headSample ? headSample.x : tr.x;
      let headY = headSample ? headSample.y : tr.y;
      let headAng = headSample ? (forwardOnSpline ? headSample.angle : headSample.angle + Math.PI) : tr.angle;
      if (isStoppedAtStation && fromSt) {
        const pos = getStationWorldPos(this.configBundle, fromSt);
        headX = pos.x;
        headY = pos.y;
        headAng = fromSt.angle;
      }

      // Steam billowing plumes, light diesel/turbine exhaust, zero smoke for electric TGVs/EMUs unless broken down
      if (state.speed > 0 && !view.settings.reducedMotion) {
        const isSteam = model.powerType === 'steam';
        const isDiesel = model.powerType === 'diesel' || model.powerType === 'turbine';
        const shouldSmoke =
          tr.brokenDown ||
          (isSteam && tr.speedKmh > 4) ||
          (isDiesel && tr.speedKmh > 12);
        const spawnProb = tr.brokenDown ? 0.3 : isSteam ? 0.24 : model.powerType === 'turbine' ? 0.14 : 0.08;
        if (shouldSmoke && Math.random() < spawnProb) {
          this.smoke.push({
            x: headX + Math.cos(headAng) * (isSteam ? 2 : -3) * sc,
            y: headY + Math.sin(headAng) * (isSteam ? 2 : -3) * sc - 2,
            vx: (Math.random() - 0.5) * (isSteam ? 8 : 5),
            vy: (isSteam ? -11 : -8) - Math.random() * 6,
            life: 0,
            maxLife: tr.brokenDown ? 1.0 : isSteam ? 1.0 : 0.65,
            size: tr.brokenDown ? 3.2 * sc : isSteam ? 2.8 * sc : 1.7 * sc,
            dark: tr.brokenDown,
          });
        }
      }

      const carCount = Math.max(1, model.cars);
      // Visual car size tuned for recognizability at every zoom level (double-deck, 20-car KTX/Eurostar & V150 clearly distinct)
      const isLongSet = carCount >= 18;
      const isShortUnit = carCount >= 12;
      const baseCarLen = isLongSet ? 3.7 : isShortUnit ? 4.4 : carCount === 1 ? 8.8 : model.silhouette === 'regio2n' ? 5.2 : 5.4;
      const gap = model.isLocoHauled ? 1.25 : isLongSet ? 0.55 : 0.72;
      const rawPitch = (baseCarLen + gap) * sc;
      // Keep long consists cleanly tucked within short track stubs when zoomed far out
      const maxSpan = spline ? Math.max(12 * sc, spline.totalLen * 0.78) : rawPitch * carCount;
      const pitch = Math.min(rawPitch, maxSpan / Math.max(1, carCount - 0.35));
      const carLen = Math.max(2.3 * sc, pitch - gap * sc * (pitch / rawPitch));
      const halfWid = (model.doubleDeck ? 2.85 : 2.35) * sc;

      // Subtle beacon ring behind moving trains when zoomed far out so none disappear!
      if (zoom < 0.72) {
        g.fillStyle(companyCol, isPlayer ? 0.3 : 0.34);
        g.fillCircle(headX, headY, 7.8 * sc);
      }

      // Selection highlight around whole lead end
      if (isSelected) {
        const pulse = 0.75 + 0.25 * Math.sin(this.weatherTime * 6);
        g.lineStyle(2.4, 0x5be39d, pulse);
        g.strokeCircle(headX, headY, Math.max(9.5 * sc, 11));
        const shortName = model.name
          .replace(/^(Alstom|Bombardier|Siemens|CAF|SNCF|Korail|Amtrak|Thalys)\s+/i, '')
          .replace(/^(Coradia|TGV)\s+/i, (m) => (m.startsWith('TGV') ? 'TGV ' : ''))
          .split(' (')[0]
          .split(' +')[0];
        selectedTagPos = {
          x: headX,
          y: headY - 10 * sc,
          text: `${shortName} · ${Math.round(tr.speedKmh)} km/h`,
        };
      }

      // Draw rear-to-front so lead nose & headlight sit crisp on top!
      const vScale = getStationVisualScale(zoom);
      const stopMetrics = isStoppedAtStation && fromSt ? getStationCanonicalMetrics(fromSt) : null;
      const stopSpan = stopMetrics ? Math.max(4, (stopMetrics.halfL - 1.2) * 1.8 * vScale) : 0;
      const stopPitch = isStoppedAtStation && carCount > 1 ? Math.min(pitch, stopSpan / (carCount - 1)) : pitch;
      const stopCarLen = isStoppedAtStation ? Math.max(1.8 * sc, Math.min(carLen, stopPitch * 0.88)) : carLen;

      for (let i = carCount - 1; i >= 0; i--) {
        const backOffset = i * pitch;
        let cx = headX;
        let cy = headY;
        let ang = headAng;
        if (isStoppedAtStation) {
          const shift = ((carCount - 1) * 0.5 - i) * stopPitch;
          cx = headX + Math.cos(headAng) * shift;
          cy = headY + Math.sin(headAng) * shift;
          ang = headAng;
        } else if (spline) {
          const targetD = noseDist - dirSign * backOffset;
          const clampedD = Math.max(0, Math.min(spline.totalLen, targetD));
          const pt = this.sampleSplineAtDist(spline, clampedD);
          cx = pt.x;
          cy = pt.y;
          ang = forwardOnSpline ? pt.angle : pt.angle + Math.PI;
          const overflow = targetD - clampedD;
          if (Math.abs(overflow) > 0.1) {
            cx += Math.cos(ang) * overflow * dirSign;
            cy += Math.sin(ang) * overflow * dirSign;
          }
        } else {
          cx = headX - Math.cos(headAng) * backOffset;
          cy = headY - Math.sin(headAng) * backOffset;
        }

        // Register generous tap target on every car
        this.renderedTrainHitPts.push({
          trainId: tr.id,
          x: cx,
          y: cy,
          r: Math.max(9, (stopCarLen * 0.7 + halfWid * 1.4) / Math.pow(zoom, 0.25)),
        });

        const isFrontCar = i === 0;
        const isRearCar = i === carCount - 1;
        const isPowerCar =
          (model.hasPowerCars && (isFrontCar || isRearCar)) ||
          (model.isLocoHauled && isFrontCar);

        // Keep authentic train-type livery colors on ALL trains; rivals show a bold company-color outline!
        this.drawTrainCar(
          g,
          cx,
          cy,
          ang,
          stopCarLen,
          halfWid,
          model,
          isFrontCar,
          isRearCar,
          isPowerCar,
          i,
          primaryCol,
          secondaryCol,
          stripeCol,
          companyCol,
          !isPlayer
        );
      }

      // Glowing headlight cone at lead nose (bright warm beam at night!)
      const noseDistShift = isStoppedAtStation ? ((carCount - 1) * 0.5) * stopPitch : 0;
      const noseX = headX + Math.cos(headAng) * (noseDistShift + stopCarLen * 0.56);
      const noseY = headY + Math.sin(headAng) * (noseDistShift + stopCarLen * 0.56);
      if (nightHeadlights && !tr.brokenDown) {
        const beamLen = 14 * sc;
        const spread = 0.26;
        g.fillStyle(0xfff3b0, 0.34);
        g.beginPath();
        g.moveTo(noseX, noseY);
        g.lineTo(
          noseX + Math.cos(headAng - spread) * beamLen,
          noseY + Math.sin(headAng - spread) * beamLen
        );
        g.lineTo(
          noseX + Math.cos(headAng + spread) * beamLen,
          noseY + Math.sin(headAng + spread) * beamLen
        );
        g.closePath();
        g.fillPath();
      }
      g.fillStyle(nightHeadlights ? 0xfff5c0 : 0xffffff, 0.96);
      g.fillCircle(noseX, noseY, (nightHeadlights ? 2.1 : 1.3) * sc);

      // Breakdown hazard badge
      if (tr.brokenDown) {
        const pulse = 0.5 + 0.5 * Math.sin(this.weatherTime * 8);
        g.fillStyle(0xff5722, 0.8 + pulse * 0.2);
        g.fillCircle(headX, headY - 9 * sc, 4.8 * sc);
        g.lineStyle(1.4, 0x2b1d0e, 1);
        g.strokeCircle(headX, headY - 9 * sc, 4.8 * sc);
      }
    }

    if (selectedTagPos) {
      this.trainTagText.setText(selectedTagPos.text);
      this.trainTagText.setPosition(selectedTagPos.x, selectedTagPos.y);
      this.trainTagText.setScale(Phaser.Math.Clamp(1 / Math.pow(zoom, 0.45), 0.58, 1.35));
      this.trainTagText.setVisible(true);
    } else {
      this.trainTagText.setVisible(false);
    }
    void dt;
  }

  private drawTrainCar(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    ang: number,
    len: number,
    halfWid: number,
    model: TrainConfig,
    isFront: boolean,
    isRear: boolean,
    isPowerCar: boolean,
    carIndex: number,
    primaryCol: number,
    secondaryCol: number,
    stripeCol: number,
    companyCol: number,
    isRival = false
  ): void {
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const nx = -sin;
    const ny = cos;

    const pt = (along: number, across: number) => ({
      x: cx + cos * along + nx * across,
      y: cy + sin * along + ny * across,
    });

    const sil = model.silhouette;
    const isSteamLoco = (sil === 'steam_141r' || sil === 'steam_231') && isFront;
    const isSteamTender = (sil === 'steam_141r' || sil === 'steam_231') && carIndex === 1;

    // Regio 2N alternates short bogie connector cars with wider double-deck passenger shells;
    // steam coal tenders are slightly narrower and shorter than coaches
    let hw = halfWid;
    let effLen = len;
    if (sil === 'regio2n' && carIndex % 2 === 1 && !isFront && !isRear) {
      hw = halfWid * 0.78;
    } else if (isSteamTender) {
      hw = halfWid * (sil === 'steam_231' ? 0.94 : 0.9);
      effLen = len * (sil === 'steam_231' ? 0.84 : 0.78);
    } else if (isSteamLoco) {
      hw = halfWid * (sil === 'steam_231' ? 0.98 : 0.94);
    }

    const hl = effLen * 0.5;
    const isMaglev = model.powerType === 'maglev' || sil === 'transrapid_smt' || sil === 'scmaglev_l0';
    const isAerodynamic =
      sil === 'tgv_classic' ||
      sil === 'tgv_001' ||
      sil === 'tgv_sud_est' ||
      sil === 'tgv_pos' ||
      sil === 'thalys_pba' ||
      sil === 'thalys_pbka' ||
      sil === 'tgv_duplex' ||
      sil === 'tgv_dasye' ||
      sil === 'al_boraq' ||
      sil === 'tgv_2n2' ||
      sil === 'eurostar_e300' ||
      sil === 'ktx_i' ||
      sil === 'amtrak_acela' ||
      sil === 'tgv_m' ||
      sil === 'tgv_v150' ||
      sil === 'velaro_e320' ||
      sil === 'frecciarossa' ||
      sil === 'renfe_101' ||
      sil === 'renfe_100' ||
      sil === 'agv_575' ||
      sil === 'talgo_350' ||
      sil === 'velaro_e' ||
      sil === 'velaro_novo' ||
      sil === 'talgo_avril' ||
      sil === 'transrapid_smt' ||
      sil === 'scmaglev_l0' ||
      sil === 'etr_610' ||
      sil === 'sbb_giruno' ||
      sil === 'ice_1' ||
      sil === 'ice_4' ||
      sil === 'ice_3' ||
      sil === 'etr_485' ||
      sil === 'etr_500' ||
      sil === 'etr_600' ||
      sil === 'tgv_m_plus';
    const isDmuX72500 = sil === 'dmu_x72500';
    const taperFront =
      isFront &&
      (isAerodynamic ||
        isDmuX72500 ||
        sil === 'regiolis' ||
        sil === 'coradia_liner' ||
        sil === 'oxygene');
    const taperRear = isRear && (isAerodynamic || isDmuX72500) && !model.isLocoHauled;

    const noseExt =
      sil === 'scmaglev_l0'
        ? hl * 1.9
        : sil === 'talgo_350'
        ? hl * 1.72
        : sil === 'tgv_v150'
        ? hl * 1.65
        : sil === 'transrapid_smt'
        ? hl * 1.55
        : sil === 'etr_600'
        ? hl * 1.62
        : sil === 'tgv_m_plus'
        ? hl * 1.58
        : sil === 'etr_485'
        ? hl * 1.54
        : sil === 'ice_3'
        ? hl * 1.56
        : sil === 'ice_1'
        ? hl * 1.38
        : isAerodynamic
        ? hl * 1.48
        : isDmuX72500
        ? hl * 1.3
        : hl * 1.24;
    const bodyFill = isSteamTender
      ? sil === 'steam_231'
        ? 0x2f1d18
        : 0x1e2124
      : isPowerCar
      ? primaryCol
      : sil === 'velaro_e320' ||
        sil === 'frecciarossa' ||
        sil === 'thalys_pba' ||
        sil === 'thalys_pbka' ||
        sil === 'tgv_v150' ||
        sil === 'agv_575' ||
        sil === 'velaro_e' ||
        sil === 'velaro_novo' ||
        sil === 'transrapid_smt' ||
        sil === 'scmaglev_l0'
      ? primaryCol
      : secondaryCol;

    // Build top-down polygon for this car
    const poly: Point2D[] = [];
    if (isSteamLoco) {
      // Narrower rounded smokebox nose + full cab width at rear
      poly.push(pt(hl * 1.05, -hw * 0.55));
      poly.push(pt(hl * 0.65, -hw * 0.88));
      poly.push(pt(-hl * 0.35, -hw * 0.88));
      poly.push(pt(-hl * 0.45, -hw));
      poly.push(pt(-hl, -hw));
      poly.push(pt(-hl, hw));
      poly.push(pt(-hl * 0.45, hw));
      poly.push(pt(-hl * 0.35, hw * 0.88));
      poly.push(pt(hl * 0.65, hw * 0.88));
      poly.push(pt(hl * 1.05, hw * 0.55));
    } else {
      if (taperFront) {
        poly.push(pt(noseExt, 0));
        poly.push(pt(hl * 0.35, -hw));
      } else {
        poly.push(pt(hl, -hw));
      }
      if (taperRear) {
        poly.push(pt(-hl * 0.35, -hw));
        poly.push(pt(-noseExt, 0));
        poly.push(pt(-hl * 0.35, hw));
      } else {
        poly.push(pt(-hl, -hw));
        poly.push(pt(-hl, hw));
      }
      if (taperFront) {
        poly.push(pt(hl * 0.35, hw));
      } else {
        poly.push(pt(hl, hw));
      }
    }

    // Hovering purple/cyan levitation halo beneath maglev cars (distinct from wheeled rail!)
    if (isMaglev) {
      g.fillStyle(0xa855f7, 0.34);
      g.beginPath();
      g.moveTo(poly[0].x, poly[0].y);
      for (let k = 1; k < poly.length; k++) g.lineTo(poly[k].x, poly[k].y);
      g.closePath();
      g.lineStyle(Math.max(2.6, hw * 1.1), 0x7c3aed, 0.42);
      g.strokePath();
    }

    // Crisp outline: espresso for player, gold halo for V150 flagship, purple glow for maglevs, distinct company color for rivals!
    g.fillStyle(bodyFill, 1);
    g.lineStyle(
      isRival
        ? Math.max(1.35, hw * 0.65)
        : sil === 'tgv_v150' || isMaglev
        ? Math.max(1.25, hw * 0.58)
        : Math.max(0.9, hw * 0.45),
      isRival
        ? companyCol
        : sil === 'tgv_v150'
        ? 0xf59e0b
        : isMaglev
        ? 0xc084fc
        : 0x1b1510,
      isRival ? 1.0 : 0.95
    );
    g.beginPath();
    g.moveTo(poly[0].x, poly[0].y);
    for (let k = 1; k < poly.length; k++) g.lineTo(poly[k].x, poly[k].y);
    g.closePath();
    g.fillPath();
    g.strokePath();

    if (isSteamLoco) {
      // Cylindrical boiler barrel highlight, brass steam dome, smokestack ring & rear cab roof
      const b0 = pt(-hl * 0.32, 0);
      const b1 = pt(hl * 0.85, 0);
      g.lineStyle(Math.max(1.2, hw * 0.92), sil === 'steam_231' ? 0x4e322a : 0x373c42, 0.95);
      g.lineBetween(b0.x, b0.y, b1.x, b1.y);
      // Smokestack ring near front
      const stack = pt(hl * 0.7, 0);
      g.fillStyle(0x111315, 1);
      g.fillCircle(stack.x, stack.y, Math.max(0.9, hw * 0.44));
      g.lineStyle(Math.max(0.6, hw * 0.16), sil === 'steam_231' ? 0xd4af37 : 0xc8923a, 0.95);
      g.strokeCircle(stack.x, stack.y, Math.max(0.9, hw * 0.44));
      // Brass steam dome center
      const dome = pt(hl * 0.12, 0);
      g.fillStyle(sil === 'steam_231' ? 0xd4af37 : 0xc8923a, 1);
      g.fillCircle(dome.x, dome.y, Math.max(0.8, hw * 0.34));
      // Cab roof plate at rear
      const cA = pt(-hl * 0.46, -hw * 0.9);
      const cB = pt(-hl * 0.94, -hw * 0.9);
      const cC = pt(-hl * 0.94, hw * 0.9);
      const cD = pt(-hl * 0.46, hw * 0.9);
      g.fillStyle(sil === 'steam_231' ? 0x5c362c : 0x2f3439, 1);
      g.beginPath();
      g.moveTo(cA.x, cA.y);
      g.lineTo(cB.x, cB.y);
      g.lineTo(cC.x, cC.y);
      g.lineTo(cD.x, cD.y);
      g.closePath();
      g.fillPath();
      // Flared smoke-deflector wings on Chapelon 231 E Pacific!
      if (sil === 'steam_231') {
        const wL0 = pt(hl * 0.95, -hw * 1.14);
        const wL1 = pt(hl * 0.32, -hw * 1.12);
        const wR0 = pt(hl * 0.95, hw * 1.14);
        const wR1 = pt(hl * 0.32, hw * 1.12);
        g.lineStyle(Math.max(0.9, hw * 0.28), 0xd4af37, 0.96);
        g.lineBetween(wL0.x, wL0.y, wL1.x, wL1.y);
        g.lineBetween(wR0.x, wR0.y, wR1.x, wR1.y);
      }
      // Ownership pip on cab roof
      const pip = pt(-hl * 0.7, 0);
      g.fillStyle(companyCol, 1);
      g.fillCircle(pip.x, pip.y, Math.max(0.85, hw * 0.38));
      return;
    }

    if (isSteamTender) {
      // Recessed coal bunker pit inside tender walls + subtle gold rim
      const tA = pt(hl * 0.65, -hw * 0.62);
      const tB = pt(-hl * 0.55, -hw * 0.62);
      const tC = pt(-hl * 0.55, hw * 0.62);
      const tD = pt(hl * 0.65, hw * 0.62);
      g.fillStyle(0x101114, 0.98);
      g.beginPath();
      g.moveTo(tA.x, tA.y);
      g.lineTo(tB.x, tB.y);
      g.lineTo(tC.x, tC.y);
      g.lineTo(tD.x, tD.y);
      g.closePath();
      g.fillPath();
      g.lineStyle(Math.max(0.65, hw * 0.22), stripeCol, 0.9);
      const stL = pt(hl * 0.85, -hw * 0.82);
      const stL2 = pt(-hl * 0.85, -hw * 0.82);
      const stR = pt(hl * 0.85, hw * 0.82);
      const stR2 = pt(-hl * 0.85, hw * 0.82);
      g.lineBetween(stL.x, stL.y, stL2.x, stL2.y);
      g.lineBetween(stR.x, stR.y, stR2.x, stR2.y);
      return;
    }

    // Livery center roof stripe (helps visually distinguish TGV Duplex, Velaro gold band, Vectron cyan, TGV Sud-Est, V150 gold)
    const stripeStart = taperRear ? -hl * 0.35 : -hl * 0.85;
    const stripeEnd = taperFront ? hl * 0.35 : hl * 0.85;
    const s0 = pt(stripeStart, 0);
    const s1 = pt(stripeEnd, 0);
    g.lineStyle(
      Math.max(1.0, hw * (model.doubleDeck ? 0.85 : sil === 'tgv_sud_est' || sil === 'tgv_v150' ? 0.65 : 0.5)),
      stripeCol,
      0.95
    );
    g.lineBetween(s0.x, s0.y, s1.x, s1.y);

    // Silhouette-specific top-down roof details
    if (sil === 'tgv_001' && isPowerCar) {
      // Twin circular gas-turbine exhaust vents on roof (NO pantograph!)
      for (const frac of [0.16, -0.34]) {
        const vent = pt(hl * frac, 0);
        g.fillStyle(0x212529, 0.95);
        g.fillCircle(vent.x, vent.y, Math.max(0.85, hw * 0.44));
        g.lineStyle(Math.max(0.55, hw * 0.16), 0xffa94d, 0.85);
        g.strokeCircle(vent.x, vent.y, Math.max(0.85, hw * 0.44));
      }
    }

    if (sil === 'tgv_v150') {
      // Sleek bright electric-gold telemetry flash down the V150 record consist
      const f0 = pt(taperRear ? -hl * 0.25 : -hl * 0.72, 0);
      const f1 = pt(taperFront ? hl * 0.48 : hl * 0.72, 0);
      g.lineStyle(Math.max(0.95, hw * 0.36), 0xfff3b0, 0.95);
      g.lineBetween(f0.x, f0.y, f1.x, f1.y);
      if (isFront) {
        const glow = pt(hl * 0.2, 0);
        g.fillStyle(0x38bdf8, 0.42);
        g.fillCircle(glow.x, glow.y, hw * 1.45);
      }
    }

    if ((sil === 'eurostar_e300' || sil === 'ktx_i') && (isFront || isRear)) {
      // Bright yellow Eurostar / sky-blue KTX nose cap cone
      const tip = isFront ? pt(noseExt * 0.94, 0) : pt(-noseExt * 0.94, 0);
      const l1 = isFront ? pt(hl * 0.46, -hw * 0.78) : pt(-hl * 0.46, -hw * 0.78);
      const l2 = isFront ? pt(hl * 0.46, hw * 0.78) : pt(-hl * 0.46, hw * 0.78);
      g.fillStyle(sil === 'eurostar_e300' ? 0xfacc15 : 0x38bdf8, 0.96);
      g.beginPath();
      g.moveTo(tip.x, tip.y);
      g.lineTo(l1.x, l1.y);
      g.lineTo(l2.x, l2.y);
      g.closePath();
      g.fillPath();
    }

    if (sil === 'amtrak_acela' && isPowerCar) {
      // Red/cobalt Amtrak shoulder stripes
      const a0 = pt(-hl * 0.5, -hw * 0.58);
      const a1 = pt(hl * 0.35, -hw * 0.58);
      g.lineStyle(Math.max(0.75, hw * 0.24), 0xc8102e, 0.95);
      g.lineBetween(a0.x, a0.y, a1.x, a1.y);
    }

    if (sil === 'talgo_350' && (isFront || isRear)) {
      // Iconic "Pato" duck-bill nose cap in AVE plum/silver
      const tip = isFront ? pt(noseExt * 0.96, 0) : pt(-noseExt * 0.96, 0);
      const l1 = isFront ? pt(hl * 0.55, -hw * 0.7) : pt(-hl * 0.55, -hw * 0.7);
      const l2 = isFront ? pt(hl * 0.55, hw * 0.7) : pt(-hl * 0.55, hw * 0.7);
      g.fillStyle(0x6b1d6d, 0.95);
      g.beginPath();
      g.moveTo(tip.x, tip.y);
      g.lineTo(l1.x, l1.y);
      g.lineTo(l2.x, l2.y);
      g.closePath();
      g.fillPath();
    }

    if ((sil === 'velaro_e' || sil === 'velaro_novo') && isFront) {
      // Velaro E AVE purple-red nose flash / Velaro Novo eco cyan-emerald aero stripe
      const sA = pt(-hl * 0.6, 0);
      const sB = pt(hl * 0.5, 0);
      g.lineStyle(Math.max(0.85, hw * 0.34), sil === 'velaro_novo' ? 0x10b981 : 0x7e22ce, 0.96);
      g.lineBetween(sA.x, sA.y, sB.x, sB.y);
    }

    if (sil === 'agv_575') {
      // Dark red .italo AGV 575 body with bold gold flank stripes & nose trim
      const rA0 = pt(taperRear ? -hl * 0.28 : -hl * 0.84, -hw * 0.64);
      const rB0 = pt(taperFront ? hl * 0.44 : hl * 0.84, -hw * 0.64);
      const rA1 = pt(taperRear ? -hl * 0.28 : -hl * 0.84, hw * 0.64);
      const rB1 = pt(taperFront ? hl * 0.44 : hl * 0.84, hw * 0.64);
      g.lineStyle(Math.max(0.75, hw * 0.24), 0xf5c542, 0.96);
      g.lineBetween(rA0.x, rA0.y, rB0.x, rB0.y);
      g.lineBetween(rA1.x, rA1.y, rB1.x, rB1.y);
      if (isFront || isRear) {
        const tip = isFront ? pt(noseExt * 0.8, 0) : pt(-noseExt * 0.8, 0);
        g.fillStyle(0xf5c542, 0.96);
        g.fillCircle(tip.x, tip.y, Math.max(0.8, hw * 0.34));
      }
    }

    if (sil === 'tgv_m_plus') {
      // Fictional TGV M+ (390 km/h) — metallic silver roof plate, obsidian black flanks & gold racing trim
      const sA = pt(taperRear ? -hl * 0.26 : -hl * 0.84, 0);
      const sB = pt(taperFront ? hl * 0.42 : hl * 0.84, 0);
      g.lineStyle(Math.max(1.0, hw * 0.72), 0xcbd5e1, 0.92);
      g.lineBetween(sA.x, sA.y, sB.x, sB.y);
      const gL0 = pt(taperRear ? -hl * 0.28 : -hl * 0.84, -hw * 0.66);
      const gL1 = pt(taperFront ? hl * 0.44 : hl * 0.84, -hw * 0.66);
      const gR0 = pt(taperRear ? -hl * 0.28 : -hl * 0.84, hw * 0.66);
      const gR1 = pt(taperFront ? hl * 0.44 : hl * 0.84, hw * 0.66);
      g.lineStyle(Math.max(0.8, hw * 0.26), 0xd4af37, 0.98);
      g.lineBetween(gL0.x, gL0.y, gL1.x, gL1.y);
      g.lineBetween(gR0.x, gR0.y, gR1.x, gR1.y);
      if (isFront || isRear) {
        const tip = isFront ? pt(noseExt * 0.92, 0) : pt(-noseExt * 0.92, 0);
        const b0 = isFront ? pt(hl * 0.32, -hw * 0.56) : pt(-hl * 0.32, -hw * 0.56);
        const b1 = isFront ? pt(hl * 0.32, hw * 0.56) : pt(-hl * 0.32, hw * 0.56);
        g.fillStyle(0x111827, 0.96);
        g.beginPath();
        g.moveTo(tip.x, tip.y);
        g.lineTo(b0.x, b0.y);
        g.lineTo(b1.x, b1.y);
        g.closePath();
        g.fillPath();
        g.lineStyle(Math.max(0.8, hw * 0.24), 0xd4af37, 0.98);
        g.lineBetween(b0.x, b0.y, tip.x, tip.y);
        g.lineBetween(b1.x, b1.y, tip.x, tip.y);
      }
    }

    if (sil === 'scmaglev_l0' && (isFront || isRear)) {
      // Sleek Chuo Shinkansen blue-violet canopy stripe on ultra-long nose
      const tip = isFront ? pt(noseExt * 0.85, 0) : pt(-noseExt * 0.85, 0);
      const base = isFront ? pt(-hl * 0.3, 0) : pt(hl * 0.3, 0);
      g.lineStyle(Math.max(1.0, hw * 0.46), 0x1d4ed8, 0.96);
      g.lineBetween(base.x, base.y, tip.x, tip.y);
      g.lineStyle(Math.max(0.55, hw * 0.2), 0xffffff, 0.9);
      g.lineBetween(base.x, base.y, tip.x, tip.y);
    }

    if (sil === 'transrapid_smt') {
      // Crisp white/navy maglev linear stripe + soft violet induction pulse
      const m0 = pt(taperRear ? -hl * 0.22 : -hl * 0.8, 0);
      const m1 = pt(taperFront ? hl * 0.44 : hl * 0.8, 0);
      g.lineStyle(Math.max(0.85, hw * 0.36), 0x38bdf8, 0.94);
      g.lineBetween(m0.x, m0.y, m1.x, m1.y);
    }

    if (sil === 'ice_1' || sil === 'ice_3' || sil === 'ice_4') {
      // Crisp DB traffic-red side/roof stripe; ICE 3 sports a sleek red nose swoosh
      const r0 = pt(taperRear ? -hl * 0.26 : -hl * 0.84, -hw * 0.62);
      const r1 = pt(taperFront ? hl * 0.48 : hl * 0.84, -hw * 0.62);
      const l0 = pt(taperRear ? -hl * 0.26 : -hl * 0.84, hw * 0.62);
      const l1 = pt(taperFront ? hl * 0.48 : hl * 0.84, hw * 0.62);
      g.lineStyle(Math.max(0.75, hw * 0.26), sil === 'ice_3' ? 0xdc2626 : 0xc8102e, 0.96);
      g.lineBetween(r0.x, r0.y, r1.x, r1.y);
      g.lineBetween(l0.x, l0.y, l1.x, l1.y);
      if (sil === 'ice_3' && (isFront || isRear)) {
        const tip = isFront ? pt(noseExt * 0.92, 0) : pt(-noseExt * 0.92, 0);
        const b0 = isFront ? pt(hl * 0.35, -hw * 0.56) : pt(-hl * 0.35, -hw * 0.56);
        const b1 = isFront ? pt(hl * 0.35, hw * 0.56) : pt(-hl * 0.35, hw * 0.56);
        g.fillStyle(0xdc2626, 0.95);
        g.beginPath();
        g.moveTo(tip.x, tip.y);
        g.lineTo(b0.x, b0.y);
        g.lineTo(b1.x, b1.y);
        g.closePath();
        g.fillPath();
      }
      if (sil === 'ice_1' && !isPowerCar && !isFront && !isRear && carIndex === Math.floor(model.cars * 0.5)) {
        // Raised BordRestaurant roof ridge highlight on center ICE 1 coach
        const rc = pt(0, 0);
        g.fillStyle(0xcbd5e1, 0.92);
        g.fillCircle(rc.x, rc.y, Math.max(0.95, hw * 0.5));
      }
    }

    if (sil === 'sbb_giruno') {
      // SBB white body with vivid Swiss-red door bands & cab front cap
      const d0 = pt(0, -hw * 0.92);
      const d1 = pt(0, hw * 0.92);
      g.lineStyle(Math.max(0.9, hw * 0.38), 0xe11d48, 0.94);
      g.lineBetween(d0.x, d0.y, d1.x, d1.y);
      if (isFront || isRear) {
        const cap = isFront ? pt(noseExt * 0.72, 0) : pt(-noseExt * 0.72, 0);
        g.fillStyle(0xe11d48, 0.96);
        g.fillCircle(cap.x, cap.y, Math.max(0.85, hw * 0.44));
      }
    }

    if (sil === 'etr_610') {
      // Alstom New Pendolino Astoro — silver-slate roof stripe & red Giugiaro nose chevron
      const p0 = pt(taperRear ? -hl * 0.24 : -hl * 0.82, 0);
      const p1 = pt(taperFront ? hl * 0.42 : hl * 0.82, 0);
      g.lineStyle(Math.max(0.75, hw * 0.28), 0x64748b, 0.88);
      g.lineBetween(p0.x, p0.y, p1.x, p1.y);
      if (isFront || isRear) {
        const tip = isFront ? pt(noseExt * 0.88, 0) : pt(-noseExt * 0.88, 0);
        const c0 = isFront ? pt(hl * 0.4, -hw * 0.65) : pt(-hl * 0.4, -hw * 0.65);
        const c1 = isFront ? pt(hl * 0.4, hw * 0.65) : pt(-hl * 0.4, hw * 0.65);
        g.fillStyle(0xdc2626, 0.95);
        g.beginPath();
        g.moveTo(tip.x, tip.y);
        g.lineTo(c0.x, c0.y);
        g.lineTo(c1.x, c1.y);
        g.closePath();
        g.fillPath();
      }
    }

    if (sil === 'etr_500') {
      // FS ETR 500 Frecciarossa — silver-white coaches with bold crimson arrow flanks & E.404 nose cap
      const f0 = pt(taperRear ? -hl * 0.25 : -hl * 0.86, -hw * 0.64);
      const f1 = pt(taperFront ? hl * 0.46 : hl * 0.86, -hw * 0.64);
      const g0 = pt(taperRear ? -hl * 0.25 : -hl * 0.86, hw * 0.64);
      const g1 = pt(taperFront ? hl * 0.46 : hl * 0.86, hw * 0.64);
      g.lineStyle(Math.max(0.95, hw * 0.36), 0xc8102e, 0.98);
      g.lineBetween(f0.x, f0.y, f1.x, f1.y);
      g.lineBetween(g0.x, g0.y, g1.x, g1.y);
      if (isPowerCar) {
        const s0 = pt(-hl * 0.3, 0);
        const s1 = pt(hl * 0.35, 0);
        g.lineStyle(Math.max(0.8, hw * 0.32), 0xe5e7eb, 0.95);
        g.lineBetween(s0.x, s0.y, s1.x, s1.y);
      }
    }

    if (sil === 'etr_485') {
      // FS ETR 485 Pendolino Frecciargento — silver body, dark graphite roof strip & crimson tapered nose tip
      const r0 = pt(taperRear ? -hl * 0.26 : -hl * 0.84, 0);
      const r1 = pt(taperFront ? hl * 0.44 : hl * 0.84, 0);
      g.lineStyle(Math.max(0.85, hw * 0.36), 0x475569, 0.95);
      g.lineBetween(r0.x, r0.y, r1.x, r1.y);
      if (isFront || isRear) {
        const tip = isFront ? pt(noseExt * 0.92, 0) : pt(-noseExt * 0.92, 0);
        const c0 = isFront ? pt(hl * 0.36, -hw * 0.68) : pt(-hl * 0.36, -hw * 0.68);
        const c1 = isFront ? pt(hl * 0.36, hw * 0.68) : pt(-hl * 0.36, hw * 0.68);
        g.fillStyle(0xb91c1c, 0.96);
        g.beginPath();
        g.moveTo(tip.x, tip.y);
        g.lineTo(c0.x, c0.y);
        g.lineTo(c1.x, c1.y);
        g.closePath();
        g.fillPath();
      }
    }

    if (sil === 'etr_600') {
      // FS ETR 600 Frecciargento (374 km/h on 580 LGV!) — gleaming silver + dark slate flanks + vivid red arrow chevron
      const s0 = pt(taperRear ? -hl * 0.24 : -hl * 0.84, -hw * 0.62);
      const s1 = pt(taperFront ? hl * 0.44 : hl * 0.84, -hw * 0.62);
      const t0 = pt(taperRear ? -hl * 0.24 : -hl * 0.84, hw * 0.62);
      const t1 = pt(taperFront ? hl * 0.44 : hl * 0.84, hw * 0.62);
      g.lineStyle(Math.max(0.85, hw * 0.32), 0xdc2626, 0.96);
      g.lineBetween(s0.x, s0.y, s1.x, s1.y);
      g.lineBetween(t0.x, t0.y, t1.x, t1.y);
      if (isFront || isRear) {
        const tip = isFront ? pt(noseExt * 0.94, 0) : pt(-noseExt * 0.94, 0);
        const c0 = isFront ? pt(hl * 0.38, -hw * 0.72) : pt(-hl * 0.38, -hw * 0.72);
        const c1 = isFront ? pt(hl * 0.38, hw * 0.72) : pt(-hl * 0.38, hw * 0.72);
        g.fillStyle(0xdc2626, 0.98);
        g.beginPath();
        g.moveTo(tip.x, tip.y);
        g.lineTo(c0.x, c0.y);
        g.lineTo(c1.x, c1.y);
        g.closePath();
        g.fillPath();
      }
    }

    if (isDmuX72500) {
      // Cobalt-blue nose hoods on front & rear + rooftop diesel exhaust/radiator louver pods
      if (isFront) {
        const h0 = pt(noseExt * 0.92, 0);
        const h1 = pt(hl * 0.42, -hw * 0.88);
        const h2 = pt(hl * 0.42, hw * 0.88);
        g.fillStyle(primaryCol, 0.95);
        g.beginPath();
        g.moveTo(h0.x, h0.y);
        g.lineTo(h1.x, h1.y);
        g.lineTo(h2.x, h2.y);
        g.closePath();
        g.fillPath();
      } else if (isRear) {
        const h0 = pt(-noseExt * 0.92, 0);
        const h1 = pt(-hl * 0.42, -hw * 0.88);
        const h2 = pt(-hl * 0.42, hw * 0.88);
        g.fillStyle(primaryCol, 0.95);
        g.beginPath();
        g.moveTo(h0.x, h0.y);
        g.lineTo(h1.x, h1.y);
        g.lineTo(h2.x, h2.y);
        g.closePath();
        g.fillPath();
      }
      const pod = pt(0, 0);
      g.fillStyle(0x475569, 0.9);
      g.fillCircle(pod.x, pod.y, Math.max(0.8, hw * 0.4));
    }

    if (sil === 'diesel_bb67400' && isFront) {
      // Dual circular roof radiator fan grilles on BB 67400 diesel-electric loco
      for (const frac of [0.24, -0.26]) {
        const fan = pt(hl * frac, 0);
        g.fillStyle(0x0f172a, 0.95);
        g.fillCircle(fan.x, fan.y, Math.max(0.95, hw * 0.48));
        g.lineStyle(Math.max(0.55, hw * 0.16), 0x94a3b8, 0.85);
        g.strokeCircle(fan.x, fan.y, Math.max(0.95, hw * 0.48));
      }
    }

    if ((sil === 'tgv_sud_est' || sil === 'tgv_pos' || sil === 'thalys_pbka') && isPowerCar) {
      // Dark slate louver vents behind the iconic TGV power-car cab
      const l0 = pt(-hl * 0.55, 0);
      const l1 = pt(hl * 0.1, 0);
      g.lineStyle(Math.max(1.0, hw * 0.72), 0x2b2d42, 0.92);
      g.lineBetween(l0.x, l0.y, l1.x, l1.y);
    }

    // Company ownership edge pip on power/lead cars for colorblind safety
    if (isFront) {
      const pip = pt(sil === 'diesel_bb67400' ? -hl * 0.62 : -hl * 0.1, 0);
      g.fillStyle(companyCol, 1);
      g.fillCircle(pip.x, pip.y, Math.max(0.9, hw * 0.42));
      // Cab windshield glass
      const w0 = pt(taperFront ? hl * 0.65 : hl * 0.72, -hw * 0.58);
      const w1 = pt(taperFront ? hl * 0.65 : hl * 0.72, hw * 0.58);
      g.lineStyle(Math.max(0.9, hw * 0.36), 0x1a2634, 0.95);
      g.lineBetween(w0.x, w0.y, w1.x, w1.y);
    }

    // Loco roof pantograph detail for electric & bi-mode traction cars ONLY (no pantograph on TGV 001 turbine!)
    if (isPowerCar && (model.powerType === 'electric' || model.powerType === 'bimode')) {
      if (sil === 'electric_bb9200') {
        // Twin classic Jacquemin diamond pantographs (front & rear of roof)
        for (const frac of [0.3, -0.32]) {
          const pL = pt(hl * frac, -hw * 0.68);
          const pR = pt(hl * frac, hw * 0.68);
          const pF = pt(hl * (frac + 0.16), 0);
          const pB = pt(hl * (frac - 0.16), 0);
          g.lineStyle(Math.max(0.7, hw * 0.24), 0xf8fafc, 0.9);
          g.lineBetween(pL.x, pL.y, pR.x, pR.y);
          g.lineBetween(pF.x, pF.y, pL.x, pL.y);
          g.lineBetween(pF.x, pF.y, pR.x, pR.y);
          g.lineBetween(pB.x, pB.y, pL.x, pL.y);
          g.lineBetween(pB.x, pB.y, pR.x, pR.y);
        }
      } else {
        const pL = pt(-hl * 0.25, -hw * 0.65);
        const pR = pt(-hl * 0.25, hw * 0.65);
        g.lineStyle(Math.max(0.7, hw * 0.25), 0xf8fafc, 0.8);
        g.lineBetween(pL.x, pL.y, pR.x, pR.y);
      }
    }
  }

  private renderSmokeAndPopups(dt: number, reducedMotion: boolean): void {
    const fx = this.fxGraphics;
    fx.clear();

    if (!reducedMotion) {
      for (let i = this.smoke.length - 1; i >= 0; i--) {
        const p = this.smoke[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.smoke.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const frac = 1 - p.life / p.maxLife;
        fx.fillStyle(p.dark ? 0x3b3532 : 0xf6f0e4, frac * (p.dark ? 0.68 : 0.45));
        fx.fillCircle(p.x, p.y, p.size * (1 + (1 - frac) * 1.4));
      }
    } else {
      this.smoke.length = 0;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        pop.obj.destroy();
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.obj.setPosition(pop.x, pop.y);
      pop.obj.setAlpha(1 - Math.pow(pop.life / pop.maxLife, 1.8));
    }
  }

  private renderWeather(state: GameState, settings: GameSettings): void {
    const wg = this.weatherGraphics;
    wg.clear();
    if (!settings.weatherEnabled || settings.reducedMotion) return;

    for (const ev of state.activeEvents) {
      if (ev.completed || ev.failed || ev.kind !== 'storm' || !ev.continent) continue;
      const cont = this.configBundle.world.continents.find((c) => c.id === ev.continent);
      if (!cont) continue;
      const cx = cont.labelPos.x;
      const cy = cont.labelPos.y;
      const radius = 260;

      const tint =
        ev.weatherType === 'blizzard'
          ? 0xdceeff
          : ev.weatherType === 'sandstorm'
          ? 0xd9a86c
          : 0x2b4252;
      wg.fillStyle(tint, ev.weatherType === 'sandstorm' ? 0.18 : 0.16);
      wg.fillCircle(cx, cy, radius);

      const count = 28;
      for (let i = 0; i < count; i++) {
        const seed = i * 47.3;
        const t = (this.weatherTime * (ev.weatherType === 'blizzard' ? 0.45 : 1.15) + seed * 0.03) % 1;
        const px = cx - radius * 0.78 + ((seed * 19.7) % (radius * 1.56)) - t * 25;
        const py = cy - radius * 0.78 + t * radius * 1.56;
        if (Math.hypot(px - cx, py - cy) > radius * 0.92) continue;

        if (ev.weatherType === 'blizzard') {
          wg.fillStyle(0xffffff, 0.72);
          wg.fillCircle(px, py, 2.2);
        } else {
          wg.lineStyle(1.5, 0xa8dcf2, 0.62);
          wg.lineBetween(px, py, px - 6, py + 14);
        }
      }
    }
  }

  private renderDayNight(state: GameState, settings: GameSettings): void {
    const dg = this.dayNightGraphics;
    dg.clear();
    if (!settings.dayNightEnabled) return;

    const world = this.configBundle.world;
    const phase = Math.sin((state.timeOfDay - 0.55) * Math.PI * 2);
    if (phase > 0.02) {
      dg.fillStyle(0x102238, Math.min(0.24, phase * 0.24));
      dg.fillRect(-180, -160, world.width + 360, world.height + 320);
    } else if (phase < -0.55) {
      dg.fillStyle(0xffcb78, Math.min(0.08, (-phase - 0.55) * 0.16));
      dg.fillRect(-180, -160, world.width + 360, world.height + 320);
    }
  }

  private drawSolidPolyline(g: Phaser.GameObjects.Graphics, pts: Point2D[]): void {
    if (pts.length < 2) return;
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.strokePath();
  }

  private drawDashedPolyline(
    g: Phaser.GameObjects.Graphics,
    pts: Point2D[],
    dashLen: number,
    gapLen: number
  ): void {
    if (pts.length < 2) return;
    let draw = true;
    let remaining = dashLen;
    for (let i = 0; i < pts.length - 1; i++) {
      let ax = pts[i].x;
      let ay = pts[i].y;
      const bx = pts[i + 1].x;
      const by = pts[i + 1].y;
      let segLen = Math.hypot(bx - ax, by - ay);
      if (segLen < 0.01) continue;
      const ux = (bx - ax) / segLen;
      const uy = (by - ay) / segLen;

      while (segLen > 0) {
        const step = Math.min(segLen, remaining);
        const nx = ax + ux * step;
        const ny = ay + uy * step;
        if (draw) {
          g.beginPath();
          g.moveTo(ax, ay);
          g.lineTo(nx, ny);
          g.strokePath();
        }
        ax = nx;
        ay = ny;
        segLen -= step;
        remaining -= step;
        if (remaining <= 0.001) {
          draw = !draw;
          remaining = draw ? dashLen : gapLen;
        }
      }
    }
  }
}
