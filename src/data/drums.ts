import type { DrumDefinition, DrumId } from '../core/types';

export const DRUM_ORDER: readonly DrumId[] = ['kick', 'snare', 'tom', 'crash'];

export const DRUM_DEFINITIONS: Record<DrumId, DrumDefinition> = {
  kick: {
    id: 'kick',
    nameKo: '킥',
    roleKo: '충격파 · 넉백',
    keyCode: 'KeyD',
    keyLabel: 'D',
    colorHex: '#f59e0b',
    accentDarkHex: '#92400e',
    baseDamage: 46,
    damagePerLevel: 12,
    baseUpgradeCost: 45,
    upgradeCostGrowth: 1.55,
    towerSlotX: 0.15,
    towerSlotY: 0.815,
    flipSprite: false,
  },
  snare: {
    id: 'snare',
    nameKo: '스네어',
    roleKo: '고속 연사',
    keyCode: 'KeyF',
    keyLabel: 'F',
    colorHex: '#f43f5e',
    accentDarkHex: '#9f1239',
    baseDamage: 28,
    damagePerLevel: 8,
    baseUpgradeCost: 40,
    upgradeCostGrowth: 1.55,
    towerSlotX: 0.36,
    towerSlotY: 0.84,
    flipSprite: false,
  },
  tom: {
    id: 'tom',
    nameKo: '탐',
    roleKo: '연쇄 번개 · 둔화',
    keyCode: 'KeyJ',
    keyLabel: 'J',
    colorHex: '#0ea5e9',
    accentDarkHex: '#075985',
    baseDamage: 32,
    damagePerLevel: 9,
    baseUpgradeCost: 50,
    upgradeCostGrowth: 1.55,
    towerSlotX: 0.64,
    towerSlotY: 0.84,
    flipSprite: true,
  },
  crash: {
    id: 'crash',
    nameKo: '크래시',
    roleKo: '전체 음파 필살기',
    keyCode: 'KeyK',
    keyLabel: 'K',
    colorHex: '#facc15',
    accentDarkHex: '#854d0e',
    baseDamage: 185,
    damagePerLevel: 48,
    baseUpgradeCost: 60,
    upgradeCostGrowth: 1.6,
    towerSlotX: 0.85,
    towerSlotY: 0.815,
    flipSprite: true,
  },
};

export function getDrumUpgradeCost(drumId: DrumId, currentLevel: number): number {
  const def = DRUM_DEFINITIONS[drumId];
  return Math.round(def.baseUpgradeCost * Math.pow(def.upgradeCostGrowth, Math.max(0, currentLevel - 1)));
}

export function getDrumBaseDamage(drumId: DrumId, currentLevel: number): number {
  const def = DRUM_DEFINITIONS[drumId];
  return def.baseDamage + def.damagePerLevel * Math.max(0, currentLevel - 1);
}
