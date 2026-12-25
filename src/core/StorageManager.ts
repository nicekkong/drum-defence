import {
  AUDIO_OFFSET_MAX_MS,
  AUDIO_OFFSET_MIN_MS,
  SAVE_DEFAULT_VOLUME,
  SAVE_STORAGE_KEY,
} from '../data/balance';
import { DEFAULT_UNLOCKED_GROOVES, GROOVE_ORDER } from '../data/grooves';
import type { DrumId, GrooveId, SaveData } from './types';

export function createDefaultSaveData(): SaveData {
  return {
    gold: 100,
    bestWave: 1,
    bestScore: 0,
    drumLevels: {
      kick: 1,
      snare: 1,
      tom: 1,
      crash: 1,
    },
    unlockedGrooves: [...DEFAULT_UNLOCKED_GROOVES],
    starterGrooveId: 'storm-volley',
    masterVolume: SAVE_DEFAULT_VOLUME,
    bgmEnabled: true,
    inputOffsetMs: 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sanitizeLevel(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.floor(value));
}

function isValidGrooveId(value: unknown): value is GrooveId {
  return typeof value === 'string' && (GROOVE_ORDER as readonly string[]).includes(value);
}

export function loadSaveData(): SaveData {
  const defaults = createDefaultSaveData();
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return defaults;

    const record = parsed as Record<string, unknown>;
    const levelsRaw =
      typeof record.drumLevels === 'object' && record.drumLevels !== null
        ? (record.drumLevels as Record<string, unknown>)
        : {};

    const drumLevels: Record<DrumId, number> = {
      kick: sanitizeLevel(levelsRaw.kick),
      snare: sanitizeLevel(levelsRaw.snare),
      tom: sanitizeLevel(levelsRaw.tom),
      crash: sanitizeLevel(levelsRaw.crash),
    };

    // 기존 V1 세이브 데이터와 하위 호환되도록 기본 해금 악보 병합
    const unlockedSet = new Set<GrooveId>(DEFAULT_UNLOCKED_GROOVES);
    if (Array.isArray(record.unlockedGrooves)) {
      for (const id of record.unlockedGrooves) {
        if (isValidGrooveId(id)) {
          unlockedSet.add(id);
        }
      }
    }
    const unlockedGrooves = Array.from(unlockedSet);

    const starterGrooveId: GrooveId =
      isValidGrooveId(record.starterGrooveId) && unlockedSet.has(record.starterGrooveId)
        ? record.starterGrooveId
        : defaults.starterGrooveId;

    return {
      gold:
        typeof record.gold === 'number' && Number.isFinite(record.gold)
          ? Math.max(0, Math.floor(record.gold))
          : defaults.gold,
      bestWave:
        typeof record.bestWave === 'number' && Number.isFinite(record.bestWave)
          ? Math.max(1, Math.floor(record.bestWave))
          : defaults.bestWave,
      bestScore:
        typeof record.bestScore === 'number' && Number.isFinite(record.bestScore)
          ? Math.max(0, Math.floor(record.bestScore))
          : defaults.bestScore,
      drumLevels,
      unlockedGrooves,
      starterGrooveId,
      masterVolume:
        typeof record.masterVolume === 'number' && Number.isFinite(record.masterVolume)
          ? clamp(record.masterVolume, 0, 1)
          : defaults.masterVolume,
      bgmEnabled: typeof record.bgmEnabled === 'boolean' ? record.bgmEnabled : defaults.bgmEnabled,
      inputOffsetMs:
        typeof record.inputOffsetMs === 'number' && Number.isFinite(record.inputOffsetMs)
          ? Math.round(clamp(record.inputOffsetMs, AUDIO_OFFSET_MIN_MS, AUDIO_OFFSET_MAX_MS))
          : defaults.inputOffsetMs,
    };
  } catch {
    return defaults;
  }
}

export function persistSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 시크릿 모드 등 스토리지 제한 환경에서는 조용히 폴백한다.
  }
}

export function resetSaveData(): SaveData {
  try {
    window.localStorage.removeItem(SAVE_STORAGE_KEY);
  } catch {
    // 시크릿 모드 등 스토리지 제한 환경에서는 조용히 폴백한다.
  }
  return createDefaultSaveData();
}
