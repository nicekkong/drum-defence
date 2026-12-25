import { getBeatIntervalSec } from '../core/RhythmJudge';

export type BeatCallback = (beatIndex: number, scheduledTimeSec: number) => void;

/**
 * Web Audio API AudioContext.currentTime을 단일 시간 기준으로 사용하는 정밀 BPM 스케줄러.
 * setTimeout은 오직 Lookahead 선행 스케줄링 확인 주기로만 사용하며 실제 박자 기준은 audioContext.currentTime이다.
 */
export class AudioClock {
  private ctx: AudioContext | null = null;
  private beatAnchorSec = 0;
  private bpm = 116;
  private running = false;
  private nextBeatIndex = 0;
  private schedulerTimer: number | null = null;
  private onBeat: BeatCallback | null = null;
  private fallbackStartMs = performance.now();

  private readonly lookaheadMs = 25;
  private readonly scheduleAheadSec = 0.11;

  getContext(): AudioContext | null {
    return this.ctx;
  }

  unlock(): AudioContext | null {
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) {
        return null;
      }
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // 일부 브라우저 정책으로 차단된 경우 다음 사용자 입력에서 재시도한다.
      });
    }
    return this.ctx;
  }

  getCurrentTimeSec(): number {
    if (this.ctx && this.ctx.state === 'running') {
      return this.ctx.currentTime;
    }
    return (performance.now() - this.fallbackStartMs) / 1000;
  }

  getBeatAnchorSec(): number {
    return this.beatAnchorSec;
  }

  getBpm(): number {
    return this.bpm;
  }

  setBpm(newBpm: number): void {
    const now = this.getCurrentTimeSec();
    const prevInterval = getBeatIntervalSec(this.bpm);
    const phase = (((now - this.beatAnchorSec) % prevInterval) + prevInterval) % prevInterval;
    const phaseRatio = phase / prevInterval;
    this.bpm = Math.max(60, Math.min(180, newBpm));
    const nextInterval = getBeatIntervalSec(this.bpm);
    this.beatAnchorSec = now - phaseRatio * nextInterval;
    this.nextBeatIndex = Math.ceil((now - this.beatAnchorSec) / nextInterval);
  }

  start(bpm: number, callback: BeatCallback): void {
    this.unlock();
    this.bpm = Math.max(60, Math.min(180, bpm));
    this.onBeat = callback;
    const now = this.getCurrentTimeSec();
    this.beatAnchorSec = now;
    this.nextBeatIndex = 0;
    this.running = true;

    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
    }
    this.tick();
    this.schedulerTimer = window.setInterval(() => this.tick(), this.lookaheadMs);
  }

  stop(): void {
    this.running = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private tick(): void {
    if (!this.running || !this.onBeat) return;
    const now = this.getCurrentTimeSec();
    const interval = getBeatIntervalSec(this.bpm);

    // 탭 전환/일시 정지 등으로 너무 오래 지난 박자는 건너뛰어 몰아치기 방지
    const behindThreshold = this.beatAnchorSec + this.nextBeatIndex * interval;
    if (now - behindThreshold > interval * 1.5) {
      this.nextBeatIndex = Math.ceil((now - this.beatAnchorSec) / interval);
    }

    while (this.beatAnchorSec + this.nextBeatIndex * interval < now + this.scheduleAheadSec) {
      const scheduledTime = this.beatAnchorSec + this.nextBeatIndex * interval;
      this.onBeat(this.nextBeatIndex, scheduledTime);
      this.nextBeatIndex += 1;
    }
  }
}
