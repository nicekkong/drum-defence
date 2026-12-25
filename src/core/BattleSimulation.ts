import {
  AUTO_TURRET_DAMAGE,
  AUTO_TURRET_INTERVAL_SEC,
  BASE_CASTLE_HP,
  CASTLE_REPAIR_RATIO,
  CRASH_FILL_BY_GRADE,
  CRASH_FILL_PER_KILL,
  CRASH_GAUGE_MAX,
  CRASH_PARTIAL_SHOT_BONUS,
  FEVER_COMBO_GOLD_MULTIPLIER,
  FEVER_DAMAGE_MULTIPLIER,
  FEVER_DURATION_SEC,
  FEVER_TRIGGER_COMBO,
  GROUND_PATH_WAYPOINTS,
  JUDGMENT_SCORE_BASE,
  KICK_KNOCKBACK_FORCE,
  KICK_WAVE_RANGE_Y,
  SNARE_BASE_PROJECTILES,
  SNARE_PROJECTILE_SPEED,
  SPAWN_LINE_Y,
  TOM_BASE_CHAINS,
  TOM_CHAIN_RANGE,
  TOM_SLOW_DURATION_SEC,
  TOM_SLOW_FACTOR,
  WALL_LINE_Y,
} from '../data/balance';
import { DRUM_DEFINITIONS, getDrumBaseDamage } from '../data/drums';
import { ENEMY_DEFINITIONS } from '../data/enemies';
import {
  BOSS_DUEL_PATTERNS_ELITE,
  BOSS_DUEL_PATTERNS_NORMAL,
  DEFAULT_UNLOCKED_GROOVES,
  GROOVE_BUFFER_TIMEOUT_SEC,
  GROOVE_DEFINITIONS,
  MAX_EQUIPPED_GROOVES,
  MAX_GROOVE_LEVEL,
} from '../data/grooves';
import { getWaveDefinition, getWaveEnemyHpScale } from '../data/waves';
import { ObjectPool } from './ObjectPool';
import { getBeatIntervalSec } from './RhythmJudge';
import type {
  BossDuelPhase,
  BossDuelState,
  DrumId,
  EnemyEntity,
  EnemyType,
  EquippedGrooveState,
  GrooveId,
  GrooveRewardChoice,
  JudgmentResult,
  ProjectileEntity,
  RunStats,
  SimulationEvent,
  WaveDefinition,
} from './types';

interface PendingSpawn {
  enemyType: EnemyType;
  spawnTimeSec: number;
  pathOffset: number;
  spawned: boolean;
}

const DEFAULT_PROJECTILE: () => ProjectileEntity = () => ({
  active: false,
  x: 0,
  y: 0,
  startX: 0,
  startY: 0,
  vx: 0,
  vy: 0,
  targetId: null,
  damage: 0,
  drumId: 'snare',
  color: '#f43f5e',
  radius: 0.014,
  life: 0,
  maxLife: 0.85,
  isAutoShot: false,
  isCritical: false,
});

function resetProjectile(p: ProjectileEntity): void {
  p.active = false;
  p.targetId = null;
  p.life = 0;
  p.isAutoShot = false;
  p.isCritical = false;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * battlefield-bg.webp 돌길 곡선을 따라 지상 몬스터의 정규화 좌표를 계산한다.
 */
export function sampleGroundPath(progress: number, laneOffset: number): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(1, progress));
  const points = GROUND_PATH_WAYPOINTS;
  const maxSegment = points.length - 1;
  const scaled = clamped * maxSegment;
  const idx = Math.min(maxSegment - 1, Math.floor(scaled));
  const localT = scaled - idx;

  const p0 = points[idx];
  const p1 = points[idx + 1];
  const x = p0.x + (p1.x - p0.x) * localT + laneOffset;
  const y = p0.y + (p1.y - p0.y) * localT;

  return {
    x: Math.max(0.10, Math.min(0.90, x)),
    y: Math.max(SPAWN_LINE_Y, Math.min(WALL_LINE_Y, y)),
  };
}

/**
 * 렌더링 프레임워크와 완전히 분리된 순수 리듬 디펜스 전투 시뮬레이션.
 * - 상시 자유 타격 + 4박 그루브 악보 자동 발동(쿨타임 순환)
 * - 보스전 전용 Call & Response 리듬 따라치기 듀얼 페이즈
 * - 웨이브 클리어 그루브 악보 덱빌딩(최대 4슬롯, Lv.1~3 강화 및 교체)
 */
export class BattleSimulation {
  private nextEnemyId = 1;
  private enemies: EnemyEntity[] = [];
  private readonly projectilePool = new ObjectPool<ProjectileEntity>(
    DEFAULT_PROJECTILE,
    resetProjectile,
    96,
  );
  private pendingSpawns: PendingSpawn[] = [];
  private eventQueue: SimulationEvent[] = [];

  private drumLevels: Record<DrumId, number> = {
    kick: 1,
    snare: 1,
    tom: 1,
    crash: 1,
  };

  private unlockedGrooves: GrooveId[] = [...DEFAULT_UNLOCKED_GROOVES];
  private equippedGrooves: EquippedGrooveState[] = [];
  private noteBuffer: DrumId[] = [];
  private timeSinceLastGoodInput = 0;

  // 보스 리듬 따라치기 듀얼 상태
  private duelPhase: BossDuelPhase = 'inactive';
  private duelBossId: number | null = null;
  private duelBossNameKo = '';
  private duelPattern: DrumId[] = [];
  private duelActiveStepIndex = -1;
  private duelStepResults: ('pending' | 'hit' | 'miss')[] = [];
  private duelTimer = 0;
  private duelLastOutcome: 'none' | 'success' | 'fail' = 'none';

  private currentWave: WaveDefinition = getWaveDefinition(1);
  private waveElapsedSec = 0;
  private totalWaveEnemies = 0;
  private waveKilledCount = 0;
  private autoTurretTimer = 0;
  private waveActive = false;
  private gameEnded = false;

  private castleHp = BASE_CASTLE_HP;
  private castleMaxHp = BASE_CASTLE_HP;
  private castleShield = 0;
  private score = 0;
  private goldEarned = 0;
  private kills = 0;
  private combo = 0;
  private maxCombo = 0;
  private totalHits = 0;
  private perfectHits = 0;
  private greatHits = 0;
  private goodHits = 0;
  private offBeatHits = 0;
  private feverRemainingSec = 0;
  private feverCooldownCombo = 0;
  private crashGauge = 25;

  startNewRun(
    drumLevels: Record<DrumId, number>,
    starterGrooveId: GrooveId = 'storm-volley',
    unlockedGrooves: readonly GrooveId[] = DEFAULT_UNLOCKED_GROOVES,
  ): void {
    this.drumLevels = { ...drumLevels };
    this.unlockedGrooves =
      unlockedGrooves.length > 0 ? [...unlockedGrooves] : [...DEFAULT_UNLOCKED_GROOVES];

    const validStarter = GROOVE_DEFINITIONS[starterGrooveId] ? starterGrooveId : 'storm-volley';
    const starterDef = GROOVE_DEFINITIONS[validStarter];
    this.equippedGrooves = [
      {
        id: starterDef.id,
        level: 1,
        cooldownRemainingSec: 0,
        cooldownTotalSec: starterDef.cooldownSec,
        matchedSteps: 0,
        justTriggeredTimer: 0,
      },
    ];

    this.noteBuffer = [];
    this.timeSinceLastGoodInput = 0;
    this.resetBossDuelState();

    this.enemies = [];
    this.projectilePool.releaseAll();
    this.eventQueue = [];
    this.castleMaxHp = BASE_CASTLE_HP;
    this.castleHp = BASE_CASTLE_HP;
    this.castleShield = 0;
    this.score = 0;
    this.goldEarned = 0;
    this.kills = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.totalHits = 0;
    this.perfectHits = 0;
    this.greatHits = 0;
    this.goodHits = 0;
    this.offBeatHits = 0;
    this.feverRemainingSec = 0;
    this.feverCooldownCombo = 0;
    this.crashGauge = 25;
    this.gameEnded = false;
    this.startWave(1);
  }

  private resetBossDuelState(): void {
    this.duelPhase = 'inactive';
    this.duelBossId = null;
    this.duelBossNameKo = '';
    this.duelPattern = [];
    this.duelActiveStepIndex = -1;
    this.duelStepResults = [];
    this.duelTimer = 0;
    this.duelLastOutcome = 'none';
  }

  startWave(waveNumber: number): void {
    this.currentWave = getWaveDefinition(waveNumber);
    this.pendingSpawns = [];
    this.waveElapsedSec = 0;
    this.waveKilledCount = 0;
    this.autoTurretTimer = 0.6;
    this.waveActive = true;
    this.resetBossDuelState();

    let total = 0;
    for (const group of this.currentWave.groups) {
      for (let i = 0; i < group.count; i += 1) {
        this.pendingSpawns.push({
          enemyType: group.enemyType,
          spawnTimeSec: group.startDelaySec + i * group.intervalSec,
          pathOffset: group.pathOffset + ((i % 3) - 1) * 0.012,
          spawned: false,
        });
        total += 1;
      }
    }
    this.pendingSpawns.sort((a, b) => a.spawnTimeSec - b.spawnTimeSec);
    this.totalWaveEnemies = total;
  }

  getCurrentBpm(): number {
    return this.currentWave.bpm;
  }

  getCurrentWaveNumber(): number {
    return this.currentWave.waveNumber;
  }

  getEnemies(): readonly EnemyEntity[] {
    return this.enemies;
  }

  getProjectilePool(): ObjectPool<ProjectileEntity> {
    return this.projectilePool;
  }

  isWaveActive(): boolean {
    return this.waveActive;
  }

  isGameEnded(): boolean {
    return this.gameEnded;
  }

  getBossDuelState(): BossDuelState {
    return {
      phase: this.duelPhase,
      bossNameKo: this.duelBossNameKo,
      pattern: [...this.duelPattern],
      activeStepIndex: this.duelActiveStepIndex,
      stepResults: [...this.duelStepResults],
      lastOutcome: this.duelLastOutcome,
    };
  }

  consumeEvents(): SimulationEvent[] {
    if (this.eventQueue.length === 0) return [];
    const copy = this.eventQueue;
    this.eventQueue = [];
    return copy;
  }

  getStats(): RunStats {
    let bossActive = false;
    let bossNameKo = '';
    let bossHpRatio = 0;
    for (const e of this.enemies) {
      if (e.alive && e.isBoss) {
        bossActive = true;
        bossNameKo = ENEMY_DEFINITIONS[e.type].nameKo;
        bossHpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
        break;
      }
    }

    const total = Math.max(1, this.totalWaveEnemies);
    const remaining = Math.max(0, this.totalWaveEnemies - this.waveKilledCount);

    return {
      waveNumber: this.currentWave.waveNumber,
      score: Math.floor(this.score),
      goldEarned: Math.floor(this.goldEarned),
      kills: this.kills,
      combo: this.combo,
      maxCombo: this.maxCombo,
      totalHits: this.totalHits,
      perfectHits: this.perfectHits,
      greatHits: this.greatHits,
      goodHits: this.goodHits,
      offBeatHits: this.offBeatHits,
      feverRemainingSec: this.feverRemainingSec,
      isFever: this.feverRemainingSec > 0,
      crashGauge: this.crashGauge,
      castleHp: Math.max(0, Math.round(this.castleHp)),
      castleMaxHp: this.castleMaxHp,
      castleShield: Math.max(0, Math.round(this.castleShield)),
      waveProgress: Math.max(0, Math.min(1, this.waveKilledCount / total)),
      enemiesRemaining: remaining,
      bossActive,
      bossNameKo,
      bossHpRatio,
      equippedGrooves: this.equippedGrooves.map((g) => ({ ...g })),
      bossDuel: this.getBossDuelState(),
    };
  }

  update(dtRaw: number): void {
    if (this.gameEnded || !this.waveActive) return;
    const dt = Math.max(0, Math.min(0.05, dtRaw));

    this.waveElapsedSec += dt;

    // 그루브 악보 쿨타임 및 입력 버퍼 만료 관리
    for (const g of this.equippedGrooves) {
      if (g.cooldownRemainingSec > 0) {
        g.cooldownRemainingSec = Math.max(0, g.cooldownRemainingSec - dt);
      }
      if (g.justTriggeredTimer > 0) {
        g.justTriggeredTimer = Math.max(0, g.justTriggeredTimer - dt);
      }
    }
    this.timeSinceLastGoodInput += dt;
    if (this.noteBuffer.length > 0 && this.timeSinceLastGoodInput >= GROOVE_BUFFER_TIMEOUT_SEC) {
      this.noteBuffer = [];
      this.updateGrooveMatchedSteps();
    }

    // 피버 타이머 업데이트
    if (this.feverRemainingSec > 0) {
      this.feverRemainingSec = Math.max(0, this.feverRemainingSec - dt);
      if (this.feverRemainingSec === 0) {
        this.eventQueue.push({ type: 'fever_ended' });
      }
    }

    // 보스 듀얼 상태 머신 업데이트
    this.updateBossDuel(dt);

    // 적 스폰 (듀얼 LISTEN/REPEAT 중에도 진행하되 일반 적 속도 감속으로 집중 보호)
    for (const pending of this.pendingSpawns) {
      if (!pending.spawned && this.waveElapsedSec >= pending.spawnTimeSec) {
        pending.spawned = true;
        this.spawnEnemy(pending.enemyType, pending.pathOffset);
      }
    }

    // 보조 가디언 타워 자동 견제 사격
    this.autoTurretTimer -= dt;
    if (this.autoTurretTimer <= 0) {
      this.autoTurretTimer = AUTO_TURRET_INTERVAL_SEC;
      if (this.duelPhase !== 'listen') {
        this.fireAutoTurretShot();
      }
    }

    const duelSlowdown = this.duelPhase === 'listen' || this.duelPhase === 'repeat' ? 0.25 : 1.0;

    // 적 이동 및 성벽 공격
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;

      if (enemy.hitFlashTimer > 0) {
        enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
      }
      if (enemy.slowTimer > 0) {
        enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
        if (enemy.slowTimer === 0) {
          enemy.slowFactor = 1.0;
        }
      }
      if (enemy.stunTimer > 0) {
        enemy.stunTimer = Math.max(0, enemy.stunTimer - dt);
      }
      if (enemy.freezeTimer > 0) {
        enemy.freezeTimer = Math.max(0, enemy.freezeTimer - dt);
      }
      if (enemy.isBoss && enemy.duelCooldownTimer > 0 && this.duelPhase === 'inactive') {
        enemy.duelCooldownTimer = Math.max(0, enemy.duelCooldownTimer - dt);
      }

      // 보스 듀얼 개시 트리거
      if (
        enemy.isBoss &&
        this.duelPhase === 'inactive' &&
        enemy.y >= 0.22 &&
        enemy.duelCooldownTimer <= 0 &&
        enemy.stunTimer <= 0 &&
        enemy.freezeTimer <= 0
      ) {
        this.startBossDuel(enemy);
      }

      const immobilized = enemy.stunTimer > 0 || enemy.freezeTimer > 0;
      if (immobilized) {
        continue;
      }

      enemy.wobblePhase += dt * (enemy.isFlying ? 11 : 7.5) * duelSlowdown;

      // 넉백 처리
      if (enemy.knockbackVelocity > 0.001) {
        const push = enemy.knockbackVelocity * dt;
        enemy.knockbackVelocity *= Math.pow(0.06, dt);
        if (enemy.isFlying) {
          enemy.y = Math.max(SPAWN_LINE_Y, enemy.y - push * 1.15);
        } else {
          enemy.pathProgress = Math.max(0, enemy.pathProgress - push * 0.85);
          const pos = sampleGroundPath(enemy.pathProgress, enemy.laneOffset);
          enemy.x = pos.x;
          enemy.y = pos.y;
        }
        enemy.atWall = false;
      } else {
        enemy.knockbackVelocity = 0;
      }

      const speedNow = enemy.speed * enemy.slowFactor * duelSlowdown;
      if (enemy.isFlying) {
        if (enemy.y < WALL_LINE_Y - 0.02) {
          enemy.y = Math.min(WALL_LINE_Y - 0.02, enemy.y + speedNow * dt);
          const sway = Math.sin(enemy.wobblePhase * 0.45) * 0.0018;
          enemy.x = Math.max(0.14, Math.min(0.86, enemy.x + sway));
        } else {
          enemy.atWall = true;
        }
      } else if (enemy.pathProgress < 1) {
        enemy.pathProgress = Math.min(1, enemy.pathProgress + speedNow * 0.72 * dt);
        const pos = sampleGroundPath(enemy.pathProgress, enemy.laneOffset);
        enemy.x = pos.x;
        enemy.y = pos.y;
        enemy.atWall = enemy.pathProgress >= 1;
      } else {
        enemy.atWall = true;
      }

      if (enemy.atWall && this.duelPhase === 'inactive') {
        enemy.attackCooldown -= dt;
        if (enemy.attackCooldown <= 0) {
          const def = ENEMY_DEFINITIONS[enemy.type];
          enemy.attackCooldown = def.attackIntervalSec;
          this.applyCastleDamage(def.castleDamage, def.isBoss ? 11 : 5.5);
          if (this.gameEnded) return;
        }
      }
    }

    // 투사체 업데이트
    this.projectilePool.forEachActive((proj, release) => {
      proj.life += dt;
      if (proj.life >= proj.maxLife) {
        release();
        return;
      }

      const target = proj.targetId !== null ? this.findAliveEnemyById(proj.targetId) : null;
      if (target) {
        const dx = target.x - proj.x;
        const dy = target.y - proj.y;
        const dist = Math.hypot(dx, dy);
        const speed = Math.hypot(proj.vx, proj.vy);
        if (dist > 0.001) {
          proj.vx = (dx / dist) * speed;
          proj.vy = (dy / dist) * speed;
        }
      }

      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      if (proj.x < -0.1 || proj.x > 1.1 || proj.y < -0.1 || proj.y > 1.1) {
        release();
        return;
      }

      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        const hitDist = Math.hypot(enemy.x - proj.x, enemy.y - proj.y);
        if (hitDist <= enemy.radius + proj.radius) {
          const def = ENEMY_DEFINITIONS[enemy.type];
          const typeBonus = proj.isAutoShot ? 1.0 : def.snareTomBonusMultiplier;
          this.damageEnemy(enemy, proj.damage * typeBonus, proj.drumId, proj.isCritical, proj.color);
          release();
          return;
        }
      }
    });

    if (this.enemies.length > 0) {
      this.enemies = this.enemies.filter((e) => e.alive);
    }

    // 웨이브 클리어 확인
    const allSpawned = this.pendingSpawns.every((p) => p.spawned);
    if (allSpawned && this.enemies.length === 0 && this.waveActive) {
      this.waveActive = false;
      this.resetBossDuelState();
      const bonus = this.currentWave.clearBonusGold;
      this.goldEarned += bonus;
      this.score += bonus * 10;
      this.eventQueue.push({
        type: 'wave_cleared',
        waveNumber: this.currentWave.waveNumber,
        bonusGold: bonus,
      });
    }
  }

  private startBossDuel(boss: EnemyEntity): void {
    const isElite = boss.type === 'boss_ogre';
    const bank = isElite ? BOSS_DUEL_PATTERNS_ELITE : BOSS_DUEL_PATTERNS_NORMAL;
    const chosen = bank[Math.floor(Math.random() * bank.length)];

    this.duelPhase = 'listen';
    this.duelBossId = boss.id;
    this.duelBossNameKo = ENEMY_DEFINITIONS[boss.type].nameKo;
    this.duelPattern = [...chosen];
    this.duelActiveStepIndex = -1;
    this.duelStepResults = ['pending', 'pending', 'pending', 'pending'];
    this.duelTimer = 0.35;
    this.duelLastOutcome = 'none';
    this.noteBuffer = [];
    this.updateGrooveMatchedSteps();
  }

  private updateBossDuel(dt: number): void {
    if (this.duelPhase === 'inactive') return;

    // 듀얼 대상 보스가 이미 처치되었으면 즉시 듀얼 종료
    if (this.duelPhase === 'listen' || this.duelPhase === 'repeat') {
      const bossAlive = this.duelBossId !== null && this.findAliveEnemyById(this.duelBossId) !== null;
      if (!bossAlive) {
        this.resetBossDuelState();
        return;
      }
    }

    const beatSec = getBeatIntervalSec(this.currentWave.bpm);
    this.duelTimer -= dt;
    if (this.duelTimer > 0) return;

    if (this.duelPhase === 'listen') {
      this.duelActiveStepIndex += 1;
      if (this.duelActiveStepIndex < this.duelPattern.length) {
        this.eventQueue.push({
          type: 'duel_note_prompt',
          beatStep: this.duelActiveStepIndex,
          drumId: this.duelPattern[this.duelActiveStepIndex],
        });
        this.duelTimer = beatSec;
      } else {
        this.duelPhase = 'repeat';
        this.duelActiveStepIndex = 0;
        this.duelTimer = beatSec * 5.2;
      }
    } else if (this.duelPhase === 'repeat') {
      for (let i = 0; i < this.duelStepResults.length; i += 1) {
        if (this.duelStepResults[i] === 'pending') {
          this.duelStepResults[i] = 'miss';
        }
      }
      this.resolveBossDuel();
    } else if (this.duelPhase === 'result') {
      this.resetBossDuelState();
    }
  }

  private resolveBossDuel(): void {
    const hitCount = this.duelStepResults.filter((r) => r === 'hit').length;
    const success = hitCount >= 3;
    const perfectAll = hitCount === this.duelPattern.length;
    const boss = this.duelBossId !== null ? this.findAliveEnemyById(this.duelBossId) : null;

    let bossX = 0.5;
    let bossY = 0.35;
    let counterDamage = 0;

    if (boss) {
      bossX = boss.x;
      bossY = boss.y;
      boss.duelCooldownTimer = 13.5;

      if (success) {
        counterDamage = Math.round(
          boss.maxHp * (perfectAll ? 0.34 : 0.24) + getDrumBaseDamage('kick', this.drumLevels.kick) * 2.5,
        );
        boss.stunTimer = 3.6;
        boss.knockbackVelocity = Math.max(boss.knockbackVelocity, 0.22);
        this.addCrashGauge(40);
        this.damageEnemy(boss, counterDamage, 'crash', true, '#fde047');
        this.eventQueue.push({ type: 'hit_stop', durationSec: 0.06 });
        this.eventQueue.push({ type: 'screen_shake', intensity: 10, durationSec: 0.32 });
      }
    }

    if (!success) {
      this.applyCastleDamage(48, 7.5);
    }

    this.eventQueue.push({
      type: 'duel_resolved',
      success,
      perfectAll,
      bossX,
      bossY,
      damage: counterDamage,
    });

    this.duelPhase = 'result';
    this.duelTimer = 0.95;
    this.duelLastOutcome = success ? 'success' : 'fail';
  }

  private applyCastleDamage(rawDamage: number, shakeIntensity: number): void {
    const absorbed = Math.min(this.castleShield, rawDamage);
    this.castleShield = Math.max(0, this.castleShield - absorbed);
    const remainingDmg = rawDamage - absorbed;
    this.castleHp = Math.max(0, this.castleHp - remainingDmg);

    this.eventQueue.push({
      type: 'castle_hit',
      damage: rawDamage,
      absorbedByShield: absorbed,
      remainingHp: this.castleHp,
      remainingShield: this.castleShield,
    });
    this.eventQueue.push({
      type: 'screen_shake',
      intensity: absorbed >= rawDamage ? shakeIntensity * 0.45 : shakeIntensity,
      durationSec: 0.22,
    });

    if (this.castleHp <= 0) {
      this.waveActive = false;
      this.gameEnded = true;
      this.resetBossDuelState();
      this.eventQueue.push({
        type: 'game_over',
        waveNumber: this.currentWave.waveNumber,
        victory: false,
      });
    }
  }

  /**
   * 드럼 패드 입력 시 기본 타격 + 4박 그루브 악보 매칭(또는 보스 듀얼 따라치기)을 수행한다.
   */
  triggerDrumPad(drumId: DrumId, judgment: JudgmentResult): { isUltimate: boolean } {
    if (this.gameEnded) {
      return { isUltimate: false };
    }

    this.totalHits += 1;
    switch (judgment.grade) {
      case 'PERFECT':
        this.perfectHits += 1;
        this.combo += 1;
        this.feverCooldownCombo += 1;
        break;
      case 'GREAT':
        this.greatHits += 1;
        this.combo += 1;
        this.feverCooldownCombo += 1;
        break;
      case 'GOOD':
        this.goodHits += 1;
        this.combo += 1;
        this.feverCooldownCombo += 1;
        break;
      case 'OFF_BEAT':
        this.offBeatHits += 1;
        this.combo = 0;
        this.feverCooldownCombo = 0;
        break;
    }

    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }

    this.score += JUDGMENT_SCORE_BASE[judgment.grade] * (1 + Math.min(20, this.combo) * 0.08);

    // 피버 발동 확인
    if (this.feverRemainingSec <= 0 && this.feverCooldownCombo >= FEVER_TRIGGER_COMBO) {
      this.feverRemainingSec = FEVER_DURATION_SEC;
      this.feverCooldownCombo = 0;
      this.eventQueue.push({ type: 'fever_started' });
      this.eventQueue.push({ type: 'screen_shake', intensity: 6.5, durationSec: 0.28 });
    }

    const drumDef = DRUM_DEFINITIONS[drumId];
    const isUltimateReady = drumId === 'crash' && this.crashGauge >= CRASH_GAUGE_MAX;

    if (!isUltimateReady) {
      this.addCrashGauge(CRASH_FILL_BY_GRADE[judgment.grade]);
    }

    const isCrit = judgment.grade === 'PERFECT' || this.feverRemainingSec > 0;
    const baseDmg = getDrumBaseDamage(drumId, this.drumLevels[drumId]);
    const feverMult = this.feverRemainingSec > 0 ? FEVER_DAMAGE_MULTIPLIER : 1.0;
    const finalDamage = baseDmg * judgment.multiplier * feverMult;

    this.eventQueue.push({
      type: 'drum_fired',
      drumId,
      grade: judgment.grade,
      isUltimate: isUltimateReady,
      x: drumDef.towerSlotX,
      y: drumDef.towerSlotY - 0.05,
      color: drumDef.colorHex,
    });

    if (drumId === 'kick') {
      this.executeKick(finalDamage, isCrit, drumDef.colorHex);
    } else if (drumId === 'snare') {
      this.executeSnare(finalDamage, isCrit, drumDef.colorHex);
    } else if (drumId === 'tom') {
      this.executeTom(finalDamage, isCrit, drumDef.colorHex);
    } else if (isUltimateReady) {
      this.executeCrashUltimate(finalDamage, drumDef.colorHex);
    } else {
      this.executeCrashPartialShot(finalDamage * 0.34, isCrit, drumDef.colorHex);
    }

    // 보스 리듬 따라치기(REPEAT) 진행 중이면 듀얼 판정 우선 처리
    if (this.duelPhase === 'repeat' && this.duelActiveStepIndex < this.duelPattern.length) {
      const expected = this.duelPattern[this.duelActiveStepIndex];
      const matched = expected === drumId && judgment.grade !== 'OFF_BEAT';
      this.duelStepResults[this.duelActiveStepIndex] = matched ? 'hit' : 'miss';
      this.duelActiveStepIndex += 1;
      if (this.duelActiveStepIndex >= this.duelPattern.length) {
        this.resolveBossDuel();
      }
      return { isUltimate: isUltimateReady };
    }

    // 일반 전투 중 4박 그루브 악보 매칭
    if (this.duelPhase === 'inactive') {
      if (judgment.grade === 'OFF_BEAT') {
        this.noteBuffer = [];
      } else {
        if (this.timeSinceLastGoodInput >= GROOVE_BUFFER_TIMEOUT_SEC) {
          this.noteBuffer = [];
        }
        this.timeSinceLastGoodInput = 0;
        this.noteBuffer.push(drumId);
        if (this.noteBuffer.length > 4) {
          this.noteBuffer.shift();
        }
        this.checkAndTriggerGroove(baseDmg * feverMult);
      }
      this.updateGrooveMatchedSteps();
    }

    return { isUltimate: isUltimateReady };
  }

  private checkAndTriggerGroove(scaledPower: number): void {
    if (this.noteBuffer.length < 4) return;
    for (const state of this.equippedGrooves) {
      if (state.cooldownRemainingSec > 0) continue;
      const def = GROOVE_DEFINITIONS[state.id];
      const matched =
        this.noteBuffer[0] === def.pattern[0] &&
        this.noteBuffer[1] === def.pattern[1] &&
        this.noteBuffer[2] === def.pattern[2] &&
        this.noteBuffer[3] === def.pattern[3];

      if (matched) {
        this.executeGrooveEffect(state, scaledPower);
        const cdScale = 1 - (state.level - 1) * 0.1;
        state.cooldownRemainingSec = Math.max(2.0, state.cooldownTotalSec * cdScale);
        state.justTriggeredTimer = 0.72;
        state.matchedSteps = 0;
        this.noteBuffer = [];
        return;
      }
    }
  }

  private updateGrooveMatchedSteps(): void {
    for (const state of this.equippedGrooves) {
      if (state.cooldownRemainingSec > 0 || this.noteBuffer.length === 0) {
        state.matchedSteps = 0;
        continue;
      }
      const pattern = GROOVE_DEFINITIONS[state.id].pattern;
      let best = 0;
      const maxK = Math.min(3, this.noteBuffer.length);
      for (let k = maxK; k >= 1; k -= 1) {
        let allEqual = true;
        for (let i = 0; i < k; i += 1) {
          if (this.noteBuffer[this.noteBuffer.length - k + i] !== pattern[i]) {
            allEqual = false;
            break;
          }
        }
        if (allEqual) {
          best = k;
          break;
        }
      }
      state.matchedSteps = best;
    }
  }

  private executeGrooveEffect(state: EquippedGrooveState, scaledPower: number): void {
    const def = GROOVE_DEFINITIONS[state.id];
    const lv = state.level;
    const lvMult = 1 + (lv - 1) * 0.45;

    this.score += 380 * lv;
    this.eventQueue.push({
      type: 'groove_triggered',
      grooveId: state.id,
      nameKo: def.nameKo,
      level: lv,
      color: def.colorHex,
      iconSymbol: def.iconSymbol,
    });
    this.eventQueue.push({ type: 'screen_shake', intensity: 6.5, durationSec: 0.25 });

    switch (state.id) {
      case 'storm-volley': {
        const count = 6 + (lv - 1) * 3;
        const targets = this.getFrontmostEnemies(Math.min(count, 6));
        for (let i = 0; i < count; i += 1) {
          const target = targets.length > 0 ? targets[i % targets.length] : null;
          const proj = this.projectilePool.acquire();
          proj.active = true;
          proj.drumId = 'snare';
          proj.color = def.colorHex;
          proj.damage = scaledPower * 1.45;
          proj.isCritical = true;
          proj.isAutoShot = false;
          proj.radius = 0.018;
          proj.maxLife = 1.0;
          proj.startX = 0.2 + (i / Math.max(1, count - 1)) * 0.6;
          proj.startY = WALL_LINE_Y - 0.02;
          proj.x = proj.startX;
          proj.y = proj.startY;
          if (target) {
            proj.targetId = target.id;
            const dx = target.x - proj.x;
            const dy = target.y - proj.y;
            const dist = Math.max(0.001, Math.hypot(dx, dy));
            proj.vx = (dx / dist) * 1.65;
            proj.vy = (dy / dist) * 1.65;
          } else {
            proj.targetId = null;
            proj.vx = (i - count / 2) * 0.1;
            proj.vy = -1.65;
          }
        }
        break;
      }
      case 'quake-march': {
        this.eventQueue.push({
          type: 'shockwave',
          x: 0.5,
          y: WALL_LINE_Y,
          maxRadius: 0.68,
          color: def.colorHex,
          isFullScreen: false,
        });
        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          const eDef = ENEMY_DEFINITIONS[enemy.type];
          this.damageEnemy(enemy, scaledPower * 2.4 * lvMult, 'kick', true, def.colorHex);
          if (enemy.alive) {
            enemy.knockbackVelocity = Math.max(enemy.knockbackVelocity, 0.72 * (1 - eDef.knockbackResist));
          }
        }
        break;
      }
      case 'thunder-judgment': {
        const maxChains = 6 + (lv - 1) * 3;
        const targets = this.getFrontmostEnemies(maxChains);
        const segments: { x1: number; y1: number; x2: number; y2: number }[] = [];
        let px = 0.5;
        let py = WALL_LINE_Y - 0.04;
        for (const target of targets) {
          segments.push({ x1: px, y1: py, x2: target.x, y2: target.y });
          this.damageEnemy(target, scaledPower * 2.35 * lvMult, 'tom', true, def.colorHex);
          if (target.alive) {
            target.slowFactor = 0.4;
            target.slowTimer = Math.max(target.slowTimer, 3.2 + lv * 0.5);
          }
          px = target.x;
          py = target.y;
        }
        if (segments.length > 0) {
          this.eventQueue.push({ type: 'lightning_chain', segments, color: '#7dd3fc' });
        }
        break;
      }
      case 'guardian-hymn': {
        const healRatio = 0.12 + (lv - 1) * 0.05;
        const shieldAdd = 120 + (lv - 1) * 75;
        this.castleHp = Math.min(this.castleMaxHp, this.castleHp + Math.round(this.castleMaxHp * healRatio));
        this.castleShield += shieldAdd;
        this.eventQueue.push({
          type: 'shockwave',
          x: 0.5,
          y: WALL_LINE_Y,
          maxRadius: 0.42,
          color: def.colorHex,
          isFullScreen: false,
        });
        break;
      }
      case 'meteor-drop': {
        const count = 3 + (lv - 1);
        const front = this.getFrontmostEnemies(count);
        for (let i = 0; i < count; i += 1) {
          const target = front[i % Math.max(1, front.length)];
          const tx = target ? target.x : 0.25 + (i / count) * 0.5;
          const ty = target ? target.y : 0.32 + (i % 2) * 0.18;
          this.eventQueue.push({ type: 'meteor_strike', x: tx, y: ty, radius: 0.18, color: def.colorHex });
          for (const enemy of this.enemies) {
            if (!enemy.alive) continue;
            if (Math.hypot(enemy.x - tx, enemy.y - ty) <= 0.20) {
              this.damageEnemy(enemy, scaledPower * 2.55 * lvMult, 'crash', true, '#fb923c');
            }
          }
        }
        this.eventQueue.push({ type: 'hit_stop', durationSec: 0.04 });
        break;
      }
      case 'chrono-freeze': {
        const duration = 2.4 + (lv - 1) * 0.8;
        this.eventQueue.push({
          type: 'shockwave',
          x: 0.5,
          y: 0.46,
          maxRadius: 0.88,
          color: '#7dd3fc',
          isFullScreen: true,
        });
        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          enemy.freezeTimer = Math.max(enemy.freezeTimer, duration);
          this.damageEnemy(enemy, scaledPower * 1.45 * lvMult, 'tom', true, '#bae6fd');
        }
        break;
      }
      case 'golden-encore': {
        this.addCrashGauge(30 + (lv - 1) * 8);
        this.eventQueue.push({
          type: 'shockwave',
          x: 0.5,
          y: 0.52,
          maxRadius: 0.82,
          color: '#fde047',
          isFullScreen: true,
        });
        let bonusGold = 10 * lv;
        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          bonusGold += 4 * lv;
          this.damageEnemy(enemy, scaledPower * 1.85 * lvMult, 'snare', true, '#fde047');
        }
        this.goldEarned += bonusGold;
        break;
      }
      case 'supernova-fill': {
        this.eventQueue.push({
          type: 'shockwave',
          x: 0.5,
          y: 0.46,
          maxRadius: 0.98,
          color: '#facc15',
          isFullScreen: true,
        });
        this.eventQueue.push({ type: 'hit_stop', durationSec: 0.06 });
        this.eventQueue.push({ type: 'screen_shake', intensity: 11, durationSec: 0.34 });
        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          const eDef = ENEMY_DEFINITIONS[enemy.type];
          this.damageEnemy(enemy, scaledPower * 3.8 * lvMult, 'crash', true, '#fde047');
          if (enemy.alive) {
            enemy.knockbackVelocity = Math.max(enemy.knockbackVelocity, 0.38 * (1 - eDef.knockbackResist));
          }
        }
        break;
      }
    }
  }

  private executeKick(damage: number, isCrit: boolean, color: string): void {
    this.eventQueue.push({
      type: 'shockwave',
      x: 0.5,
      y: WALL_LINE_Y + 0.01,
      maxRadius: KICK_WAVE_RANGE_Y + 0.16,
      color,
      isFullScreen: false,
    });
    this.eventQueue.push({
      type: 'screen_shake',
      intensity: isCrit ? 7.0 : 4.2,
      durationSec: 0.18,
    });

    const reachY = WALL_LINE_Y - (KICK_WAVE_RANGE_Y + 0.20);
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (enemy.y >= reachY) {
        const def = ENEMY_DEFINITIONS[enemy.type];
        const closeBoost = enemy.y >= WALL_LINE_Y - KICK_WAVE_RANGE_Y ? 1.18 : 0.85;
        this.damageEnemy(enemy, damage * def.kickBonusMultiplier * closeBoost, 'kick', isCrit, color);
        if (enemy.alive) {
          const kb = KICK_KNOCKBACK_FORCE * (1 - def.knockbackResist);
          enemy.knockbackVelocity = Math.max(enemy.knockbackVelocity, kb * 3.1);
        }
      }
    }
  }

  private executeSnare(damage: number, isCrit: boolean, color: string): void {
    const drumDef = DRUM_DEFINITIONS.snare;
    const count = SNARE_BASE_PROJECTILES;
    const sorted = this.getFrontmostEnemies(count);

    for (let i = 0; i < count; i += 1) {
      const target = sorted.length > 0 ? sorted[i % sorted.length] : null;
      const proj = this.projectilePool.acquire();
      proj.active = true;
      proj.drumId = 'snare';
      proj.color = color;
      proj.damage = damage * (i === 0 ? 1.0 : 0.82);
      proj.isCritical = isCrit;
      proj.isAutoShot = false;
      proj.radius = isCrit ? 0.017 : 0.013;
      proj.maxLife = 0.9;
      proj.startX = drumDef.towerSlotX + (i - (count - 1) / 2) * 0.025;
      proj.startY = drumDef.towerSlotY - 0.055;
      proj.x = proj.startX;
      proj.y = proj.startY;

      if (target) {
        proj.targetId = target.id;
        const dx = target.x - proj.x;
        const dy = target.y - proj.y;
        const dist = Math.max(0.001, Math.hypot(dx, dy));
        proj.vx = (dx / dist) * SNARE_PROJECTILE_SPEED;
        proj.vy = (dy / dist) * SNARE_PROJECTILE_SPEED;
      } else {
        proj.targetId = null;
        const angle = -Math.PI / 2 + (i - (count - 1) / 2) * 0.18;
        proj.vx = Math.cos(angle) * SNARE_PROJECTILE_SPEED;
        proj.vy = Math.sin(angle) * SNARE_PROJECTILE_SPEED;
      }
    }

    if (isCrit) {
      this.eventQueue.push({ type: 'screen_shake', intensity: 3.4, durationSec: 0.1 });
    }
  }

  private executeTom(damage: number, isCrit: boolean, color: string): void {
    const drumDef = DRUM_DEFINITIONS.tom;
    const startCandidates = this.getFrontmostEnemies(1);
    if (startCandidates.length === 0) return;

    const visited = new Set<number>();
    const segments: { x1: number; y1: number; x2: number; y2: number }[] = [];
    let currentX = drumDef.towerSlotX;
    let currentY = drumDef.towerSlotY - 0.055;
    let currentTarget: EnemyEntity | null = startCandidates[0];

    for (let chain = 0; chain < TOM_BASE_CHAINS && currentTarget; chain += 1) {
      visited.add(currentTarget.id);
      segments.push({ x1: currentX, y1: currentY, x2: currentTarget.x, y2: currentTarget.y });

      const def = ENEMY_DEFINITIONS[currentTarget.type];
      this.damageEnemy(
        currentTarget,
        damage * Math.pow(0.88, chain) * def.snareTomBonusMultiplier,
        'tom',
        isCrit,
        color,
      );
      if (currentTarget.alive) {
        currentTarget.slowFactor = TOM_SLOW_FACTOR;
        currentTarget.slowTimer = Math.max(currentTarget.slowTimer, TOM_SLOW_DURATION_SEC);
      }

      currentX = currentTarget.x;
      currentY = currentTarget.y;
      currentTarget = this.findNearestUnvisitedEnemy(currentX, currentY, visited, TOM_CHAIN_RANGE);
    }

    if (segments.length > 0) {
      this.eventQueue.push({ type: 'lightning_chain', segments, color });
      this.eventQueue.push({ type: 'screen_shake', intensity: isCrit ? 4.5 : 2.8, durationSec: 0.14 });
    }
  }

  private executeCrashUltimate(damage: number, color: string): void {
    this.eventQueue.push({
      type: 'shockwave',
      x: 0.5,
      y: 0.52,
      maxRadius: 0.95,
      color,
      isFullScreen: true,
    });
    this.eventQueue.push({ type: 'hit_stop', durationSec: 0.055 });
    this.eventQueue.push({ type: 'screen_shake', intensity: 12, durationSec: 0.36 });

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const def = ENEMY_DEFINITIONS[enemy.type];
      this.damageEnemy(enemy, damage, 'crash', true, color);
      if (enemy.alive) {
        enemy.knockbackVelocity = Math.max(enemy.knockbackVelocity, 0.36 * (1 - def.knockbackResist));
        enemy.slowFactor = 0.65;
        enemy.slowTimer = Math.max(enemy.slowTimer, 1.4);
      }
    }
    this.crashGauge = 0;
  }

  private executeCrashPartialShot(damage: number, isCrit: boolean, color: string): void {
    this.addCrashGauge(CRASH_PARTIAL_SHOT_BONUS);
    const drumDef = DRUM_DEFINITIONS.crash;
    const targets = this.getFrontmostEnemies(1);
    const proj = this.projectilePool.acquire();
    proj.active = true;
    proj.drumId = 'crash';
    proj.color = color;
    proj.damage = damage;
    proj.isCritical = isCrit;
    proj.isAutoShot = false;
    proj.radius = 0.012;
    proj.maxLife = 0.85;
    proj.startX = drumDef.towerSlotX;
    proj.startY = drumDef.towerSlotY - 0.055;
    proj.x = proj.startX;
    proj.y = proj.startY;
    if (targets.length > 0) {
      const target = targets[0];
      proj.targetId = target.id;
      const dx = target.x - proj.x;
      const dy = target.y - proj.y;
      const dist = Math.max(0.001, Math.hypot(dx, dy));
      proj.vx = (dx / dist) * 1.45;
      proj.vy = (dy / dist) * 1.45;
    } else {
      proj.targetId = null;
      proj.vx = 0;
      proj.vy = -1.45;
    }
  }

  private fireAutoTurretShot(): void {
    const targets = this.getFrontmostEnemies(1);
    if (targets.length === 0) return;
    const target = targets[0];
    const proj = this.projectilePool.acquire();
    proj.active = true;
    proj.drumId = 'snare';
    proj.color = '#fef08a';
    proj.damage = AUTO_TURRET_DAMAGE * (1 + (this.currentWave.waveNumber - 1) * 0.08);
    proj.isAutoShot = true;
    proj.isCritical = false;
    proj.radius = 0.009;
    proj.maxLife = 0.9;
    proj.startX = 0.5;
    proj.startY = WALL_LINE_Y - 0.01;
    proj.x = proj.startX;
    proj.y = proj.startY;
    proj.targetId = target.id;
    const dx = target.x - proj.x;
    const dy = target.y - proj.y;
    const dist = Math.max(0.001, Math.hypot(dx, dy));
    proj.vx = (dx / dist) * 1.2;
    proj.vy = (dy / dist) * 1.2;
  }

  private spawnEnemy(type: EnemyType, pathOffset: number): void {
    const def = ENEMY_DEFINITIONS[type];
    const hpScale = getWaveEnemyHpScale(this.currentWave.waveNumber);
    const maxHp = Math.round(def.maxHp * hpScale);
    const startPos = def.isFlying
      ? { x: Math.max(0.18, Math.min(0.82, 0.5 + (Math.random() - 0.5) * 0.52)), y: SPAWN_LINE_Y }
      : sampleGroundPath(0, pathOffset);

    const enemy: EnemyEntity = {
      id: this.nextEnemyId,
      type,
      x: startPos.x,
      y: startPos.y,
      pathProgress: 0,
      laneOffset: pathOffset,
      hp: maxHp,
      maxHp,
      speed: def.speed,
      radius: def.radius,
      slowTimer: 0,
      slowFactor: 1.0,
      stunTimer: 0,
      freezeTimer: 0,
      duelCooldownTimer: 1.2,
      hitFlashTimer: 0,
      knockbackVelocity: 0,
      attackCooldown: 0.4,
      wobblePhase: Math.random() * Math.PI * 2,
      atWall: false,
      isBoss: def.isBoss,
      isFlying: def.isFlying,
      alive: true,
    };
    this.nextEnemyId += 1;
    this.enemies.push(enemy);

    if (def.isBoss) {
      this.eventQueue.push({
        type: 'boss_spawned',
        enemyType: type,
        nameKo: def.nameKo,
      });
    }
  }

  private damageEnemy(
    enemy: EnemyEntity,
    rawDamage: number,
    drumId: DrumId,
    isCrit: boolean,
    color: string,
  ): void {
    if (!enemy.alive) return;
    const damage = Math.max(1, Math.round(rawDamage));
    enemy.hp -= damage;
    enemy.hitFlashTimer = 0.095;

    this.eventQueue.push({
      type: 'enemy_hit',
      enemyId: enemy.id,
      x: enemy.x,
      y: enemy.y,
      damage,
      drumId,
      isCrit,
      color,
    });

    if (enemy.hp <= 0) {
      enemy.alive = false;
      this.kills += 1;
      this.waveKilledCount += 1;

      const def = ENEMY_DEFINITIONS[enemy.type];
      const feverGoldMult = this.feverRemainingSec > 0 ? FEVER_COMBO_GOLD_MULTIPLIER : 1.0;
      const gold = Math.round(def.goldReward * feverGoldMult);

      this.goldEarned += gold;
      this.score += def.scoreReward * (this.feverRemainingSec > 0 ? 1.5 : 1.0);
      this.addCrashGauge(CRASH_FILL_PER_KILL);

      this.eventQueue.push({
        type: 'enemy_killed',
        enemyId: enemy.id,
        x: enemy.x,
        y: enemy.y,
        gold,
        isBoss: enemy.isBoss,
      });

      if (enemy.isBoss) {
        this.eventQueue.push({ type: 'hit_stop', durationSec: 0.065 });
        this.eventQueue.push({ type: 'screen_shake', intensity: 11, durationSec: 0.32 });
      }
    }
  }

  private addCrashGauge(amount: number): void {
    this.crashGauge = Math.min(CRASH_GAUGE_MAX, this.crashGauge + amount);
  }

  private findAliveEnemyById(id: number): EnemyEntity | null {
    for (const enemy of this.enemies) {
      if (enemy.alive && enemy.id === id) return enemy;
    }
    return null;
  }

  private getFrontmostEnemies(limit: number): EnemyEntity[] {
    return this.enemies
      .filter((e) => e.alive)
      .sort((a, b) => b.y - a.y)
      .slice(0, limit);
  }

  private findNearestUnvisitedEnemy(
    x: number,
    y: number,
    visited: Set<number>,
    maxRange: number,
  ): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestDist = maxRange;
    for (const enemy of this.enemies) {
      if (!enemy.alive || visited.has(enemy.id)) continue;
      const dist = Math.hypot(enemy.x - x, enemy.y - y);
      if (dist <= bestDist) {
        bestDist = dist;
        best = enemy;
      }
    }
    return best;
  }

  /**
   * 웨이브 클리어 시 해금된 도감 기반 3택 그루브 악보 보상을 생성한다.
   */
  pickGrooveRewardChoices(count = 3): GrooveRewardChoice[] {
    const equippedIds = new Set(this.equippedGrooves.map((g) => g.id));
    const unequipped = shuffle(this.unlockedGrooves.filter((id) => !equippedIds.has(id)));
    const upgradable = shuffle(this.equippedGrooves.filter((g) => g.level < MAX_GROOVE_LEVEL));
    const choices: GrooveRewardChoice[] = [];

    if (this.equippedGrooves.length < MAX_EQUIPPED_GROOVES) {
      for (const id of unequipped) {
        if (choices.length >= Math.min(2, count)) break;
        const def = GROOVE_DEFINITIONS[id];
        choices.push({
          kind: 'acquire',
          grooveId: id,
          targetLevel: 1,
          titleKo: def.nameKo,
          subtitleKo: `신규 장착 · ${def.shortDescKo}`,
          rarity: def.rarity,
          iconSymbol: def.iconSymbol,
          pattern: def.pattern,
        });
      }
      for (const state of upgradable) {
        if (choices.length >= count) break;
        const def = GROOVE_DEFINITIONS[state.id];
        const nextLv = state.level + 1;
        choices.push({
          kind: 'upgrade',
          grooveId: state.id,
          targetLevel: nextLv,
          titleKo: `${def.nameKo} Lv.${nextLv}`,
          subtitleKo: `화력 +45% · 쿨타임 -10%`,
          rarity: nextLv === 3 ? 'epic' : def.rarity,
          iconSymbol: def.iconSymbol,
          pattern: def.pattern,
        });
      }
      for (const id of unequipped) {
        if (choices.length >= count) break;
        if (choices.some((c) => c.grooveId === id)) continue;
        const def = GROOVE_DEFINITIONS[id];
        choices.push({
          kind: 'acquire',
          grooveId: id,
          targetLevel: 1,
          titleKo: def.nameKo,
          subtitleKo: `신규 장착 · ${def.shortDescKo}`,
          rarity: def.rarity,
          iconSymbol: def.iconSymbol,
          pattern: def.pattern,
        });
      }
    } else {
      for (const state of upgradable) {
        if (choices.length >= Math.min(2, count)) break;
        const def = GROOVE_DEFINITIONS[state.id];
        const nextLv = state.level + 1;
        choices.push({
          kind: 'upgrade',
          grooveId: state.id,
          targetLevel: nextLv,
          titleKo: `${def.nameKo} Lv.${nextLv}`,
          subtitleKo: `화력 +45% · 쿨타임 -10%`,
          rarity: nextLv === 3 ? 'epic' : def.rarity,
          iconSymbol: def.iconSymbol,
          pattern: def.pattern,
        });
      }
      if (unequipped.length > 0 && choices.length < count) {
        const replaceId = unequipped[0];
        const def = GROOVE_DEFINITIONS[replaceId];
        const replaceSlotIndex = Math.floor(Math.random() * this.equippedGrooves.length);
        const oldName = GROOVE_DEFINITIONS[this.equippedGrooves[replaceSlotIndex].id].nameKo;
        choices.push({
          kind: 'replace',
          grooveId: replaceId,
          targetLevel: 1,
          replaceSlotIndex,
          titleKo: def.nameKo,
          subtitleKo: `${oldName} 교체 · ${def.shortDescKo}`,
          rarity: def.rarity,
          iconSymbol: def.iconSymbol,
          pattern: def.pattern,
        });
      }
    }

    // 부족한 슬롯은 앙코르 보너스(성벽 수리 + 전 악보 쿨타임 초기화 + 피버 즉시 발동)로 채움
    while (choices.length < count) {
      const refId = this.equippedGrooves[0]?.id ?? 'storm-volley';
      choices.push({
        kind: 'encore-bonus',
        grooveId: refId,
        targetLevel: 1,
        titleKo: '앙코르 피버 수리',
        subtitleKo: '성벽 25% 회복 · 보호막 +100 · 즉시 피버!',
        rarity: 'rare',
        iconSymbol: '👑',
        pattern: GROOVE_DEFINITIONS[refId].pattern,
      });
    }

    return choices.slice(0, count);
  }

  applyGrooveRewardChoice(choice: GrooveRewardChoice): void {
    if (choice.kind === 'acquire') {
      const exists = this.equippedGrooves.some((g) => g.id === choice.grooveId);
      if (!exists && this.equippedGrooves.length < MAX_EQUIPPED_GROOVES) {
        const def = GROOVE_DEFINITIONS[choice.grooveId];
        this.equippedGrooves.push({
          id: def.id,
          level: 1,
          cooldownRemainingSec: 0,
          cooldownTotalSec: def.cooldownSec,
          matchedSteps: 0,
          justTriggeredTimer: 0,
        });
      }
    } else if (choice.kind === 'upgrade') {
      const found = this.equippedGrooves.find((g) => g.id === choice.grooveId);
      if (found) {
        found.level = Math.min(MAX_GROOVE_LEVEL, choice.targetLevel);
      }
    } else if (choice.kind === 'replace' && choice.replaceSlotIndex !== undefined) {
      const def = GROOVE_DEFINITIONS[choice.grooveId];
      if (choice.replaceSlotIndex >= 0 && choice.replaceSlotIndex < this.equippedGrooves.length) {
        this.equippedGrooves[choice.replaceSlotIndex] = {
          id: def.id,
          level: 1,
          cooldownRemainingSec: 0,
          cooldownTotalSec: def.cooldownSec,
          matchedSteps: 0,
          justTriggeredTimer: 0,
        };
      }
    } else {
      this.castleHp = Math.min(
        this.castleMaxHp,
        this.castleHp + Math.round(this.castleMaxHp * CASTLE_REPAIR_RATIO * 0.85),
      );
      this.castleShield += 100;
      this.feverRemainingSec = FEVER_DURATION_SEC;
      for (const g of this.equippedGrooves) {
        g.cooldownRemainingSec = 0;
      }
    }

    this.noteBuffer = [];
    this.updateGrooveMatchedSteps();
    this.startWave(this.currentWave.waveNumber + 1);
  }
}
