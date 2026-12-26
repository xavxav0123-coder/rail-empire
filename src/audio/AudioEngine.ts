import type { EraNumber, EventTemplateConfig, SimVisualEvent, SpeedMultiplier } from '../sim/types';

export type SoundCue = NonNullable<SimVisualEvent['soundCue']>;
export type WeatherAudioType = 'none' | NonNullable<EventTemplateConfig['weatherType']>;

type AudioContextCtor = new () => AudioContext;

interface EraMusicConfig {
  bpm: number;
  stepsPerBar: number;
  swing: number;
  /** 8-bar progression of MIDI note arrays (low to high). */
  chords: readonly (readonly number[])[];
  /** Scale degrees/MIDI tones for delicate upper melodic sparks. */
  melodyPool: readonly number[];
  /** Steps within a bar where primary melodic voice may play. */
  melodySteps: readonly number[];
  /** Arpeggio chord-tone index sequence per step (-1 rests). */
  arpPattern: readonly number[];
  /** Bass step rhythm (0 = rest, 1 = root, 2 = fifth/approach). */
  bassPattern: readonly number[];
}

const CUE_THROTTLE_MS: Record<SoundCue, number> = {
  coin: 90,
  build: 140,
  whistle: 900,
  upgrade: 220,
  breakdown: 700,
  repair: 350,
  alert: 800,
  achievement: 1200,
  era: 2000,
  click: 45,
  error: 180,
};

const ERA_MUSIC: Record<EraNumber, EraMusicConfig> = {
  // Tier 1 (Regional / TER): Warm modern acoustic-electric pulse in F Major
  1: {
    bpm: 108,
    stepsPerBar: 8,
    swing: 0.03,
    chords: [
      [53, 57, 60, 64], // Fmaj7
      [50, 53, 57, 60], // Dm7
      [46, 53, 58, 62], // Bbmaj7
      [48, 52, 55, 62], // C9
      [53, 57, 60, 65], // F
      [45, 52, 57, 60], // Am7
      [43, 50, 53, 58], // Gm7
      [48, 52, 58, 62], // C9
    ],
    melodyPool: [69, 72, 74, 76, 77, 81],
    melodySteps: [0, 2, 4, 6, 7],
    arpPattern: [0, 1, 2, 3, 2, 1, 3, 2],
    bassPattern: [1, 0, 0, 0, 2, 0, 0, 0],
  },
  // Tier 2 (InterCity 200): Sleek European electric piano & seventh chords in Eb Major
  2: {
    bpm: 102,
    stepsPerBar: 8,
    swing: 0.08,
    chords: [
      [51, 55, 58, 62, 65], // Ebmaj9
      [48, 51, 55, 58, 62], // Cm9
      [41, 48, 51, 56, 60], // Fm9
      [46, 50, 56, 60, 67], // Bb13
      [43, 50, 53, 58, 62], // Gm9
      [48, 52, 58, 62, 65], // C9
      [41, 48, 51, 56, 60], // Fm9
      [46, 51, 56, 60, 65], // Bb9sus4
    ],
    melodyPool: [67, 70, 72, 74, 75, 79],
    melodySteps: [0, 3, 5],
    arpPattern: [-1, 2, -1, 3, -1, 4, 2, -1],
    bassPattern: [1, 0, 2, 0, 1, 0, 2, 0],
  },
  // Tier 3 (High-Speed LGV 320): Bright crystalline poly-synth pulse & harmonic shimmer in A Lydian
  3: {
    bpm: 122,
    stepsPerBar: 8,
    swing: 0,
    chords: [
      [57, 61, 64, 68], // Amaj7
      [54, 57, 61, 68], // F#m9
      [50, 54, 57, 64], // Dmaj9
      [52, 56, 61, 64], // E6
      [49, 52, 56, 63], // C#m7
      [50, 54, 59, 64], // D6/9
      [47, 50, 54, 61], // Bm9
      [52, 57, 61, 64], // E11
    ],
    melodyPool: [73, 76, 78, 80, 81, 85],
    melodySteps: [0, 2, 3, 5, 6],
    arpPattern: [0, 2, 3, 1, 2, 3, 0, 2],
    bassPattern: [1, 0, 1, 0, 2, 0, 1, 2],
  },
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Pure Web Audio API procedural music, ambiance, and sound-effects engine for Rail Empire.
 * Generates zero external network requests and degrades safely when AudioContext is unavailable.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private disposed = false;

  // Gain graph
  private masterBusInput: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private musicReverbSend: GainNode | null = null;
  private sfxReverbSend: GainNode | null = null;

  // Shared procedural buffers
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  // Cached desired state (applied before or immediately upon unlock)
  private masterVolume = 0.78;
  private musicVolume = 0.55;
  private sfxVolume = 0.75;
  private muted = false;
  private era: EraNumber = 1;
  private playing = false;
  private speedMultiplier: SpeedMultiplier = 1;
  private weather: WeatherAudioType = 'none';

  // Music scheduler state
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private barIndex = 0;
  private melodySeed = 1337;

  // Continuous rail ambiance state
  private railTimer: number | null = null;
  private railBeat = 0;
  private railBedGain: GainNode | null = null;
  private railHumOsc: OscillatorNode | null = null;
  private railHumGain: GainNode | null = null;
  private railNoiseSource: AudioBufferSourceNode | null = null;
  private railNoiseFilter: BiquadFilterNode | null = null;
  private railNoiseGain: GainNode | null = null;

  // Continuous weather bed state
  private weatherRootGain: GainNode | null = null;
  private weatherSource: AudioBufferSourceNode | null = null;
  private weatherFilterPrimary: BiquadFilterNode | null = null;
  private weatherFilterSecondary: BiquadFilterNode | null = null;
  private weatherLayerPrimaryGain: GainNode | null = null;
  private weatherLayerSecondaryGain: GainNode | null = null;
  private weatherLfo: OscillatorNode | null = null;
  private weatherLfoGain: GainNode | null = null;

  // Cue throttling & ducking
  private lastCueMs = new Map<SoundCue, number>();
  private duckRestoreTimer: number | null = null;
  private activePadStops: Array<() => void> = [];

  /**
   * Lazily initializes or resumes the AudioContext. Call on the first user gesture.
   */
  public unlock(): void {
    if (this.disposed) return;

    if (!this.ctx) {
      const ctx = this.createAudioContext();
      if (!ctx) return;
      this.ctx = ctx;
      this.buildGraph(ctx);
      this.createBuffers(ctx);
      this.setupAmbientBeds(ctx);
      this.applyVolumes(false);
      this.applyWeatherState(true);
      this.applyRailBedState(true);
    }

    if (this.ctx.state === 'suspended') {
      try {
        void this.ctx.resume().catch(() => undefined);
      } catch {
        // Ignore autoplay rejection in restricted environments
      }
    }

    this.syncSchedulers();
  }

  /**
   * Updates independent Master, Music, and SFX volumes plus mute toggle.
   */
  public setVolumes(master: number, music: number, sfx: number, muted: boolean): void {
    this.masterVolume = clamp(master, 0, 1);
    this.musicVolume = clamp(music, 0, 1);
    this.sfxVolume = clamp(sfx, 0, 1);
    this.muted = Boolean(muted);
    this.applyVolumes(true);
  }

  /**
   * Smoothly transitions the procedural soundtrack instrumentation, tempo, and harmony to the era.
   */
  public setEra(era: EraNumber): void {
    if (this.era === era) return;
    this.era = era;
    this.stepIndex = 0;
    this.releaseActivePads();
    if (this.ctx && !this.disposed) {
      this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.08);
      this.applyRailBedState(true);
    }
  }

  /**
   * Starts or pauses the ambient soundtrack scheduler and softly gates train rail ambiance.
   */
  public setPlaying(playing: boolean, speedMultiplier: 0 | 1 | 2 | 4): void {
    const nextPlaying = Boolean(playing);
    const nextSpeed: SpeedMultiplier = speedMultiplier;
    const changed = this.playing !== nextPlaying || this.speedMultiplier !== nextSpeed;
    this.playing = nextPlaying;
    this.speedMultiplier = nextSpeed;
    if (!changed && (this.schedulerTimer !== null || !nextPlaying || nextSpeed === 0)) return;
    this.applyRailBedState(true);
    this.syncSchedulers();
  }

  /**
   * Sets the subtle filtered-noise weather ambiance bed.
   */
  public setWeather(weather: WeatherAudioType): void {
    if (this.weather === weather) return;
    this.weather = weather;
    this.applyWeatherState(true);
  }

  /**
   * Plays a synthesized game sound effect with per-cue throttling to prevent clipping or spam.
   */
  public playCue(cue: SoundCue, intensity = 0.5): void {
    if (this.disposed || this.muted || this.masterVolume <= 0.001 || this.sfxVolume <= 0.001) {
      return;
    }
    const ctx = this.ctx;
    const sfxOut = this.sfxGain;
    if (!ctx || !sfxOut || ctx.state !== 'running') return;

    const minGap = CUE_THROTTLE_MS[cue];
    const now = nowMs();
    const prev = this.lastCueMs.get(cue) ?? -Infinity;
    if (now - prev < minGap) return;
    this.lastCueMs.set(cue, now);

    const level = clamp(intensity, 0, 1.5);
    const t = ctx.currentTime + 0.005;

    switch (cue) {
      case 'coin':
        this.playCoinCue(ctx, sfxOut, t, level);
        break;
      case 'build':
        this.playBuildCue(ctx, sfxOut, t, level);
        break;
      case 'whistle':
        this.playWhistleCue(ctx, sfxOut, t, level);
        break;
      case 'upgrade':
        this.playUpgradeCue(ctx, sfxOut, t, level);
        break;
      case 'breakdown':
        this.playBreakdownCue(ctx, sfxOut, t, level);
        break;
      case 'repair':
        this.playRepairCue(ctx, sfxOut, t, level);
        break;
      case 'alert':
        this.playAlertCue(ctx, sfxOut, t, level);
        break;
      case 'achievement':
        this.playAchievementCue(ctx, sfxOut, t);
        break;
      case 'era':
        this.playEraCue(ctx, sfxOut, t);
        break;
      case 'click':
        this.playClickCue(ctx, sfxOut, t);
        break;
      case 'error':
        this.playErrorCue(ctx, sfxOut, t);
        break;
    }
  }

  /**
   * Clears all timers, disconnects continuous nodes, and closes the AudioContext cleanly.
   */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.stopSchedulers();
    if (this.duckRestoreTimer !== null) {
      window.clearTimeout(this.duckRestoreTimer);
      this.duckRestoreTimer = null;
    }
    this.releaseActivePads();

    this.stopSafe(this.railNoiseSource);
    this.stopSafe(this.railHumOsc);
    this.stopSafe(this.weatherSource);
    this.stopSafe(this.weatherLfo);

    this.disconnectSafe(this.railNoiseSource);
    this.disconnectSafe(this.railNoiseFilter);
    this.disconnectSafe(this.railNoiseGain);
    this.disconnectSafe(this.railHumOsc);
    this.disconnectSafe(this.railHumGain);
    this.disconnectSafe(this.railBedGain);

    this.disconnectSafe(this.weatherSource);
    this.disconnectSafe(this.weatherFilterPrimary);
    this.disconnectSafe(this.weatherFilterSecondary);
    this.disconnectSafe(this.weatherLayerPrimaryGain);
    this.disconnectSafe(this.weatherLayerSecondaryGain);
    this.disconnectSafe(this.weatherLfo);
    this.disconnectSafe(this.weatherLfoGain);
    this.disconnectSafe(this.weatherRootGain);

    this.disconnectSafe(this.musicDuckGain);
    this.disconnectSafe(this.musicGain);
    this.disconnectSafe(this.musicReverbSend);
    this.disconnectSafe(this.sfxGain);
    this.disconnectSafe(this.sfxReverbSend);
    this.disconnectSafe(this.ambientGain);
    this.disconnectSafe(this.reverbNode);
    this.disconnectSafe(this.masterBusInput);
    this.disconnectSafe(this.compressor);
    this.disconnectSafe(this.masterGain);

    if (this.ctx) {
      try {
        void this.ctx.close().catch(() => undefined);
      } catch {
        // Ignore close error on already-closed context
      }
      this.ctx = null;
    }

    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.masterBusInput = null;
    this.compressor = null;
    this.masterGain = null;
    this.musicDuckGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.ambientGain = null;
    this.reverbNode = null;
    this.musicReverbSend = null;
    this.sfxReverbSend = null;
    this.railBedGain = null;
    this.railHumOsc = null;
    this.railHumGain = null;
    this.railNoiseSource = null;
    this.railNoiseFilter = null;
    this.railNoiseGain = null;
    this.weatherRootGain = null;
    this.weatherSource = null;
    this.weatherFilterPrimary = null;
    this.weatherFilterSecondary = null;
    this.weatherLayerPrimaryGain = null;
    this.weatherLayerSecondaryGain = null;
    this.weatherLfo = null;
    this.weatherLfoGain = null;
    this.lastCueMs.clear();
  }

  // ---------------------------------------------------------------------------
  // Context, Graph & Procedural Buffers
  // ---------------------------------------------------------------------------

  private createAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const win = window as Window & {
      AudioContext?: AudioContextCtor;
      webkitAudioContext?: AudioContextCtor;
    };
    const Ctor = win.AudioContext ?? win.webkitAudioContext;
    if (typeof Ctor !== 'function') return null;
    try {
      return new Ctor();
    } catch {
      return null;
    }
  }

  private buildGraph(ctx: AudioContext): void {
    // Subtle high-pass removes subsonic mud before warm master compression
    const masterBusInput = ctx.createBiquadFilter();
    masterBusInput.type = 'highpass';
    masterBusInput.frequency.value = 34;
    masterBusInput.Q.value = 0.65;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 24;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.22;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    // Logical buses: musicGain, sfxGain, ambientGain -> compressor -> masterGain -> destination
    const musicDuckGain = ctx.createGain();
    musicDuckGain.gain.value = 1;

    const musicGain = ctx.createGain();
    musicGain.gain.value = 0;

    const sfxGain = ctx.createGain();
    sfxGain.gain.value = 0;

    const ambientGain = ctx.createGain();
    ambientGain.gain.value = 0;

    // Subtle parlor impulse reverb fed post-bus so lowering Music/SFX silences its feed
    const reverbNode = ctx.createConvolver();
    reverbNode.buffer = this.createReverbImpulse(ctx, 1.55);

    const musicReverbSend = ctx.createGain();
    musicReverbSend.gain.value = 0.22;

    const sfxReverbSend = ctx.createGain();
    sfxReverbSend.gain.value = 0.14;

    musicDuckGain.connect(musicGain);
    musicGain.connect(masterBusInput);
    musicGain.connect(musicReverbSend);
    musicReverbSend.connect(reverbNode);

    sfxGain.connect(masterBusInput);
    sfxGain.connect(sfxReverbSend);
    sfxReverbSend.connect(reverbNode);

    ambientGain.connect(masterBusInput);
    reverbNode.connect(masterBusInput);

    masterBusInput.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.masterBusInput = masterBusInput;
    this.compressor = compressor;
    this.masterGain = masterGain;
    this.musicDuckGain = musicDuckGain;
    this.musicGain = musicGain;
    this.sfxGain = sfxGain;
    this.ambientGain = ambientGain;
    this.reverbNode = reverbNode;
    this.musicReverbSend = musicReverbSend;
    this.sfxReverbSend = sfxReverbSend;
  }

  private createBuffers(ctx: AudioContext): void {
    this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 2.5);
    this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, 3.0);
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x51a7c3;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    this.crossfadeLoopEdges(data, Math.floor(ctx.sampleRate * 0.08));
    return buffer;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let seed = 0x2f9b1d;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
      b6 = white * 0.115926;
    }
    this.crossfadeLoopEdges(data, Math.floor(ctx.sampleRate * 0.12));
    return buffer;
  }

  private crossfadeLoopEdges(data: Float32Array, fadeLen: number): void {
    const count = Math.min(fadeLen, Math.floor(data.length / 4));
    for (let i = 0; i < count; i++) {
      const w = i / count;
      const tailIdx = data.length - count + i;
      const blended = data[i] * w + data[tailIdx] * (1 - w);
      data[i] = blended;
      data[tailIdx] = blended;
    }
  }

  private createReverbImpulse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let seed = ch === 0 ? 0x13579bdf : 0x2468ace1;
      let lp = 0;
      for (let i = 0; i < length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const white = (seed / 0xffffffff) * 2 - 1;
        const u = i / length;
        // Soft damped parlor decay
        const decay = Math.pow(1 - u, 2.7);
        // Progressive high-frequency absorption
        const damp = 0.25 + 0.55 * (1 - u);
        lp += (white - lp) * damp;
        data[i] = lp * decay * 0.42;
      }
    }
    return buffer;
  }

  private applyVolumes(smooth: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.musicGain || !this.sfxGain || !this.ambientGain) return;

    const now = ctx.currentTime;
    const masterTarget = this.muted ? 0 : this.masterVolume;
    const musicTarget = this.muted ? 0 : this.musicVolume * 0.52;
    const sfxTarget = this.muted ? 0 : this.sfxVolume * 0.85;
    const ambientTarget = this.muted ? 0 : this.sfxVolume * 0.65;

    if (smooth) {
      this.masterGain.gain.setTargetAtTime(masterTarget, now, 0.04);
      this.musicGain.gain.setTargetAtTime(musicTarget, now, 0.06);
      this.sfxGain.gain.setTargetAtTime(sfxTarget, now, 0.04);
      this.ambientGain.gain.setTargetAtTime(ambientTarget, now, 0.08);
    } else {
      this.masterGain.gain.setValueAtTime(masterTarget, now);
      this.musicGain.gain.setValueAtTime(musicTarget, now);
      this.sfxGain.gain.setValueAtTime(sfxTarget, now);
      this.ambientGain.gain.setValueAtTime(ambientTarget, now);
    }
  }

  private duckMusic(factor: number, holdSec: number, releaseSec: number): void {
    if (!this.ctx || !this.musicDuckGain) return;
    const now = this.ctx.currentTime;
    this.musicDuckGain.gain.cancelScheduledValues(now);
    this.musicDuckGain.gain.setTargetAtTime(clamp(factor, 0.1, 1), now, 0.05);

    if (this.duckRestoreTimer !== null) {
      window.clearTimeout(this.duckRestoreTimer);
    }
    this.duckRestoreTimer = window.setTimeout(() => {
      this.duckRestoreTimer = null;
      if (this.ctx && this.musicDuckGain && !this.disposed) {
        this.musicDuckGain.gain.setTargetAtTime(1, this.ctx.currentTime, releaseSec);
      }
    }, Math.round(holdSec * 1000));
  }

  // ---------------------------------------------------------------------------
  // Continuous Ambient Beds (Weather + Subtle Rail Hum/Glide)
  // ---------------------------------------------------------------------------

  private setupAmbientBeds(ctx: AudioContext): void {
    if (!this.ambientGain || !this.pinkNoiseBuffer) return;

    // Weather bed (looping pink noise shaped by dual filters + slow gust LFO)
    const weatherRootGain = ctx.createGain();
    weatherRootGain.gain.value = 0;

    const weatherSource = ctx.createBufferSource();
    weatherSource.buffer = this.pinkNoiseBuffer;
    weatherSource.loop = true;

    const weatherFilterPrimary = ctx.createBiquadFilter();
    weatherFilterPrimary.type = 'bandpass';
    weatherFilterPrimary.frequency.value = 500;
    weatherFilterPrimary.Q.value = 1.2;

    const weatherFilterSecondary = ctx.createBiquadFilter();
    weatherFilterSecondary.type = 'lowpass';
    weatherFilterSecondary.frequency.value = 2200;
    weatherFilterSecondary.Q.value = 0.7;

    const weatherLayerPrimaryGain = ctx.createGain();
    weatherLayerPrimaryGain.gain.value = 0.5;

    const weatherLayerSecondaryGain = ctx.createGain();
    weatherLayerSecondaryGain.gain.value = 0.5;

    const weatherLfo = ctx.createOscillator();
    weatherLfo.type = 'sine';
    weatherLfo.frequency.value = 0.14;

    const weatherLfoGain = ctx.createGain();
    weatherLfoGain.gain.value = 180;

    weatherSource.connect(weatherFilterPrimary);
    weatherFilterPrimary.connect(weatherLayerPrimaryGain);
    weatherLayerPrimaryGain.connect(weatherRootGain);

    weatherSource.connect(weatherFilterSecondary);
    weatherFilterSecondary.connect(weatherLayerSecondaryGain);
    weatherLayerSecondaryGain.connect(weatherRootGain);

    weatherLfo.connect(weatherLfoGain);
    weatherLfoGain.connect(weatherFilterPrimary.frequency);

    weatherRootGain.connect(this.ambientGain);
    weatherSource.start();
    weatherLfo.start();

    this.weatherRootGain = weatherRootGain;
    this.weatherSource = weatherSource;
    this.weatherFilterPrimary = weatherFilterPrimary;
    this.weatherFilterSecondary = weatherFilterSecondary;
    this.weatherLayerPrimaryGain = weatherLayerPrimaryGain;
    this.weatherLayerSecondaryGain = weatherLayerSecondaryGain;
    this.weatherLfo = weatherLfo;
    this.weatherLfoGain = weatherLfoGain;

    // Rail glide / motor hum bed (whisper-quiet when running, gated to 0 when paused)
    const railBedGain = ctx.createGain();
    railBedGain.gain.value = 0;

    const railNoiseSource = ctx.createBufferSource();
    railNoiseSource.buffer = this.pinkNoiseBuffer;
    railNoiseSource.loop = true;

    const railNoiseFilter = ctx.createBiquadFilter();
    railNoiseFilter.type = 'bandpass';
    railNoiseFilter.frequency.value = 420;
    railNoiseFilter.Q.value = 0.9;

    const railNoiseGain = ctx.createGain();
    railNoiseGain.gain.value = 0.04;

    const railHumOsc = ctx.createOscillator();
    railHumOsc.type = 'sine';
    railHumOsc.frequency.value = 72;

    const railHumGain = ctx.createGain();
    railHumGain.gain.value = 0;

    railNoiseSource.connect(railNoiseFilter);
    railNoiseFilter.connect(railNoiseGain);
    railNoiseGain.connect(railBedGain);

    railHumOsc.connect(railHumGain);
    railHumGain.connect(railBedGain);

    railBedGain.connect(this.ambientGain);
    railNoiseSource.start();
    railHumOsc.start();

    this.railBedGain = railBedGain;
    this.railNoiseSource = railNoiseSource;
    this.railNoiseFilter = railNoiseFilter;
    this.railNoiseGain = railNoiseGain;
    this.railHumOsc = railHumOsc;
    this.railHumGain = railHumGain;
  }

  private applyWeatherState(smooth: boolean): void {
    const ctx = this.ctx;
    if (
      !ctx ||
      !this.weatherRootGain ||
      !this.weatherFilterPrimary ||
      !this.weatherFilterSecondary ||
      !this.weatherLayerPrimaryGain ||
      !this.weatherLayerSecondaryGain ||
      !this.weatherLfo ||
      !this.weatherLfoGain
    ) {
      return;
    }

    const now = ctx.currentTime;
    const tc = smooth ? 0.55 : 0.01;

    switch (this.weather) {
      case 'none':
        this.weatherRootGain.gain.setTargetAtTime(0, now, smooth ? 0.45 : 0.01);
        return;
      case 'blizzard':
        this.weatherFilterPrimary.type = 'bandpass';
        this.weatherFilterPrimary.frequency.setTargetAtTime(640, now, tc);
        this.weatherFilterPrimary.Q.setTargetAtTime(2.6, now, tc);
        this.weatherFilterSecondary.type = 'bandpass';
        this.weatherFilterSecondary.frequency.setTargetAtTime(1480, now, tc);
        this.weatherFilterSecondary.Q.setTargetAtTime(3.2, now, tc);
        this.weatherLayerPrimaryGain.gain.setTargetAtTime(0.68, now, tc);
        this.weatherLayerSecondaryGain.gain.setTargetAtTime(0.24, now, tc);
        this.weatherLfo.frequency.setTargetAtTime(0.16, now, tc);
        this.weatherLfoGain.gain.setTargetAtTime(260, now, tc);
        this.weatherRootGain.gain.setTargetAtTime(0.11, now, tc);
        break;
      case 'monsoon':
        this.weatherFilterPrimary.type = 'bandpass';
        this.weatherFilterPrimary.frequency.setTargetAtTime(2200, now, tc);
        this.weatherFilterPrimary.Q.setTargetAtTime(0.55, now, tc);
        this.weatherFilterSecondary.type = 'lowpass';
        this.weatherFilterSecondary.frequency.setTargetAtTime(420, now, tc);
        this.weatherFilterSecondary.Q.setTargetAtTime(0.7, now, tc);
        this.weatherLayerPrimaryGain.gain.setTargetAtTime(0.75, now, tc);
        this.weatherLayerSecondaryGain.gain.setTargetAtTime(0.45, now, tc);
        this.weatherLfo.frequency.setTargetAtTime(0.09, now, tc);
        this.weatherLfoGain.gain.setTargetAtTime(380, now, tc);
        this.weatherRootGain.gain.setTargetAtTime(0.125, now, tc);
        break;
      case 'sandstorm':
        this.weatherFilterPrimary.type = 'bandpass';
        this.weatherFilterPrimary.frequency.setTargetAtTime(430, now, tc);
        this.weatherFilterPrimary.Q.setTargetAtTime(1.8, now, tc);
        this.weatherFilterSecondary.type = 'lowpass';
        this.weatherFilterSecondary.frequency.setTargetAtTime(1150, now, tc);
        this.weatherFilterSecondary.Q.setTargetAtTime(1.1, now, tc);
        this.weatherLayerPrimaryGain.gain.setTargetAtTime(0.62, now, tc);
        this.weatherLayerSecondaryGain.gain.setTargetAtTime(0.35, now, tc);
        this.weatherLfo.frequency.setTargetAtTime(0.13, now, tc);
        this.weatherLfoGain.gain.setTargetAtTime(190, now, tc);
        this.weatherRootGain.gain.setTargetAtTime(0.105, now, tc);
        break;
      case 'hurricane':
        this.weatherFilterPrimary.type = 'bandpass';
        this.weatherFilterPrimary.frequency.setTargetAtTime(520, now, tc);
        this.weatherFilterPrimary.Q.setTargetAtTime(1.6, now, tc);
        this.weatherFilterSecondary.type = 'bandpass';
        this.weatherFilterSecondary.frequency.setTargetAtTime(1900, now, tc);
        this.weatherFilterSecondary.Q.setTargetAtTime(0.65, now, tc);
        this.weatherLayerPrimaryGain.gain.setTargetAtTime(0.7, now, tc);
        this.weatherLayerSecondaryGain.gain.setTargetAtTime(0.55, now, tc);
        this.weatherLfo.frequency.setTargetAtTime(0.24, now, tc);
        this.weatherLfoGain.gain.setTargetAtTime(290, now, tc);
        this.weatherRootGain.gain.setTargetAtTime(0.14, now, tc);
        break;
    }
  }

  private applyRailBedState(smooth: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.railBedGain || !this.railHumOsc || !this.railHumGain || !this.railNoiseFilter || !this.railNoiseGain) {
      return;
    }

    const now = ctx.currentTime;
    const active = this.playing && this.speedMultiplier > 0;
    const tc = smooth ? 0.28 : 0.01;

    this.railBedGain.gain.setTargetAtTime(active ? 1 : 0, now, tc);
    if (!active) return;

    const speedBoost = this.speedMultiplier === 4 ? 1.25 : this.speedMultiplier === 2 ? 1.1 : 1.0;

    if (this.era === 1) {
      // Regional/TER electric & bi-mode soft track hum
      this.railNoiseFilter.frequency.setTargetAtTime(520 * speedBoost, now, tc);
      this.railNoiseGain.gain.setTargetAtTime(0.02, now, tc);
      this.railHumOsc.frequency.setTargetAtTime(68 * speedBoost, now, tc);
      this.railHumGain.gain.setTargetAtTime(0.011, now, tc);
    } else if (this.era === 2) {
      // InterCity 200 smooth high-voltage hum
      this.railNoiseFilter.frequency.setTargetAtTime(760 * speedBoost, now, tc);
      this.railNoiseGain.gain.setTargetAtTime(0.022, now, tc);
      this.railHumOsc.frequency.setTargetAtTime(92 * speedBoost, now, tc);
      this.railHumGain.gain.setTargetAtTime(0.013, now, tc);
    } else {
      // LGV 320 sleek aerodynamic whoosh + subtle harmonic hum
      this.railNoiseFilter.frequency.setTargetAtTime(1280 * speedBoost, now, tc);
      this.railNoiseGain.gain.setTargetAtTime(0.025, now, tc);
      this.railHumOsc.frequency.setTargetAtTime(144 * speedBoost, now, tc);
      this.railHumGain.gain.setTargetAtTime(0.015, now, tc);
    }
  }

  // ---------------------------------------------------------------------------
  // Schedulers (Music + Modern Welded-Rail Rhythm)
  // ---------------------------------------------------------------------------

  private syncSchedulers(): void {
    if (this.disposed || !this.ctx) {
      this.stopSchedulers();
      return;
    }

    const shouldRun = this.playing && this.speedMultiplier > 0;
    if (shouldRun) {
      if (this.schedulerTimer === null) {
        this.nextStepTime = this.ctx.currentTime + 0.08;
        this.schedulerTimer = window.setInterval(() => this.onMusicTick(), 100);
      }
      this.restartRailTicker();
    } else {
      this.stopSchedulers();
      this.releaseActivePads();
    }
  }

  private restartRailTicker(): void {
    if (this.railTimer !== null) {
      window.clearInterval(this.railTimer);
      this.railTimer = null;
    }
    if (!this.playing || this.speedMultiplier === 0 || !this.ctx || this.disposed) return;

    const baseMs = this.era === 1 ? 300 : this.era === 2 ? 250 : 380;
    const speedDiv = this.speedMultiplier === 4 ? 1.55 : this.speedMultiplier === 2 ? 1.25 : 1.0;
    const intervalMs = Math.round(baseMs / speedDiv);

    this.railTimer = window.setInterval(() => this.onRailTick(), intervalMs);
  }

  private stopSchedulers(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.railTimer !== null) {
      window.clearInterval(this.railTimer);
      this.railTimer = null;
    }
  }

  private onRailTick(): void {
    const ctx = this.ctx;
    const out = this.railBedGain;
    if (!ctx || !out || !this.playing || this.speedMultiplier === 0 || ctx.state !== 'running') {
      return;
    }
    if (this.muted || this.masterVolume <= 0.001 || this.sfxVolume <= 0.001) return;

    const t = ctx.currentTime + 0.01;
    const patternStep = this.railBeat % 4;
    this.railBeat++;

    if (this.era === 1) {
      // Soft welded-rail joint click-clack (modern TER)
      if (patternStep === 0 || patternStep === 1) {
        this.playSoftFilteredNoise(ctx, out, t, 0.04, 720, 2.2, 0.016);
      }
    } else if (this.era === 2) {
      // Subtle high-speed welded joint whisper (200 km/h)
      if (patternStep === 0 || patternStep === 2) {
        this.playSoftFilteredNoise(ctx, out, t, 0.036, 940, 2.0, 0.014);
      }
    } else {
      // LGV 320 smooth aerodynamic pulse every 4 beats
      if (patternStep === 0) {
        this.playSoftFilteredNoise(ctx, out, t, 0.22, 1250, 1.1, 0.013);
      }
    }
  }

  private onMusicTick(): void {
    const ctx = this.ctx;
    const out = this.musicDuckGain;
    if (!ctx || !out || !this.playing || this.speedMultiplier === 0 || ctx.state !== 'running') {
      return;
    }

    const now = ctx.currentTime;
    // Prevent note bursts after tab switching
    if (this.nextStepTime < now - 0.35) {
      this.nextStepTime = now + 0.05;
    }

    const config = ERA_MUSIC[this.era];
    const stepDur = 60 / config.bpm / 2;
    const lookahead = 0.24;

    while (this.nextStepTime < now + lookahead) {
      const swingOffset = this.stepIndex % 2 === 1 ? stepDur * config.swing : 0;
      const noteTime = this.nextStepTime + swingOffset;
      this.scheduleEraStep(ctx, out, this.era, config, this.barIndex, this.stepIndex, noteTime, stepDur);

      this.nextStepTime += stepDur;
      this.stepIndex++;
      if (this.stepIndex >= config.stepsPerBar) {
        this.stepIndex = 0;
        this.barIndex = (this.barIndex + 1) % config.chords.length;
      }
    }
  }

  private pseudoRand(): number {
    this.melodySeed = (this.melodySeed * 1664525 + 1013904223) >>> 0;
    return this.melodySeed / 0xffffffff;
  }

  private releaseActivePads(): void {
    for (const stop of this.activePadStops) {
      stop();
    }
    this.activePadStops = [];
  }

  private scheduleEraStep(
    ctx: AudioContext,
    out: AudioNode,
    era: EraNumber,
    config: EraMusicConfig,
    barIdx: number,
    stepIdx: number,
    t: number,
    stepDur: number
  ): void {
    const chord = config.chords[barIdx % config.chords.length];
    const bassMode = config.bassPattern[stepIdx];
    const arpChoice = config.arpPattern[stepIdx];
    const barDur = stepDur * config.stepsPerBar;

    // Subtle bar-downbeat bass & harmonic pad
    if (bassMode > 0) {
      const bassNote = bassMode === 2 ? chord[0] - 5 : chord[0] - 12;
      this.playBassNote(ctx, out, t, midiToFreq(bassNote), era === 3 ? stepDur * 1.6 : stepDur * 2.8, era);
    }

    if (stepIdx === 0) {
      if (era === 1) {
        this.playAnalogPadChord(ctx, out, t, chord.slice(0, 3), barDur * 0.9, 0.022, 920);
      } else if (era === 2) {
        this.playBrassPadChord(ctx, out, t, chord, barDur * 0.96);
      } else {
        this.playShimmerPadChord(ctx, out, t, chord, barDur * 0.96);
      }
    }

    // Primary modern rail arpeggio texture
    if (arpChoice >= 0) {
      const arpMidi = chord[arpChoice % chord.length] + (era === 3 ? 12 : 0);
      const freq = midiToFreq(arpMidi);
      switch (era) {
        case 1:
          if (stepIdx % 2 === 0) {
            this.playPianoNote(ctx, out, t, freq, stepDur * 2.6, 0.072);
          } else {
            this.playMarimbaNote(ctx, out, t, freq * 2, stepDur * 1.1, 0.055);
          }
          break;
        case 2:
          this.playElectricPianoNote(ctx, out, t, freq, stepDur * 2.2, 0.048);
          break;
        case 3:
          this.playPolyPulseNote(ctx, out, t, freq, stepDur * 1.45, stepIdx % 2 === 0 ? 0.062 : 0.042);
          break;
      }
    }

    // Sparse, composed-feeling upper melody voice
    if (config.melodySteps.includes(stepIdx) && this.pseudoRand() < 0.56) {
      const melIdx = (barIdx + stepIdx + Math.floor(this.pseudoRand() * 3)) % config.melodyPool.length;
      const melMidi = config.melodyPool[melIdx];
      const freq = midiToFreq(melMidi);
      switch (era) {
        case 1:
          this.playPianoNote(ctx, out, t, freq, stepDur * 3.0, 0.06);
          break;
        case 2:
          this.playElectricPianoNote(ctx, out, t, freq, stepDur * 2.8, 0.046);
          break;
        case 3:
          this.playHarmonicChime(ctx, out, t, freq, stepDur * 2.4, 0.046);
          break;
      }
    }

    // Delicate modern percussion accents
    if (era === 2 && (stepIdx === 1 || stepIdx === 3 || stepIdx === 5 || stepIdx === 7)) {
      this.playSoftFilteredNoise(ctx, out, t, 0.042, 4800, 1.4, stepIdx % 4 === 3 ? 0.017 : 0.011);
    } else if (era === 3 && stepIdx % 2 === 1) {
      this.playSoftFilteredNoise(ctx, out, t, 0.025, 6200, 2.0, 0.011);
    }
  }

  // ---------------------------------------------------------------------------
  // Musical Voices
  // ---------------------------------------------------------------------------

  private playPianoNote(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, peak: number): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq * 1.0025, t);

    const mix2 = ctx.createGain();
    mix2.gain.value = 0.22;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4800, freq * 6), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 1.8), t + dur * 0.65);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.014);
    g.gain.exponentialRampToValueAtTime(peak * 0.35, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(filter);
    osc2.connect(mix2);
    mix2.connect(filter);
    filter.connect(g);
    g.connect(out);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.04);
    osc2.stop(t + dur + 0.04);
  }

  private playMarimbaNote(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, peak: number): void {
    const osc = ctx.createOscillator();
    const over = ctx.createOscillator();
    const g = ctx.createGain();
    const og = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    over.type = 'sine';
    over.frequency.setValueAtTime(freq * 4, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(dur, 0.42));

    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(peak * 0.22, t + 0.002);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);

    osc.connect(g);
    over.connect(og);
    og.connect(g);
    g.connect(out);

    osc.start(t);
    over.start(t);
    osc.stop(t + dur + 0.04);
    over.stop(t + 0.1);
  }

  private playElectricPianoNote(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, peak: number): void {
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const g = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, t);

    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 2, t);
    modGain.gain.setValueAtTime(freq * 0.85, t);
    modGain.gain.exponentialRampToValueAtTime(freq * 0.04, t + 0.35);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.015);
    g.gain.exponentialRampToValueAtTime(peak * 0.4, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(g);
    g.connect(out);

    carrier.start(t);
    mod.start(t);
    carrier.stop(t + dur + 0.05);
    mod.stop(t + dur + 0.05);
  }

  private playPolyPulseNote(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, peak: number): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 1.003, t);

    filter.type = 'lowpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(Math.min(5400, freq * 5.8), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(600, freq * 1.6), t + dur * 0.65);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak * 0.55, t + 0.009);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(out);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.04);
    osc2.stop(t + dur + 0.04);
  }

  private playHarmonicChime(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, peak: number): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g = ctx.createGain();
    const g2 = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 3, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(peak * 0.14, t + 0.012);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.5);

    osc1.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(out);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.05);
    osc2.stop(t + dur * 0.55 + 0.05);
  }

  private playBassNote(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, era: EraNumber): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = era === 3 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, t);

    filter.type = 'lowpass';
    filter.frequency.value = era === 3 ? 360 : 280;

    const peak = era === 3 ? 0.08 : 0.092;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(out);

    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private playBrassPadChord(ctx: AudioContext, out: AudioNode, t: number, midiNotes: readonly number[], dur: number): void {
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    filter.type = 'lowpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.linearRampToValueAtTime(1080, t + dur * 0.35);
    filter.frequency.linearRampToValueAtTime(520, t + dur);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.032, t + Math.min(0.45, dur * 0.25));
    g.gain.linearRampToValueAtTime(0.024, t + dur * 0.78);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    filter.connect(g);
    g.connect(out);

    const oscs: OscillatorNode[] = [];
    for (const midi of midiNotes.slice(0, 4)) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);
      osc.detune.value = (midi % 2 === 0 ? 1 : -1) * 4.5;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.05);
      oscs.push(osc);
    }
    this.registerPadStop(ctx, g, oscs, t + dur);
  }

  private playAnalogPadChord(
    ctx: AudioContext,
    out: AudioNode,
    t: number,
    midiNotes: readonly number[],
    dur: number,
    peak: number,
    cutoff: number
  ): void {
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 0.65, t);
    filter.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.4);
    filter.frequency.linearRampToValueAtTime(cutoff * 0.55, t + dur);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.55, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    filter.connect(g);
    g.connect(out);

    const oscs: OscillatorNode[] = [];
    for (const midi of midiNotes) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);
      osc.detune.value = (midi % 2 === 0 ? 1 : -1) * 3;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.05);
      oscs.push(osc);
    }
    this.registerPadStop(ctx, g, oscs, t + dur);
  }

  private playShimmerPadChord(ctx: AudioContext, out: AudioNode, t: number, midiNotes: readonly number[], dur: number): void {
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(800, t);
    filter.frequency.linearRampToValueAtTime(2400, t + dur * 0.5);
    filter.frequency.linearRampToValueAtTime(950, t + dur);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.036, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.025, t + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    filter.connect(g);
    g.connect(out);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < midiNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midiNotes[i] + (i === midiNotes.length - 1 ? 12 : 0)), t);
      osc.detune.value = (i - 2) * 3.8;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.08);
      oscs.push(osc);
    }
    this.registerPadStop(ctx, g, oscs, t + dur);
  }

  private registerPadStop(ctx: AudioContext, gainNode: GainNode, oscs: OscillatorNode[], endTime: number): void {
    let released = false;
    const stopFn = (): void => {
      if (released) return;
      released = true;
      const now = ctx.currentTime;
      if (now >= endTime) return;
      try {
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setTargetAtTime(0.0001, now, 0.08);
        for (const osc of oscs) {
          osc.stop(now + 0.35);
        }
      } catch {
        // Ignore already stopped oscillators
      }
    };
    this.activePadStops.push(stopFn);
    if (this.activePadStops.length > 6) {
      this.activePadStops.shift();
    }
  }

  // ---------------------------------------------------------------------------
  // Sound Effects (11 Procedural Cues)
  // ---------------------------------------------------------------------------

  private playCoinCue(ctx: AudioContext, out: AudioNode, t: number, intensity: number): void {
    const pentatonicOffsets = [0, 2, 4, 7, 9, 12];
    const idx = Math.min(pentatonicOffsets.length - 1, Math.floor(intensity * 3.5));
    const rootFreq = midiToFreq(79 + pentatonicOffsets[idx]); // G5 upwards, warm not piercing

    this.playBellPartialTone(ctx, out, t, rootFreq, 0.38, 0.14 + Math.min(0.06, intensity * 0.04));

    if (intensity >= 0.72) {
      // Sparkling major-third / fifth harmonic chime for large fares
      this.playBellPartialTone(ctx, out, t + 0.055, rootFreq * 1.25, 0.44, 0.11);
      if (intensity >= 1.05) {
        this.playBellPartialTone(ctx, out, t + 0.11, rootFreq * 1.5, 0.52, 0.1);
      }
    }
  }

  private playBellPartialTone(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, peak: number): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const g2 = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.004, t);

    filter.type = 'lowpass';
    filter.frequency.value = 5800;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(peak * 0.32, t + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.55);

    osc1.connect(g);
    osc2.connect(g2);
    g2.connect(g);
    g.connect(filter);
    filter.connect(out);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.04);
    osc2.stop(t + dur * 0.6 + 0.04);
  }

  private playBuildCue(ctx: AudioContext, out: AudioNode, t: number, intensity: number): void {
    const jitter = 0.96 + (nowMs() % 17) * 0.0045;
    const gainScale = 0.8 + Math.min(0.45, intensity * 0.35);

    // Warm wooden railway sleeper thump
    const thump = ctx.createOscillator();
    const thumpG = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(148 * jitter, t);
    thump.frequency.exponentialRampToValueAtTime(54, t + 0.095);
    thumpG.gain.setValueAtTime(0.0001, t);
    thumpG.gain.linearRampToValueAtTime(0.24 * gainScale, t + 0.006);
    thumpG.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    thump.connect(thumpG);
    thumpG.connect(out);
    thump.start(t);
    thump.stop(t + 0.15);

    // Metallic rail spike hammer clank
    const partials = [920, 1480, 2290];
    for (let i = 0; i < partials.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(partials[i] * jitter, t);
      const decay = 0.22 - i * 0.045;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((0.085 / (i + 1)) * gainScale, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + decay + 0.03);
    }

    // Crisp hammer strike transient
    this.playSoftFilteredNoise(ctx, out, t, 0.045, 2900, 1.8, 0.09 * gainScale);
  }

  private playWhistleCue(ctx: AudioContext, out: AudioNode, t: number, intensity: number): void {
    const vol = 0.8 + Math.min(0.4, intensity * 0.25);

    if (this.era === 1) {
      // Modern French TER station departure chime (soft rising major chord jingle)
      const tones = [67, 71, 74, 79]; // G-B-D-G
      for (let i = 0; i < tones.length; i++) {
        this.playBellPartialTone(ctx, out, t + i * 0.085, midiToFreq(tones[i]), 0.42, 0.08 * vol);
      }
    } else if (this.era === 2) {
      // Modern European InterCity dual-tone horn
      const dur = 0.62;
      const chord = [64, 68, 71];
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, t);
      filter.frequency.linearRampToValueAtTime(1650, t + 0.12);
      filter.frequency.linearRampToValueAtTime(920, t + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.095 * vol, t + 0.045);
      env.gain.setValueAtTime(0.08 * vol, t + dur * 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      filter.connect(env);
      env.connect(out);

      for (const midi of chord) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(midi), t);
        osc.detune.value = (midi % 2 === 0 ? 1 : -1) * 3.5;
        osc.connect(filter);
        osc.start(t);
        osc.stop(t + dur + 0.05);
      }
      this.playSoftFilteredNoise(ctx, out, t, 0.16, 2300, 1.0, 0.02 * vol);
    } else {
      // TGV high-speed sleek dual-chime air horn
      const dur = 0.72;
      const tones = [69, 76, 81];
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.105 * vol, t + 0.055);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 3200;
      filter.connect(env);
      env.connect(out);

      for (let i = 0; i < tones.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = i === 2 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(tones[i]), t + i * 0.045);
        osc.connect(filter);
        osc.start(t + i * 0.045);
        osc.stop(t + dur + 0.08);
      }
    }
  }

  private playUpgradeCue(ctx: AudioContext, out: AudioNode, t: number, intensity: number): void {
    const notes = [60, 64, 67, 72];
    const scale = 0.85 + Math.min(0.35, intensity * 0.25);
    for (let i = 0; i < notes.length; i++) {
      const start = t + i * 0.065;
      const dur = 0.58 - i * 0.04;
      this.playWarmChordVoice(ctx, out, start, midiToFreq(notes[i]), dur, 0.095 * scale);
    }
  }

  private playBreakdownCue(ctx: AudioContext, out: AudioNode, t: number, intensity: number): void {
    const scale = 0.85 + Math.min(0.3, intensity * 0.2);

    // Muted steam hiss falling in pitch
    if (this.whiteNoiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.6;
      filter.frequency.setValueAtTime(1900, t);
      filter.frequency.exponentialRampToValueAtTime(380, t + 0.62);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11 * scale, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
      src.connect(filter);
      filter.connect(g);
      g.connect(out);
      src.start(t);
      src.stop(t + 0.68);
    }

    // Low mechanical clatter (3 damped knocks)
    const freqs = [175, 132, 98];
    const delays = [0, 0.11, 0.24];
    for (let i = 0; i < freqs.length; i++) {
      const start = t + delays[i];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], start);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.45, start + 0.09);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime((0.14 - i * 0.025) * scale, start + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.13);
    }
  }

  private playRepairCue(ctx: AudioContext, out: AudioNode, t: number, intensity: number): void {
    const scale = 0.85 + Math.min(0.3, intensity * 0.2);

    // Double crisp ratchet wrench click
    for (let i = 0; i < 2; i++) {
      const start = t + i * 0.072;
      this.playSoftFilteredNoise(ctx, out, start, 0.024, 3400 + i * 650, 3.0, 0.13 * scale);
      const tick = ctx.createOscillator();
      const tg = ctx.createGain();
      tick.type = 'triangle';
      tick.frequency.setValueAtTime(1150 + i * 240, start);
      tick.frequency.exponentialRampToValueAtTime(420, start + 0.025);
      tg.gain.setValueAtTime(0.0001, start);
      tg.gain.linearRampToValueAtTime(0.08 * scale, start + 0.002);
      tg.gain.exponentialRampToValueAtTime(0.0001, start + 0.03);
      tick.connect(tg);
      tg.connect(out);
      tick.start(start);
      tick.stop(start + 0.04);
    }

    // Clean high confirmation ping
    this.playBellPartialTone(ctx, out, t + 0.165, midiToFreq(84), 0.36, 0.115 * scale);
  }

  private playAlertCue(ctx: AudioContext, out: AudioNode, t: number, intensity: number): void {
    const scale = 0.85 + Math.min(0.3, intensity * 0.2);
    // Two attentive gentle brass station bell strikes
    this.playBellPartialTone(ctx, out, t, midiToFreq(76), 0.5, 0.12 * scale);
    this.playBellPartialTone(ctx, out, t + 0.25, midiToFreq(76), 0.62, 0.105 * scale);
  }

  private playAchievementCue(ctx: AudioContext, out: AudioNode, t: number): void {
    this.duckMusic(0.32, 1.55, 0.45);
    const arpeggio = [65, 69, 72, 77, 81]; // F major ascending fanfare
    for (let i = 0; i < arpeggio.length; i++) {
      const start = t + i * 0.085;
      this.playWarmChordVoice(ctx, out, start, midiToFreq(arpeggio[i]), 0.85, 0.095);
      this.playBellPartialTone(ctx, out, start, midiToFreq(arpeggio[i] + 12), 0.55, 0.055);
    }
    // Bloom final Fmaj9 shimmer
    const bloomStart = t + 0.42;
    const bloom = [65, 69, 72, 76, 79];
    for (const midi of bloom) {
      this.playWarmChordVoice(ctx, out, bloomStart, midiToFreq(midi), 1.35, 0.055);
    }
  }

  private playEraCue(ctx: AudioContext, out: AudioNode, t: number): void {
    this.duckMusic(0.22, 2.8, 0.65);

    // Grand sweeping 3-chord progression (Fmaj7 -> G6/9 -> Cmaj9 spread majestic voicings)
    const progression: ReadonlyArray<{ start: number; dur: number; notes: readonly number[] }> = [
      { start: 0, dur: 1.05, notes: [41, 53, 57, 60, 64] },
      { start: 0.78, dur: 1.05, notes: [43, 55, 59, 62, 64] },
      { start: 1.55, dur: 2.1, notes: [48, 55, 60, 64, 67, 74] },
    ];

    for (const chord of progression) {
      const cStart = t + chord.start;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 1.0;
      filter.frequency.setValueAtTime(520, cStart);
      filter.frequency.exponentialRampToValueAtTime(2400, cStart + chord.dur * 0.45);
      filter.frequency.exponentialRampToValueAtTime(900, cStart + chord.dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, cStart);
      g.gain.linearRampToValueAtTime(0.052, cStart + 0.16);
      g.gain.setValueAtTime(0.044, cStart + chord.dur * 0.65);
      g.gain.exponentialRampToValueAtTime(0.0001, cStart + chord.dur);

      filter.connect(g);
      g.connect(out);

      for (let i = 0; i < chord.notes.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(chord.notes[i]), cStart);
        osc.detune.value = (i - 2) * 3.5;
        osc.connect(filter);
        osc.start(cStart);
        osc.stop(cStart + chord.dur + 0.08);
      }
    }

    // Sparkling crown chimes atop the resolving chord
    const chimes = [72, 76, 79, 84, 88];
    for (let i = 0; i < chimes.length; i++) {
      this.playBellPartialTone(ctx, out, t + 1.55 + i * 0.09, midiToFreq(chimes[i]), 1.3, 0.052);
    }
  }

  private playClickCue(ctx: AudioContext, out: AudioNode, t: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.026);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.04);

    this.playSoftFilteredNoise(ctx, out, t, 0.016, 2600, 2.2, 0.04);
  }

  private playErrorCue(ctx: AudioContext, out: AudioNode, t: number): void {
    // Soft low double wooden thud (warm, never harsh!)
    const freqs = [138, 102];
    for (let i = 0; i < freqs.length; i++) {
      const start = t + i * 0.085;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], start);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.62, start + 0.095);
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.18, start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
      osc.connect(filter);
      filter.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.14);
    }
  }

  private playWarmChordVoice(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, peak: number): void {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq * 1.003, t);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.25;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 3.8), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 1.5), t + dur);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(g);
    g.connect(out);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.05);
    osc2.stop(t + dur + 0.05);
  }

  private playSoftFilteredNoise(
    ctx: AudioContext,
    out: AudioNode,
    t: number,
    dur: number,
    freq: number,
    q: number,
    peak: number
  ): void {
    if (!this.whiteNoiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);

    src.start(t);
    src.stop(t + dur + 0.03);
  }

  private stopSafe(node: { stop: () => void } | null): void {
    if (!node) return;
    try {
      node.stop();
    } catch {
      // Node may already be stopped or never started
    }
  }

  private disconnectSafe(node: AudioNode | null): void {
    if (!node) return;
    try {
      node.disconnect();
    } catch {
      // Safe cleanup on partially initialized graphs
    }
  }
}
