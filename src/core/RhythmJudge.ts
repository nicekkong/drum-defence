import {
  GREAT_WINDOW_MS,
  GOOD_WINDOW_MS,
  JUDGMENT_MULTIPLIERS,
  PERFECT_WINDOW_MS,
} from '../data/balance';
import type { JudgmentGrade, JudgmentResult } from './types';

/**
 * AudioContext.currentTime 기반 단일 시간 기준(Single Source of Truth) 리듬 판정기.
 */
export function getBeatIntervalSec(bpm: number): number {
  const safeBpm = Math.max(40, bpm);
  return 60 / safeBpm;
}

export function getBeatPhase(
  audioTimeSec: number,
  beatAnchorSec: number,
  bpm: number,
  inputOffsetMs: number,
): number {
  const interval = getBeatIntervalSec(bpm);
  const compensatedTime = audioTimeSec - inputOffsetMs / 1000;
  const elapsed = compensatedTime - beatAnchorSec;
  const mod = ((elapsed % interval) + interval) % interval;
  return mod / interval;
}

export function judgeBeatInput(
  audioTimeSec: number,
  beatAnchorSec: number,
  bpm: number,
  inputOffsetMs: number,
): JudgmentResult {
  const interval = getBeatIntervalSec(bpm);
  const compensatedTime = audioTimeSec - inputOffsetMs / 1000;
  const elapsed = compensatedTime - beatAnchorSec;
  const exactBeat = elapsed / interval;
  const nearestBeatIndex = Math.round(exactBeat);
  const deltaSec = elapsed - nearestBeatIndex * interval;
  const deltaMs = deltaSec * 1000;
  const absDeltaMs = Math.abs(deltaMs);

  let grade: JudgmentGrade;
  if (absDeltaMs <= PERFECT_WINDOW_MS) {
    grade = 'PERFECT';
  } else if (absDeltaMs <= GREAT_WINDOW_MS) {
    grade = 'GREAT';
  } else if (absDeltaMs <= GOOD_WINDOW_MS) {
    grade = 'GOOD';
  } else {
    grade = 'OFF_BEAT';
  }

  let timingHint: 'EARLY' | 'LATE' | 'ON_TIME' = 'ON_TIME';
  if (absDeltaMs > PERFECT_WINDOW_MS * 0.65) {
    timingHint = deltaMs < 0 ? 'EARLY' : 'LATE';
  }

  return {
    grade,
    beatIndex: nearestBeatIndex,
    deltaMs,
    multiplier: JUDGMENT_MULTIPLIERS[grade],
    timingHint,
  };
}
