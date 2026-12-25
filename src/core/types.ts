export type DrumId = 'kick' | 'snare' | 'tom' | 'crash';

export type EnemyType = 'goblin' | 'orc' | 'bat' | 'orc_warlord' | 'boss_ogre';

export type JudgmentGrade = 'PERFECT' | 'GREAT' | 'GOOD' | 'OFF_BEAT';

export type SkillRarity = 'common' | 'rare' | 'epic';

export type GrooveId =
  | 'storm-volley'
  | 'quake-march'
  | 'thunder-judgment'
  | 'guardian-hymn'
  | 'meteor-drop'
  | 'chrono-freeze'
  | 'golden-encore'
  | 'supernova-fill';

export type SkillId =
  | 'double-pedal'
  | 'rapid-snare'
  | 'chain-thunder'
  | 'cymbal-overdrive'
  | 'golden-groove'
  | 'castle-repair'
  | 'heavy-impact'
  | 'fever-rush'
  | 'bounty-hunter';

export type GameScreen = 'lobby' | 'playing' | 'paused' | 'skill-select' | 'gameover';

export type BossDuelPhase = 'inactive' | 'listen' | 'repeat' | 'result';

export interface JudgmentResult {
  readonly grade: JudgmentGrade;
  readonly beatIndex: number;
  readonly deltaMs: number;
  readonly multiplier: number;
  readonly timingHint: 'EARLY' | 'LATE' | 'ON_TIME';
}

export interface DrumDefinition {
  readonly id: DrumId;
  readonly nameKo: string;
  readonly roleKo: string;
  readonly keyCode: string;
  readonly keyLabel: string;
  readonly colorHex: string;
  readonly accentDarkHex: string;
  readonly baseDamage: number;
  readonly damagePerLevel: number;
  readonly baseUpgradeCost: number;
  readonly upgradeCostGrowth: number;
  readonly towerSlotX: number;
  readonly towerSlotY: number;
  readonly flipSprite?: boolean;
}

export interface EnemyDefinition {
  readonly type: EnemyType;
  readonly nameKo: string;
  readonly spritePath: string;
  readonly maxHp: number;
  readonly speed: number;
  readonly castleDamage: number;
  readonly attackIntervalSec: number;
  readonly goldReward: number;
  readonly scoreReward: number;
  readonly radius: number;
  readonly knockbackResist: number;
  readonly isFlying: boolean;
  readonly isBoss: boolean;
  readonly kickBonusMultiplier: number;
  readonly snareTomBonusMultiplier: number;
}

export interface WaveSpawnGroup {
  readonly enemyType: EnemyType;
  readonly count: number;
  readonly intervalSec: number;
  readonly startDelaySec: number;
  readonly pathOffset: number;
}

export interface WaveDefinition {
  readonly waveNumber: number;
  readonly bpm: number;
  readonly clearBonusGold: number;
  readonly isBossWave: boolean;
  readonly groups: readonly WaveSpawnGroup[];
}

export interface SkillDefinition {
  readonly id: SkillId;
  readonly nameKo: string;
  readonly descriptionKo: string;
  readonly rarity: SkillRarity;
  readonly iconSymbol: string;
  readonly colorHex: string;
}

export interface GrooveDefinition {
  readonly id: GrooveId;
  readonly nameKo: string;
  readonly shortDescKo: string;
  readonly detailDescKo: string;
  readonly rarity: SkillRarity;
  readonly iconSymbol: string;
  readonly colorHex: string;
  readonly pattern: readonly [DrumId, DrumId, DrumId, DrumId];
  readonly cooldownSec: number;
  readonly unlockCostGold: number;
}

export interface EquippedGrooveState {
  readonly id: GrooveId;
  level: number;
  cooldownRemainingSec: number;
  readonly cooldownTotalSec: number;
  matchedSteps: number;
  justTriggeredTimer: number;
}

export interface GrooveRewardChoice {
  readonly kind: 'acquire' | 'upgrade' | 'replace' | 'encore-bonus';
  readonly grooveId: GrooveId;
  readonly targetLevel: number;
  readonly replaceSlotIndex?: number;
  readonly titleKo: string;
  readonly subtitleKo: string;
  readonly rarity: SkillRarity;
  readonly iconSymbol: string;
  readonly pattern: readonly [DrumId, DrumId, DrumId, DrumId];
}

export interface BossDuelState {
  readonly phase: BossDuelPhase;
  readonly bossNameKo: string;
  readonly pattern: readonly DrumId[];
  readonly activeStepIndex: number;
  readonly stepResults: readonly ('pending' | 'hit' | 'miss')[];
  readonly lastOutcome: 'none' | 'success' | 'fail';
}

export interface ActiveSkillModifiers {
  doublePedalLevel: number;
  rapidSnareBonus: number;
  chainThunderBonus: number;
  cymbalOverdriveBonus: number;
  goldenGrooveBonus: number;
  heavyImpactBonus: number;
  feverRushBonus: number;
  bountyHunterBonus: number;
}

export interface EnemyEntity {
  id: number;
  type: EnemyType;
  x: number;
  y: number;
  pathProgress: number;
  laneOffset: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  slowTimer: number;
  slowFactor: number;
  stunTimer: number;
  freezeTimer: number;
  duelCooldownTimer: number;
  hitFlashTimer: number;
  knockbackVelocity: number;
  attackCooldown: number;
  wobblePhase: number;
  atWall: boolean;
  isBoss: boolean;
  isFlying: boolean;
  alive: boolean;
}

export interface ProjectileEntity {
  active: boolean;
  x: number;
  y: number;
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  targetId: number | null;
  damage: number;
  drumId: DrumId;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
  isAutoShot: boolean;
  isCritical: boolean;
}

export interface ShockwaveEntity {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
  isFullScreen: boolean;
}

export interface LightningArcEntity {
  active: boolean;
  points: { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
}

export interface ParticleEntity {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  shape: 'circle' | 'spark' | 'star' | 'ring';
}

export interface FloatingTextEntity {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  strokeColor: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface MeteorEffectEntity {
  active: boolean;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  impacted: boolean;
}

export type SimulationEvent =
  | { type: 'enemy_hit'; enemyId: number; x: number; y: number; damage: number; drumId: DrumId; isCrit: boolean; color: string }
  | { type: 'enemy_killed'; enemyId: number; x: number; y: number; gold: number; isBoss: boolean }
  | { type: 'castle_hit'; damage: number; absorbedByShield: number; remainingHp: number; remainingShield: number }
  | { type: 'drum_fired'; drumId: DrumId; grade: JudgmentGrade; isUltimate: boolean; x: number; y: number; color: string }
  | { type: 'shockwave'; x: number; y: number; maxRadius: number; color: string; isFullScreen: boolean }
  | { type: 'lightning_chain'; segments: { x1: number; y1: number; x2: number; y2: number }[]; color: string }
  | { type: 'groove_triggered'; grooveId: GrooveId; nameKo: string; level: number; color: string; iconSymbol: string }
  | { type: 'meteor_strike'; x: number; y: number; radius: number; color: string }
  | { type: 'duel_note_prompt'; beatStep: number; drumId: DrumId }
  | { type: 'duel_resolved'; success: boolean; perfectAll: boolean; bossX: number; bossY: number; damage: number }
  | { type: 'fever_started' }
  | { type: 'fever_ended' }
  | { type: 'boss_spawned'; enemyType: EnemyType; nameKo: string }
  | { type: 'wave_cleared'; waveNumber: number; bonusGold: number }
  | { type: 'game_over'; waveNumber: number; victory: boolean }
  | { type: 'hit_stop'; durationSec: number }
  | { type: 'screen_shake'; intensity: number; durationSec: number };

export interface SaveData {
  gold: number;
  bestWave: number;
  bestScore: number;
  drumLevels: Record<DrumId, number>;
  unlockedGrooves: GrooveId[];
  starterGrooveId: GrooveId;
  masterVolume: number;
  bgmEnabled: boolean;
  inputOffsetMs: number;
}

export interface RunStats {
  waveNumber: number;
  score: number;
  goldEarned: number;
  kills: number;
  combo: number;
  maxCombo: number;
  totalHits: number;
  perfectHits: number;
  greatHits: number;
  goodHits: number;
  offBeatHits: number;
  feverRemainingSec: number;
  isFever: boolean;
  crashGauge: number;
  castleHp: number;
  castleMaxHp: number;
  castleShield: number;
  waveProgress: number;
  enemiesRemaining: number;
  bossActive: boolean;
  bossNameKo: string;
  bossHpRatio: number;
  equippedGrooves: readonly EquippedGrooveState[];
  bossDuel: BossDuelState;
}

export interface PathWaypoint {
  readonly x: number;
  readonly y: number;
}
