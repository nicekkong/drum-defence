import type { JudgmentGrade, PathWaypoint } from '../core/types';

export const BASE_BPM = 116;

// 리듬 판정 허용 오차 (밀리초 단위, 절대값 기준)
export const PERFECT_WINDOW_MS = 68;
export const GREAT_WINDOW_MS = 135;
export const GOOD_WINDOW_MS = 210;

export const JUDGMENT_MULTIPLIERS: Record<JudgmentGrade, number> = {
  PERFECT: 2.0,
  GREAT: 1.45,
  GOOD: 1.0,
  OFF_BEAT: 0.45,
};

export const JUDGMENT_SCORE_BASE: Record<JudgmentGrade, number> = {
  PERFECT: 120,
  GREAT: 80,
  GOOD: 45,
  OFF_BEAT: 10,
};

// 콤보 및 피버 밸런스
export const FEVER_TRIGGER_COMBO = 16;
export const FEVER_DURATION_SEC = 8.0;
export const FEVER_DAMAGE_MULTIPLIER = 1.6;
export const FEVER_COMBO_GOLD_MULTIPLIER = 1.35;

// 크래시 심벌 궁극기 충전량
export const CRASH_GAUGE_MAX = 100;
export const CRASH_FILL_BY_GRADE: Record<JudgmentGrade, number> = {
  PERFECT: 10,
  GREAT: 6.5,
  GOOD: 4,
  OFF_BEAT: 1,
};
export const CRASH_FILL_PER_KILL = 2.8;
export const CRASH_PARTIAL_SHOT_BONUS = 2.0;

// 성벽 및 입력 제약
export const BASE_CASTLE_HP = 1000;
export const WALL_LINE_Y = 0.80;
export const SPAWN_LINE_Y = 0.07;
export const MIN_PAD_INTERVAL_SEC = 0.11;

// 보조 자동 사격 (리듬 타격이 주력 화력이 되도록 보조 수준 유지)
export const AUTO_TURRET_INTERVAL_SEC = 1.25;
export const AUTO_TURRET_DAMAGE = 14;

// 스킬 효과 수치
export const KICK_WAVE_RANGE_Y = 0.34;
export const KICK_KNOCKBACK_FORCE = 0.16;
export const SNARE_BASE_PROJECTILES = 2;
export const SNARE_PROJECTILE_SPEED = 1.38;
export const TOM_BASE_CHAINS = 3;
export const TOM_CHAIN_RANGE = 0.34;
export const TOM_SLOW_FACTOR = 0.52;
export const TOM_SLOW_DURATION_SEC = 2.6;
export const CASTLE_REPAIR_RATIO = 0.30;

// 오디오 오프셋 허용 범위 (ms)
export const AUDIO_OFFSET_MIN_MS = -120;
export const AUDIO_OFFSET_MAX_MS = 120;

// battlefield-bg.webp 돌길 곡선에 맞춘 지상 몬스터 이동 경로 (정규화 좌표 0..1)
// 상단 우측 울타리 바깥쪽 S자 커브를 따라 발끝이 돌길 중앙에 맞도록 10개 지점으로 세분화
export const GROUND_PATH_WAYPOINTS: readonly PathWaypoint[] = [
  { x: 0.56, y: 0.02 },
  { x: 0.72, y: 0.11 },
  { x: 0.70, y: 0.21 },
  { x: 0.50, y: 0.28 },
  { x: 0.24, y: 0.38 },
  { x: 0.22, y: 0.47 },
  { x: 0.46, y: 0.56 },
  { x: 0.69, y: 0.64 },
  { x: 0.55, y: 0.73 },
  { x: 0.46, y: WALL_LINE_Y },
];

export const SAVE_STORAGE_KEY = 'drum-defence-save-v1';
export const SAVE_DEFAULT_VOLUME = 0.75;
