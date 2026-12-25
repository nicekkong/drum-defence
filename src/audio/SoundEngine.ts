import type { BossDuelPhase, DrumId, JudgmentGrade } from '../core/types';
import { AudioClock } from './AudioClock';

export interface BackingBeatContext {
  readonly combo: number;
  readonly isFever: boolean;
  readonly bossActive: boolean;
  readonly duelPhase: BossDuelPhase;
}

/**
 * 외부 오디오 에셋(AudioBuffer) 재생과 Web Audio 프로시저럴 합성을
 * 동일한 인터페이스로 추상화하는 모듈형 사운드 엔진 인터페이스.
 */
export interface ISoundEngine {
  setVolume(volume: number): void;
  setBgmEnabled(enabled: boolean): void;
  playBackingBeat(beatIndex: number, scheduledTimeSec: number, context?: BackingBeatContext): void;
  playDrum(drumId: DrumId, grade: JudgmentGrade, isUltimate: boolean): void;
  playBossDuelPrompt(drumId: DrumId): void;
  playGrooveCast(isEpic: boolean): void;
  playDuelResult(success: boolean): void;
  playEnemyKill(isBoss: boolean): void;
  playWaveClear(): void;
  playUpgrade(): void;
  playCastleHit(): void;
  loadSample(drumId: DrumId, url: string): Promise<void>;
}

const BASS_LINE_HZ = [73.42, 73.42, 87.31, 98.0, 110.0, 98.0, 87.31, 82.41]; // D minor war groove
const CHORD_ROOTS_HZ = [
  [146.83, 174.61, 220.0], // Dm
  [116.54, 146.83, 174.61], // Bb
  [130.81, 164.81, 196.0], // C
  [110.0, 138.59, 164.81], // A
];
const FEVER_LEAD_HZ = [587.33, 698.46, 880.0, 698.46, 783.99, 659.25, 587.33, 440.0];

export class ProceduralSoundEngine implements ISoundEngine {
  private volume = 0.75;
  private bgmEnabled = true;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly samples = new Map<DrumId, AudioBuffer>();

  constructor(private readonly clock: AudioClock) {}

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
  }

  async loadSample(drumId: DrumId, url: string): Promise<void> {
    const ctx = this.clock.getContext();
    if (!ctx) return;
    try {
      const response = await fetch(url);
      if (!response.ok) return;
      const buffer = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buffer);
      this.samples.set(drumId, decoded);
    } catch {
      // 외부 에셋 로드 실패 시 자동으로 프로시저럴 합성음 폴백 사용
    }
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const sampleCount = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playBufferSample(ctx: AudioContext, buffer: AudioBuffer, time: number, gainVal: number): void {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, time);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(time);
  }

  playBackingBeat(
    beatIndex: number,
    scheduledTimeSec: number,
    context: BackingBeatContext = { combo: 0, isFever: false, bossActive: false, duelPhase: 'inactive' },
  ): void {
    if (!this.bgmEnabled || this.volume <= 0.01) return;
    const ctx = this.clock.getContext();
    if (!ctx || ctx.state !== 'running') return;

    const t = Math.max(ctx.currentTime, scheduledTimeSec);
    const beatInBar = ((beatIndex % 4) + 4) % 4;
    const step8 = ((beatIndex % 8) + 8) % 8;
    const barIdx = Math.floor(Math.max(0, beatIndex) / 4) % 4;

    // 보스 리듬 듀얼 LISTEN 중에는 배경음을 덕킹하여 보스 시범 연주 음색을 선명하게 분리
    if (context.duelPhase === 'listen') {
      this.synthKick(ctx, t, this.volume * 0.14, 72, 38, 0.22);
      return;
    }

    const baseGain = this.volume * (context.isFever ? 0.28 : 0.23);

    // Layer 1 (기본): 전쟁 북 퍼커션 그루브
    if (beatInBar === 0) {
      this.synthKick(ctx, t, baseGain * 1.15, 118, 42, 0.19);
      this.synthWoodenTick(ctx, t, baseGain * 0.45, 860);
    } else if (beatInBar === 2) {
      this.synthKick(ctx, t, baseGain * 0.9, 106, 46, 0.16);
      this.synthWoodenTick(ctx, t, baseGain * 0.34, 620);
    } else {
      this.synthShaker(ctx, t, baseGain * 0.45, 0.06);
      this.synthWoodenTick(ctx, t, baseGain * 0.32, 660);
    }

    // Layer 2 (6콤보 이상 또는 보스전): D minor 펀치 베이스라인
    if (context.combo >= 6 || context.bossActive || context.isFever) {
      const bassFreq = BASS_LINE_HZ[step8];
      this.synthBass(ctx, t, this.volume * 0.15, bassFreq, 0.28);
    }

    // Layer 3 (12콤보 이상 또는 보스전): 판타지 코드 패드/아르페지오
    if (context.combo >= 12 || context.bossActive || context.isFever) {
      const chord = CHORD_ROOTS_HZ[barIdx];
      const noteFreq = chord[beatInBar % chord.length] * 2;
      this.synthChime(ctx, t, this.volume * 0.085, noteFreq, 0.26);
      this.synthShaker(ctx, t + 0.01, baseGain * 0.24, 0.045);
    }

    // Layer 4 (피버 타임): 옥타브 리드 멜로디 모티프
    if (context.isFever) {
      const leadFreq = FEVER_LEAD_HZ[step8];
      this.synthLead(ctx, t, this.volume * 0.11, leadFreq, 0.22);
    }
  }

  playBossDuelPrompt(drumId: DrumId): void {
    const ctx = this.clock.unlock();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const g = this.volume * 0.65;
    // 보스 워드럼 저음 + 해당 드럼 패드 음색을 동시에 들려주어 귀로도 직관 구분
    this.synthKick(ctx, t, g * 0.55, 86, 36, 0.2);
    switch (drumId) {
      case 'kick':
        this.synthKick(ctx, t, g * 1.15, 165, 38, 0.26);
        break;
      case 'snare':
        this.synthSnare(ctx, t, g * 0.95);
        break;
      case 'tom':
        this.synthTom(ctx, t, g * 1.0);
        break;
      case 'crash':
        this.synthCrash(ctx, t, g * 0.9, false);
        break;
    }
  }

  playGrooveCast(isEpic: boolean): void {
    const ctx = this.clock.unlock();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const notes = isEpic ? [293.66, 440, 587.33, 880, 1174.66] : [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      this.synthChime(ctx, t + i * 0.045, this.volume * (isEpic ? 0.22 : 0.17), freq, 0.42);
    });
  }

  playDuelResult(success: boolean): void {
    const ctx = this.clock.unlock();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    if (success) {
      this.synthKick(ctx, t, this.volume * 0.72, 200, 32, 0.4);
      const fanfare = [587.33, 739.99, 880, 1174.66];
      fanfare.forEach((freq, i) => {
        this.synthChime(ctx, t + i * 0.06, this.volume * 0.24, freq, 0.48);
      });
    } else {
      this.synthBass(ctx, t, this.volume * 0.35, 110, 0.32);
      this.synthBass(ctx, t + 0.12, this.volume * 0.35, 73.42, 0.42);
    }
  }

  playDrum(drumId: DrumId, grade: JudgmentGrade, isUltimate: boolean): void {
    const ctx = this.clock.unlock();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const gradeBoost = grade === 'PERFECT' ? 1.0 : grade === 'GREAT' ? 0.88 : grade === 'GOOD' ? 0.78 : 0.56;
    const g = this.volume * 0.58 * gradeBoost;

    const sample = this.samples.get(drumId);
    if (sample && !isUltimate) {
      this.playBufferSample(ctx, sample, t, g);
      return;
    }

    switch (drumId) {
      case 'kick':
        this.synthKick(ctx, t, g * 1.25, 175, 36, 0.28);
        break;
      case 'snare':
        this.synthSnare(ctx, t, g * 1.0);
        break;
      case 'tom':
        this.synthTom(ctx, t, g * 1.05);
        break;
      case 'crash':
        this.synthCrash(ctx, t, g * (isUltimate ? 1.35 : 0.75), isUltimate);
        break;
    }

    if (grade === 'PERFECT') {
      this.synthChime(ctx, t, this.volume * 0.16, 1046.5, 0.14);
    } else if (grade === 'GREAT') {
      this.synthChime(ctx, t, this.volume * 0.10, 783.99, 0.1);
    }
  }

  playEnemyKill(isBoss: boolean): void {
    const ctx = this.clock.getContext();
    if (!ctx || ctx.state !== 'running' || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    if (isBoss) {
      this.synthKick(ctx, t, this.volume * 0.75, 220, 28, 0.55);
      this.synthChime(ctx, t + 0.04, this.volume * 0.24, 523.25, 0.45);
      this.synthChime(ctx, t + 0.12, this.volume * 0.24, 659.25, 0.45);
      this.synthChime(ctx, t + 0.20, this.volume * 0.28, 783.99, 0.55);
    } else {
      this.synthChime(ctx, t, this.volume * 0.12, 880 + Math.random() * 140, 0.09);
    }
  }

  playWaveClear(): void {
    const ctx = this.clock.getContext();
    if (!ctx || ctx.state !== 'running' || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.synthChime(ctx, t + i * 0.09, this.volume * 0.2, freq, 0.35);
    });
  }

  playUpgrade(): void {
    const ctx = this.clock.unlock();
    if (!ctx || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    this.synthChime(ctx, t, this.volume * 0.2, 587.33, 0.14);
    this.synthChime(ctx, t + 0.07, this.volume * 0.22, 880, 0.22);
  }

  playCastleHit(): void {
    const ctx = this.clock.getContext();
    if (!ctx || ctx.state !== 'running' || this.volume <= 0.01) return;
    const t = ctx.currentTime;
    this.synthKick(ctx, t, this.volume * 0.42, 95, 32, 0.24);
  }

  private synthKick(
    ctx: AudioContext,
    time: number,
    gainPeak: number,
    startFreq: number,
    endFreq: number,
    duration: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + duration * 0.55);
    gain.gain.setValueAtTime(gainPeak, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private synthBass(
    ctx: AudioContext,
    time: number,
    gainPeak: number,
    freq: number,
    duration: number,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    gain.gain.setValueAtTime(gainPeak, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private synthLead(
    ctx: AudioContext,
    time: number,
    gainPeak: number,
    freq: number,
    duration: number,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, time);
    gain.gain.setValueAtTime(gainPeak, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + duration + 0.02);
  }

  private synthSnare(ctx: AudioContext, time: number, gainPeak: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, time);
    filter.Q.setValueAtTime(1.1, time);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(gainPeak * 0.85, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(time);
    noise.stop(time + 0.18);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(230, time);
    osc.frequency.exponentialRampToValueAtTime(125, time + 0.09);
    oGain.gain.setValueAtTime(gainPeak * 0.72, time);
    oGain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.13);
  }

  private synthTom(ctx: AudioContext, time: number, gainPeak: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(295, time);
    osc.frequency.exponentialRampToValueAtTime(118, time + 0.2);
    gain.gain.setValueAtTime(gainPeak * 0.95, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.26);

    const spark = ctx.createOscillator();
    const sGain = ctx.createGain();
    spark.type = 'triangle';
    spark.frequency.setValueAtTime(1240, time);
    spark.frequency.exponentialRampToValueAtTime(420, time + 0.08);
    sGain.gain.setValueAtTime(gainPeak * 0.28, time);
    sGain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    spark.connect(sGain);
    sGain.connect(ctx.destination);
    spark.start(time);
    spark.stop(time + 0.1);
  }

  private synthCrash(ctx: AudioContext, time: number, gainPeak: number, isUltimate: boolean): void {
    const duration = isUltimate ? 0.72 : 0.22;
    const noise = ctx.createBufferSource();
    noise.buffer = this.ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(isUltimate ? 3200 : 5200, time);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(gainPeak * 0.65, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(time);
    noise.stop(time + duration + 0.02);

    if (isUltimate) {
      this.synthKick(ctx, time, gainPeak * 0.95, 190, 32, 0.45);
      const chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((f) => this.synthChime(ctx, time, gainPeak * 0.24, f, 0.52));
    }
  }

  private synthShaker(ctx: AudioContext, time: number, gainPeak: number, duration: number): void {
    const noise = ctx.createBufferSource();
    noise.buffer = this.ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6400, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(time);
    noise.stop(time + duration + 0.01);
  }

  private synthWoodenTick(ctx: AudioContext, time: number, gainPeak: number, freq: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.6, time + 0.035);
    gain.gain.setValueAtTime(gainPeak, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.045);
  }

  private synthChime(
    ctx: AudioContext,
    time: number,
    gainPeak: number,
    freq: number,
    duration: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(gainPeak, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + duration + 0.01);
  }
}
