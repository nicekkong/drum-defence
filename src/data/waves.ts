import type { WaveDefinition, WaveSpawnGroup } from '../core/types';
import { BASE_BPM } from './balance';

const STATIC_WAVES: readonly WaveDefinition[] = [
  {
    // 경쾌한 튜토리얼 템포: 첫 4박 그루브 악보 습득까지 빠르게 연결
    waveNumber: 1,
    bpm: BASE_BPM,
    clearBonusGold: 40,
    isBossWave: false,
    groups: [
      { enemyType: 'goblin', count: 5, intervalSec: 1.35, startDelaySec: 0.35, pathOffset: 0 },
      { enemyType: 'goblin', count: 3, intervalSec: 1.05, startDelaySec: 7.4, pathOffset: 0.015 },
    ],
  },
  {
    // 미니보스 '오크 전령관' 등장으로 초반부터 리듬 따라치기 듀얼 경험!
    waveNumber: 2,
    bpm: 120,
    clearBonusGold: 65,
    isBossWave: true,
    groups: [
      { enemyType: 'goblin', count: 4, intervalSec: 1.15, startDelaySec: 0.35, pathOffset: -0.015 },
      { enemyType: 'orc_warlord', count: 1, intervalSec: 1.0, startDelaySec: 2.2, pathOffset: 0 },
      { enemyType: 'bat', count: 5, intervalSec: 1.1, startDelaySec: 5.5, pathOffset: 0 },
    ],
  },
  {
    waveNumber: 3,
    bpm: 124,
    clearBonusGold: 95,
    isBossWave: true,
    groups: [
      { enemyType: 'orc', count: 3, intervalSec: 2.4, startDelaySec: 0.4, pathOffset: -0.01 },
      { enemyType: 'boss_ogre', count: 1, intervalSec: 1.0, startDelaySec: 2.6, pathOffset: 0 },
      { enemyType: 'goblin', count: 6, intervalSec: 1.05, startDelaySec: 5.5, pathOffset: 0.02 },
      { enemyType: 'bat', count: 5, intervalSec: 1.15, startDelaySec: 9.5, pathOffset: 0 },
    ],
  },
  {
    waveNumber: 4,
    bpm: 126,
    clearBonusGold: 85,
    isBossWave: false,
    groups: [
      { enemyType: 'bat', count: 9, intervalSec: 0.78, startDelaySec: 0.4, pathOffset: 0 },
      { enemyType: 'orc', count: 5, intervalSec: 2.0, startDelaySec: 1.8, pathOffset: 0.015 },
      { enemyType: 'goblin', count: 9, intervalSec: 0.85, startDelaySec: 6.8, pathOffset: -0.015 },
    ],
  },
  {
    waveNumber: 5,
    bpm: 128,
    clearBonusGold: 110,
    isBossWave: true,
    groups: [
      { enemyType: 'orc_warlord', count: 1, intervalSec: 1.0, startDelaySec: 1.2, pathOffset: 0 },
      { enemyType: 'orc', count: 4, intervalSec: 1.9, startDelaySec: 0.4, pathOffset: -0.015 },
      { enemyType: 'goblin', count: 11, intervalSec: 0.72, startDelaySec: 3.0, pathOffset: 0.02 },
      { enemyType: 'bat', count: 9, intervalSec: 0.72, startDelaySec: 5.8, pathOffset: 0 },
    ],
  },
  {
    waveNumber: 6,
    bpm: 132,
    clearBonusGold: 160,
    isBossWave: true,
    groups: [
      { enemyType: 'orc', count: 5, intervalSec: 1.9, startDelaySec: 0.4, pathOffset: -0.015 },
      { enemyType: 'boss_ogre', count: 1, intervalSec: 1.0, startDelaySec: 2.6, pathOffset: 0 },
      { enemyType: 'bat', count: 10, intervalSec: 0.68, startDelaySec: 4.5, pathOffset: 0 },
      { enemyType: 'boss_ogre', count: 1, intervalSec: 1.0, startDelaySec: 12.0, pathOffset: 0.015 },
      { enemyType: 'goblin', count: 12, intervalSec: 0.75, startDelaySec: 9.0, pathOffset: -0.01 },
    ],
  },
];

export function getWaveDefinition(waveNumber: number): WaveDefinition {
  const safeWave = Math.max(1, Math.floor(waveNumber));
  if (safeWave <= STATIC_WAVES.length) {
    return STATIC_WAVES[safeWave - 1];
  }

  // Wave 7 이상 무한 스케일링 웨이브
  const tier = safeWave - STATIC_WAVES.length;
  const isBossWave = safeWave % 3 === 0 || safeWave % 2 === 0;
  const bpm = Math.min(148, 132 + tier * 2);
  const groups: WaveSpawnGroup[] = [
    {
      enemyType: 'goblin',
      count: 10 + tier * 2,
      intervalSec: Math.max(0.42, 0.78 - tier * 0.04),
      startDelaySec: 0.4,
      pathOffset: -0.015,
    },
    {
      enemyType: 'orc',
      count: 4 + tier,
      intervalSec: Math.max(1.15, 1.85 - tier * 0.08),
      startDelaySec: 1.8,
      pathOffset: 0.015,
    },
    {
      enemyType: 'bat',
      count: 8 + tier * 2,
      intervalSec: Math.max(0.45, 0.74 - tier * 0.04),
      startDelaySec: 4.2,
      pathOffset: 0,
    },
  ];

  if (safeWave % 3 === 0) {
    groups.push({
      enemyType: 'boss_ogre',
      count: Math.min(3, 1 + Math.floor(tier / 3)),
      intervalSec: 7.5,
      startDelaySec: 3.0,
      pathOffset: 0,
    });
  } else if (safeWave % 2 === 0) {
    groups.push({
      enemyType: 'orc_warlord',
      count: 1,
      intervalSec: 1.0,
      startDelaySec: 2.5,
      pathOffset: 0,
    });
  }

  return {
    waveNumber: safeWave,
    bpm,
    clearBonusGold: 115 + tier * 35 + (isBossWave ? 60 : 0),
    isBossWave,
    groups,
  };
}

export function getWaveEnemyHpScale(waveNumber: number): number {
  const safeWave = Math.max(1, waveNumber);
  return 1 + (safeWave - 1) * 0.22 + Math.max(0, safeWave - 6) * 0.14;
}
