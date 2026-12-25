import type { GrooveDefinition, GrooveId } from '../core/types';

export const MAX_EQUIPPED_GROOVES = 4;
export const MAX_GROOVE_LEVEL = 3;
export const GROOVE_BUFFER_TIMEOUT_SEC = 1.6;

export const GROOVE_ORDER: readonly GrooveId[] = [
  'storm-volley',
  'quake-march',
  'thunder-judgment',
  'guardian-hymn',
  'meteor-drop',
  'chrono-freeze',
  'golden-encore',
  'supernova-fill',
];

export const DEFAULT_UNLOCKED_GROOVES: readonly GrooveId[] = [
  'storm-volley',
  'quake-march',
  'thunder-judgment',
  'guardian-hymn',
];

export const GROOVE_DEFINITIONS: Record<GrooveId, GrooveDefinition> = {
  'storm-volley': {
    id: 'storm-volley',
    nameKo: '폭풍 일제사격',
    shortDescKo: '유도 음파탄 연사',
    detailDescKo: '전방 적에게 유도 음파탄 6 / 9 / 12발을 동시 발사합니다.',
    rarity: 'common',
    iconSymbol: '🌪️',
    colorHex: '#f43f5e',
    pattern: ['kick', 'snare', 'kick', 'snare'],
    cooldownSec: 3.5,
    unlockCostGold: 0,
  },
  'quake-march': {
    id: 'quake-march',
    nameKo: '대지 분쇄 행진',
    shortDescKo: '이중 충격파 · 강넉백',
    detailDescKo: '성벽 전방에 이중 대지 충격파를 일으켜 적을 강하게 밀어냅니다.',
    rarity: 'common',
    iconSymbol: '🌋',
    colorHex: '#f59e0b',
    pattern: ['kick', 'kick', 'snare', 'kick'],
    cooldownSec: 4.5,
    unlockCostGold: 0,
  },
  'thunder-judgment': {
    id: 'thunder-judgment',
    nameKo: '뇌신 심판 필인',
    shortDescKo: '초다중 연쇄 벼락',
    detailDescKo: '최대 6 / 9 / 12체의 적에게 연쇄 벼락과 강한 둔화를 내리꽂습니다.',
    rarity: 'rare',
    iconSymbol: '⚡',
    colorHex: '#0ea5e9',
    pattern: ['snare', 'tom', 'tom', 'crash'],
    cooldownSec: 5.5,
    unlockCostGold: 0,
  },
  'guardian-hymn': {
    id: 'guardian-hymn',
    nameKo: '수호의 성가',
    shortDescKo: '성벽 회복 · 보호막',
    detailDescKo: '성벽 체력을 12% / 17% / 22% 회복하고 120 / 190 / 270 보호막을 전개합니다.',
    rarity: 'rare',
    iconSymbol: '🛡️',
    colorHex: '#22c55e',
    pattern: ['tom', 'snare', 'tom', 'snare'],
    cooldownSec: 8.0,
    unlockCostGold: 0,
  },
  'meteor-drop': {
    id: 'meteor-drop',
    nameKo: '운석 낙하 비트',
    shortDescKo: '화염 메테오 광역폭발',
    detailDescKo: '적 밀집 지점에 화염 운석 3 / 4 / 5발을 떨어뜨려 광역 폭발시킵니다.',
    rarity: 'epic',
    iconSymbol: '☄️',
    colorHex: '#ea580c',
    pattern: ['kick', 'kick', 'tom', 'crash'],
    cooldownSec: 6.5,
    unlockCostGold: 80,
  },
  'chrono-freeze': {
    id: 'chrono-freeze',
    nameKo: '시간 정지 녹턴',
    shortDescKo: '전장 전체 빙결 정지',
    detailDescKo: '전장의 모든 몬스터를 2.4 / 3.2 / 4.0초 동안 얼려 움직임을 봉쇄합니다.',
    rarity: 'epic',
    iconSymbol: '❄️',
    colorHex: '#38bdf8',
    pattern: ['tom', 'tom', 'kick', 'tom'],
    cooldownSec: 8.5,
    unlockCostGold: 110,
  },
  'golden-encore': {
    id: 'golden-encore',
    nameKo: '황금 앙코르 리프',
    shortDescKo: '보너스 골드 · 크래시 충전',
    detailDescKo: '황금 음파로 적당 보너스 골드를 약탈하고 크래시 게이지를 30% 채웁니다.',
    rarity: 'rare',
    iconSymbol: '🪙',
    colorHex: '#eab308',
    pattern: ['snare', 'snare', 'kick', 'crash'],
    cooldownSec: 6.0,
    unlockCostGold: 130,
  },
  'supernova-fill': {
    id: 'supernova-fill',
    nameKo: '초신성 드럼 솔로',
    shortDescKo: '전 화면 4원소 초신성',
    detailDescKo: '4종 북의 공명으로 화면 전체에 특대 음파 폭격과 히트스톱을 발동합니다.',
    rarity: 'epic',
    iconSymbol: '🌟',
    colorHex: '#facc15',
    pattern: ['kick', 'snare', 'tom', 'crash'],
    cooldownSec: 7.5,
    unlockCostGold: 160,
  },
};

export const BOSS_DUEL_PATTERNS_NORMAL: readonly (readonly [
  'kick' | 'snare' | 'tom' | 'crash',
  'kick' | 'snare' | 'tom' | 'crash',
  'kick' | 'snare' | 'tom' | 'crash',
  'kick' | 'snare' | 'tom' | 'crash',
])[] = [
  ['kick', 'snare', 'kick', 'snare'],
  ['kick', 'kick', 'snare', 'snare'],
  ['snare', 'kick', 'tom', 'snare'],
  ['kick', 'tom', 'kick', 'tom'],
];

export const BOSS_DUEL_PATTERNS_ELITE: readonly (readonly [
  'kick' | 'snare' | 'tom' | 'crash',
  'kick' | 'snare' | 'tom' | 'crash',
  'kick' | 'snare' | 'tom' | 'crash',
  'kick' | 'snare' | 'tom' | 'crash',
])[] = [
  ['kick', 'snare', 'tom', 'crash'],
  ['kick', 'kick', 'tom', 'crash'],
  ['snare', 'tom', 'kick', 'crash'],
  ['tom', 'snare', 'tom', 'crash'],
];
