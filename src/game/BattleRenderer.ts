import { ObjectPool } from '../core/ObjectPool';
import type {
  BossDuelState,
  DrumId,
  EnemyEntity,
  FloatingTextEntity,
  JudgmentGrade,
  LightningArcEntity,
  MeteorEffectEntity,
  ParticleEntity,
  ProjectileEntity,
  ShockwaveEntity,
  SimulationEvent,
} from '../core/types';
import {
  GROUND_PATH_WAYPOINTS,
  WALL_LINE_Y,
} from '../data/balance';
import { DRUM_DEFINITIONS, DRUM_ORDER } from '../data/drums';
import type { LoadedAssets, SpriteEntry } from './AssetLoader';

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

const JUDGMENT_STYLE: Record<JudgmentGrade, { label: string; color: string; stroke: string; scale: number }> = {
  PERFECT: { label: 'PERFECT!', color: '#fde047', stroke: '#713f12', scale: 1.32 },
  GREAT: { label: 'GREAT!', color: '#4ade80', stroke: '#14532d', scale: 1.12 },
  GOOD: { label: 'GOOD', color: '#38bdf8', stroke: '#0c4a6e', scale: 0.96 },
  OFF_BEAT: { label: 'OFF BEAT', color: '#fda4af', stroke: '#881337', scale: 0.84 },
};

const DUEL_PAD_META: Record<DrumId, { shortKo: string; key: string; color: string; dark: string }> = {
  kick: { shortKo: '킥', key: 'D', color: '#f59e0b', dark: '#78350f' },
  snare: { shortKo: '스네어', key: 'F', color: '#f43f5e', dark: '#881337' },
  tom: { shortKo: '탐', key: 'J', color: '#0ea5e9', dark: '#0c4a6e' },
  crash: { shortKo: '크래시', key: 'K', color: '#eab308', dark: '#713f12' },
};

export interface RenderFrameState {
  readonly enemies: readonly EnemyEntity[];
  readonly projectilePool: ObjectPool<ProjectileEntity>;
  readonly beatPhase: number;
  readonly isFever: boolean;
  readonly crashReady: boolean;
  readonly timeSec: number;
  readonly bossDuel: BossDuelState;
}

/**
 * HiDPI Canvas 전장 렌더러.
 * 배경, 성벽 가디언 타워, 몬스터, 오브젝트 풀링 VFX, 비트 가이드 바를 60fps로 렌더링한다.
 */
export class BattleRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 390;
  private height = 640;
  private dpr = 1;

  private readonly towerPulse: Record<DrumId, number> = {
    kick: 0,
    snare: 0,
    tom: 0,
    crash: 0,
  };

  private shakeIntensity = 0;
  private shakeTimer = 0;
  private shakeDuration = 0.01;
  private screenFlashAlpha = 0;
  private screenFlashColor = '#fef08a';
  private damageVignetteAlpha = 0;

  private readonly shockwavePool = new ObjectPool<ShockwaveEntity>(
    () => ({
      active: false,
      x: 0,
      y: 0,
      radius: 0,
      maxRadius: 0.3,
      color: '#f59e0b',
      lineWidth: 6,
      life: 0,
      maxLife: 0.4,
      isFullScreen: false,
    }),
    (s) => {
      s.active = false;
      s.life = 0;
      s.radius = 0;
      s.isFullScreen = false;
    },
    18,
  );

  private readonly lightningPool = new ObjectPool<LightningArcEntity>(
    () => ({
      active: false,
      points: [],
      color: '#38bdf8',
      life: 0,
      maxLife: 0.2,
    }),
    (l) => {
      l.active = false;
      l.points.length = 0;
      l.life = 0;
    },
    24,
  );

  private readonly particlePool = new ObjectPool<ParticleEntity>(
    () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      color: '#ffffff',
      life: 0,
      maxLife: 0.45,
      gravity: 0,
      shape: 'circle',
    }),
    (p) => {
      p.active = false;
      p.life = 0;
      p.gravity = 0;
    },
    220,
  );

  private readonly textPool = new ObjectPool<FloatingTextEntity>(
    () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -0.1,
      text: '',
      color: '#ffffff',
      strokeColor: '#000000',
      scale: 1,
      life: 0,
      maxLife: 0.65,
    }),
    (t) => {
      t.active = false;
      t.life = 0;
      t.text = '';
      t.scale = 1;
    },
    48,
  );

  private bossDuelPulse = 0;

  private readonly meteorPool = new ObjectPool<MeteorEffectEntity>(
    () => ({
      active: false,
      startX: 0,
      startY: 0,
      targetX: 0.5,
      targetY: 0.4,
      radius: 0.16,
      color: '#ea580c',
      life: 0,
      maxLife: 0.42,
      impacted: false,
    }),
    (m) => {
      m.active = false;
      m.life = 0;
      m.impacted = false;
    },
    12,
  );

  private readonly motes: AmbientMote[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private assets: LoadedAssets,
  ) {
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('2D 캔버스 컨텍스트를 초기화할 수 없습니다.');
    }
    this.ctx = context;

    // 햇살 속을 떠다니는 판타지 숲 먼지 입자
    for (let i = 0; i < 20; i += 1) {
      this.motes.push({
        x: Math.random(),
        y: Math.random() * 0.85,
        vx: (Math.random() - 0.5) * 0.012,
        vy: -0.008 - Math.random() * 0.014,
        size: 1.4 + Math.random() * 2.2,
        alpha: 0.25 + Math.random() * 0.35,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.resize();
  }

  setAssets(assets: LoadedAssets): void {
    this.assets = assets;
  }

  resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(280, Math.floor(rect?.height ?? window.innerHeight * 0.62));
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  resetEffects(): void {
    this.shockwavePool.releaseAll();
    this.lightningPool.releaseAll();
    this.meteorPool.releaseAll();
    this.particlePool.releaseAll();
    this.textPool.releaseAll();
    this.shakeIntensity = 0;
    this.shakeTimer = 0;
    this.screenFlashAlpha = 0;
    this.damageVignetteAlpha = 0;
    this.bossDuelPulse = 0;
    for (const id of DRUM_ORDER) {
      this.towerPulse[id] = 0;
    }
  }

  handleEvents(events: readonly SimulationEvent[]): void {
    for (const evt of events) {
      switch (evt.type) {
        case 'drum_fired': {
          this.towerPulse[evt.drumId] = evt.isUltimate ? 1.4 : 1.0;
          const style = JUDGMENT_STYLE[evt.grade];
          this.spawnFloatingText(
            evt.x,
            evt.y - 0.04,
            evt.isUltimate ? 'CRASH BLAST!' : style.label,
            evt.isUltimate ? '#fef08a' : style.color,
            style.stroke,
            evt.isUltimate ? 1.45 : style.scale,
            0.58,
          );
          this.spawnBurst(
            evt.x,
            evt.y,
            evt.color,
            evt.grade === 'PERFECT' ? 12 : 7,
            evt.grade === 'PERFECT' ? 'star' : 'spark',
            0.22,
          );
          break;
        }
        case 'enemy_hit': {
          this.spawnFloatingText(
            evt.x + (Math.random() - 0.5) * 0.04,
            evt.y - 0.045,
            `${evt.damage}`,
            evt.isCrit ? '#fde047' : '#ffffff',
            evt.isCrit ? '#713f12' : '#1c1917',
            evt.isCrit ? 1.02 : 0.78,
            0.46,
          );
          this.spawnBurst(evt.x, evt.y, evt.color, evt.isCrit ? 8 : 5, 'spark', 0.19);
          break;
        }
        case 'enemy_killed': {
          this.spawnBurst(evt.x, evt.y, '#fde047', evt.isBoss ? 28 : 12, 'star', evt.isBoss ? 0.36 : 0.24);
          this.spawnBurst(evt.x, evt.y, '#fb923c', evt.isBoss ? 18 : 7, 'circle', 0.2);
          this.spawnFloatingText(
            evt.x,
            evt.y - 0.075,
            `+${evt.gold}G`,
            '#fde047',
            '#78350f',
            evt.isBoss ? 1.3 : 0.85,
            0.78,
          );
          if (evt.isBoss) {
            this.screenFlashAlpha = 0.45;
            this.screenFlashColor = '#fef08a';
          }
          break;
        }
        case 'shockwave': {
          const sw = this.shockwavePool.acquire();
          sw.active = true;
          sw.x = evt.x;
          sw.y = evt.y;
          sw.radius = 0.02;
          sw.maxRadius = evt.maxRadius;
          sw.color = evt.color;
          sw.lineWidth = evt.isFullScreen ? 16 : 9;
          sw.life = 0;
          sw.maxLife = evt.isFullScreen ? 0.58 : 0.36;
          sw.isFullScreen = evt.isFullScreen;
          if (evt.isFullScreen) {
            this.screenFlashAlpha = 0.55;
            this.screenFlashColor = '#fef9c3';
          }
          break;
        }
        case 'lightning_chain': {
          for (const seg of evt.segments) {
            const arc = this.lightningPool.acquire();
            arc.active = true;
            arc.color = evt.color;
            arc.life = 0;
            arc.maxLife = 0.24;
            arc.points.length = 0;
            const steps = 6;
            for (let i = 0; i <= steps; i += 1) {
              const t = i / steps;
              const jitter = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * 0.048;
              const bx = seg.x1 + (seg.x2 - seg.x1) * t;
              const by = seg.y1 + (seg.y2 - seg.y1) * t;
              arc.points.push({ x: bx + jitter, y: by + jitter * 0.6 });
            }
          }
          break;
        }
        case 'groove_triggered': {
          this.screenFlashAlpha = Math.max(this.screenFlashAlpha, evt.level >= 3 ? 0.38 : 0.22);
          this.screenFlashColor = evt.color;
          this.spawnFloatingText(
            0.5,
            0.42,
            `${evt.iconSymbol} ${evt.nameKo}!`,
            '#fef9c3',
            '#451a03',
            1.38,
            0.92,
          );
          this.spawnBurst(0.5, 0.48, evt.color, 18, 'star', 0.32);
          break;
        }
        case 'meteor_strike': {
          const m = this.meteorPool.acquire();
          m.active = true;
          m.startX = Math.max(0.05, evt.x - 0.2);
          m.startY = -0.06;
          m.targetX = evt.x;
          m.targetY = evt.y;
          m.radius = evt.radius;
          m.color = evt.color;
          m.life = 0;
          m.maxLife = 0.42;
          m.impacted = false;
          break;
        }
        case 'duel_note_prompt': {
          this.bossDuelPulse = 1.0;
          const meta = DUEL_PAD_META[evt.drumId];
          this.spawnBurst(0.5, 0.22, meta.color, 8, 'star', 0.18);
          break;
        }
        case 'duel_resolved': {
          if (evt.success) {
            this.screenFlashAlpha = 0.52;
            this.screenFlashColor = '#fde047';
            this.spawnBurst(evt.bossX, evt.bossY, '#fde047', 26, 'star', 0.36);
            this.spawnFloatingText(
              0.5,
              0.36,
              evt.perfectAll ? 'PERFECT COUNTER!!' : 'COUNTER BREAK!',
              '#fef08a',
              '#713f12',
              1.48,
              1.1,
            );
          } else {
            this.damageVignetteAlpha = 0.62;
            this.spawnFloatingText(0.5, 0.36, 'DUEL MISS!', '#fda4af', '#4c0519', 1.38, 0.95);
          }
          break;
        }
        case 'castle_hit': {
          const hpDmg = Math.max(0, evt.damage - evt.absorbedByShield);
          if (evt.absorbedByShield >= evt.damage) {
            this.spawnFloatingText(
              0.5,
              WALL_LINE_Y - 0.05,
              `🛡️-${evt.absorbedByShield}`,
              '#7dd3fc',
              '#0c4a6e',
              1.05,
              0.68,
            );
          } else {
            this.damageVignetteAlpha = 0.55;
            if (evt.absorbedByShield > 0) {
              this.spawnFloatingText(
                0.4,
                WALL_LINE_Y - 0.07,
                `🛡️-${evt.absorbedByShield}`,
                '#7dd3fc',
                '#0c4a6e',
                0.92,
                0.65,
              );
            }
            this.spawnFloatingText(
              evt.absorbedByShield > 0 ? 0.6 : 0.5,
              WALL_LINE_Y - 0.05,
              `-${hpDmg}`,
              '#fb7185',
              '#4c0519',
              1.15,
              0.7,
            );
          }
          break;
        }
        case 'fever_started': {
          this.screenFlashAlpha = 0.4;
          this.screenFlashColor = '#fde047';
          this.spawnFloatingText(0.5, 0.36, 'FEVER TIME!', '#fef08a', '#78350f', 1.55, 1.05);
          this.spawnBurst(0.5, 0.45, '#facc15', 26, 'star', 0.38);
          break;
        }
        case 'boss_spawned': {
          this.spawnFloatingText(0.5, 0.22, `⚠ ${evt.nameKo}`, '#fda4af', '#4c0519', 1.35, 1.35);
          break;
        }
        case 'screen_shake': {
          if (evt.intensity >= this.shakeIntensity || this.shakeTimer <= 0) {
            this.shakeIntensity = evt.intensity;
            this.shakeTimer = evt.durationSec;
            this.shakeDuration = Math.max(0.01, evt.durationSec);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  update(dtRaw: number): void {
    const dt = Math.max(0, Math.min(0.05, dtRaw));

    for (const id of DRUM_ORDER) {
      if (this.towerPulse[id] > 0) {
        this.towerPulse[id] = Math.max(0, this.towerPulse[id] - dt * 5.2);
      }
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer === 0) {
        this.shakeIntensity = 0;
      }
    }

    if (this.screenFlashAlpha > 0) {
      this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 2.1);
    }

    if (this.damageVignetteAlpha > 0) {
      this.damageVignetteAlpha = Math.max(0, this.damageVignetteAlpha - dt * 1.8);
    }

    if (this.bossDuelPulse > 0) {
      this.bossDuelPulse = Math.max(0, this.bossDuelPulse - dt * 3.8);
    }

    for (const mote of this.motes) {
      mote.phase += dt * 1.6;
      mote.x += (mote.vx + Math.sin(mote.phase) * 0.004) * dt;
      mote.y += mote.vy * dt;
      if (mote.y < -0.02) {
        mote.y = 0.85;
        mote.x = Math.random();
      }
      if (mote.x < -0.02) mote.x = 1.02;
      if (mote.x > 1.02) mote.x = -0.02;
    }

    this.shockwavePool.forEachActive((sw, release) => {
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        release();
        return;
      }
      const p = sw.life / sw.maxLife;
      const eased = 1 - Math.pow(1 - p, 2.4);
      sw.radius = 0.02 + (sw.maxRadius - 0.02) * eased;
    });

    this.lightningPool.forEachActive((arc, release) => {
      arc.life += dt;
      if (arc.life >= arc.maxLife) {
        release();
      }
    });

    this.meteorPool.forEachActive((m, release) => {
      m.life += dt;
      if (m.life >= m.maxLife) {
        release();
        return;
      }
      const progress = m.life / m.maxLife;
      if (progress >= 0.48 && !m.impacted) {
        m.impacted = true;
        const sw = this.shockwavePool.acquire();
        sw.active = true;
        sw.x = m.targetX;
        sw.y = m.targetY;
        sw.radius = 0.02;
        sw.maxRadius = m.radius * 1.45;
        sw.color = '#fb923c';
        sw.lineWidth = 10;
        sw.life = 0;
        sw.maxLife = 0.34;
        sw.isFullScreen = false;
        this.spawnBurst(m.targetX, m.targetY, '#fb923c', 16, 'star', 0.32);
        this.spawnBurst(m.targetX, m.targetY, '#fde047', 10, 'circle', 0.24);
        this.screenFlashAlpha = Math.max(this.screenFlashAlpha, 0.22);
        this.screenFlashColor = '#fed7aa';
      }
    });

    this.particlePool.forEachActive((pt, release) => {
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        release();
        return;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.25, dt);
    });

    this.textPool.forEachActive((ft, release) => {
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        release();
        return;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.35, dt);
    });
  }

  render(state: RenderFrameState): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 카메라 쉐이크 적용
    if (this.shakeTimer > 0 && this.shakeIntensity > 0) {
      const decay = this.shakeTimer / this.shakeDuration;
      const amp = this.shakeIntensity * decay;
      const ox = (Math.random() - 0.5) * 2 * amp;
      const oy = (Math.random() - 0.5) * 2 * amp;
      ctx.translate(ox, oy);
    }

    this.drawBackground(state.isFever, state.beatPhase);
    this.drawAmbientMotes();
    this.drawShockwaves();

    // 성벽 뒤/전장 깊이 정렬 몬스터 렌더링
    const sortedEnemies = [...state.enemies]
      .filter((e) => e.alive)
      .sort((a, b) => a.y - b.y);
    for (const enemy of sortedEnemies) {
      this.drawEnemy(enemy, state.timeSec);
    }

    this.drawProjectiles(state.projectilePool);
    this.drawMeteors();
    this.drawLightningArcs();
    this.drawDrumTowers(state.beatPhase, state.isFever, state.crashReady);
    this.drawParticles();
    this.drawFloatingTexts();
    this.drawBeatGuideBar(state.beatPhase, state.isFever, state.crashReady);
    this.drawBossDuelBanner(state.bossDuel, state.beatPhase);
    this.drawOverlays(state.isFever && state.bossDuel.phase !== 'listen', state.beatPhase);

    ctx.restore();
  }

  private drawBackground(isFever: boolean, beatPhase: number): void {
    const ctx = this.ctx;
    const bg = this.assets.background;
    if (bg) {
      // cover 비율로 캔버스 채우기
      const imgRatio = bg.naturalWidth / Math.max(1, bg.naturalHeight);
      const canvasRatio = this.width / Math.max(1, this.height);
      let sx = 0;
      let sy = 0;
      let sw = bg.naturalWidth;
      let sh = bg.naturalHeight;
      if (imgRatio > canvasRatio) {
        sw = Math.floor(bg.naturalHeight * canvasRatio);
        sx = Math.floor((bg.naturalWidth - sw) / 2);
      } else {
        sh = Math.floor(bg.naturalWidth / canvasRatio);
        sy = Math.floor((bg.naturalHeight - sh) / 2);
      }
      ctx.drawImage(bg, sx, sy, sw, sh, 0, 0, this.width, this.height);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, this.height);
      grad.addColorStop(0, '#366844');
      grad.addColorStop(0.75, '#4b864a');
      grad.addColorStop(1, '#5b4636');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 비트에 맞춘 은은한 성벽 경계선 리듬 글로우
    const beatBump = Math.pow(1 - Math.min(1, beatPhase * 2.2), 2);
    if (isFever || beatBump > 0.05) {
      ctx.save();
      ctx.beginPath();
      const first = GROUND_PATH_WAYPOINTS[0];
      ctx.moveTo(first.x * this.width, first.y * this.height);
      for (let i = 1; i < GROUND_PATH_WAYPOINTS.length; i += 1) {
        const pt = GROUND_PATH_WAYPOINTS[i];
        ctx.lineTo(pt.x * this.width, pt.y * this.height);
      }
      ctx.strokeStyle = isFever
        ? `rgba(250, 204, 21, ${0.24 + beatBump * 0.25})`
        : `rgba(255, 244, 196, ${beatBump * 0.16})`;
      ctx.lineWidth = isFever ? 14 : 8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([12, 16]);
      ctx.stroke();
      ctx.restore();
    }

    // 하단 비트 가이드 바 영역 대비감을 위한 자연스러운 웜 쉐도우
    const bottomGrad = ctx.createLinearGradient(0, this.height * 0.82, 0, this.height);
    bottomGrad.addColorStop(0, 'rgba(28, 19, 13, 0)');
    bottomGrad.addColorStop(0.55, 'rgba(28, 19, 13, 0.45)');
    bottomGrad.addColorStop(1, 'rgba(20, 14, 10, 0.84)');
    ctx.fillStyle = bottomGrad;
    ctx.fillRect(0, this.height * 0.82, this.width, this.height * 0.18);
  }

  private drawAmbientMotes(): void {
    const ctx = this.ctx;
    ctx.save();
    for (const m of this.motes) {
      const alpha = m.alpha * (0.65 + 0.35 * Math.sin(m.phase * 1.4));
      ctx.fillStyle = `rgba(255, 248, 204, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(m.x * this.width, m.y * this.height, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDrumTowers(beatPhase: number, isFever: boolean, crashReady: boolean): void {
    const ctx = this.ctx;
    const towerEntry = this.assets.drumTower;
    const beatBounce = Math.pow(1 - Math.min(1, beatPhase * 2.8), 2) * 0.055;
    const baseSize = Math.min(this.width * 0.175, 76);

    for (const id of DRUM_ORDER) {
      const def = DRUM_DEFINITIONS[id];
      const cx = def.towerSlotX * this.width;
      const cy = def.towerSlotY * this.height;
      const pulse = this.towerPulse[id];
      const scaleX = 1 + pulse * 0.18 - beatBounce * 0.4;
      const scaleY = 1 - pulse * 0.12 + beatBounce * 0.9;

      // 타워 하단 컬러 룬 오라 링
      ctx.save();
      ctx.translate(cx, cy + baseSize * 0.24);
      ctx.scale(1, 0.46);
      const isHighlight = (id === 'crash' && crashReady) || isFever || pulse > 0.1;
      ctx.beginPath();
      ctx.arc(0, 0, baseSize * (0.44 + pulse * 0.14), 0, Math.PI * 2);
      ctx.fillStyle = isHighlight ? `${def.colorHex}55` : `${def.colorHex}2e`;
      ctx.fill();
      ctx.lineWidth = isHighlight ? 4 : 2.5;
      ctx.strokeStyle = def.colorHex;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy + baseSize * 0.24);
      ctx.scale((def.flipSprite ? -1 : 1) * scaleX, scaleY);
      if (towerEntry) {
        ctx.drawImage(
          towerEntry.image,
          -baseSize / 2,
          -baseSize * 0.86,
          baseSize,
          baseSize,
        );
        if (pulse > 0.28) {
          ctx.globalAlpha = Math.min(0.65, (pulse - 0.2) * 0.7);
          ctx.drawImage(
            towerEntry.flashCanvas,
            -baseSize / 2,
            -baseSize * 0.86,
            baseSize,
            baseSize,
          );
        }
      } else {
        ctx.fillStyle = def.colorHex;
        ctx.beginPath();
        ctx.arc(0, -baseSize * 0.4, baseSize * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawEnemy(enemy: EnemyEntity, timeSec: number): void {
    const ctx = this.ctx;
    const entry: SpriteEntry | null = this.assets.enemies[enemy.type] ?? null;
    const cx = enemy.x * this.width;
    const cy = enemy.y * this.height;
    const size = Math.max(40, enemy.radius * 2.15 * this.width);

    const immobilized = enemy.freezeTimer > 0 || enemy.stunTimer > 0;
    const bob = immobilized
      ? enemy.isFlying
        ? -10
        : 0
      : enemy.isFlying
        ? Math.sin(enemy.wobblePhase) * 6.5 - 10
        : -Math.abs(Math.sin(enemy.wobblePhase)) * 5.0;
    const tilt = immobilized
      ? 0
      : enemy.isFlying
        ? Math.sin(enemy.wobblePhase * 0.5) * 0.06
        : Math.sin(enemy.wobblePhase) * 0.075;
    const scaleX = enemy.isFlying && !immobilized ? 0.94 + Math.sin(enemy.wobblePhase) * 0.08 : 1.0;

    // 보스 붉은 오라
    if (enemy.isBoss) {
      ctx.save();
      ctx.translate(cx, cy + size * 0.16);
      ctx.scale(1, 0.44);
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 6);
      ctx.beginPath();
      ctx.arc(0, 0, size * (0.48 + pulse * 0.06), 0, Math.PI * 2);
      ctx.fillStyle = enemy.stunTimer > 0 ? 'rgba(250, 204, 21, 0.34)' : 'rgba(244, 63, 94, 0.28)';
      ctx.fill();
      ctx.strokeStyle = enemy.stunTimer > 0 ? '#fde047' : '#fb7185';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }

    // 발밑 그림자
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 18, 0.36)';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy + (enemy.isFlying ? size * 0.32 : size * 0.19),
      size * (enemy.isFlying ? 0.27 : 0.34),
      size * 0.12,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();

    // 슬로우 둔화 시안 링
    if (enemy.slowTimer > 0 && enemy.freezeTimer <= 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.ellipse(cx, cy + size * 0.15, size * 0.38, size * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 스프라이트 본체
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.rotate(tilt);
    ctx.scale(scaleX, 1);
    if (entry) {
      ctx.drawImage(entry.image, -size / 2, -size * 0.65, size, size);
      if (enemy.hitFlashTimer > 0) {
        ctx.globalAlpha = Math.min(0.85, enemy.hitFlashTimer * 10);
        ctx.drawImage(entry.flashCanvas, -size / 2, -size * 0.65, size, size);
      }
    } else {
      ctx.fillStyle = enemy.isBoss ? '#ef4444' : '#22c55e';
      ctx.beginPath();
      ctx.arc(0, -size * 0.15, size * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 빙결(시간 정지 녹턴) 시안 크리스탈 오버레이
    if (enemy.freezeTimer > 0) {
      ctx.save();
      ctx.translate(cx, cy + bob - size * 0.12);
      ctx.fillStyle = 'rgba(125, 211, 252, 0.42)';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.56);
      ctx.lineTo(size * 0.38, -size * 0.22);
      ctx.lineTo(size * 0.34, size * 0.32);
      ctx.lineTo(-size * 0.34, size * 0.32);
      ctx.lineTo(-size * 0.38, -size * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 스턴(보스 카운터 브레이크) 머리 위 회전 황금 별
    if (enemy.stunTimer > 0) {
      ctx.save();
      const orbitY = cy + bob - size * 0.62;
      const rx = size * 0.34;
      const ry = size * 0.11;
      for (let i = 0; i < 3; i += 1) {
        const angle = timeSec * 5.2 + (i * Math.PI * 2) / 3;
        const sx = cx + Math.cos(angle) * rx;
        const sy = orbitY + Math.sin(angle) * ry;
        ctx.fillStyle = i === 0 ? '#fef08a' : '#facc15';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.5;
        this.drawFourPointStar(sx, sy, 8, 3.2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // HP 바 (보스 또는 피격된 적 표시)
    const hpRatio = Math.max(0, Math.min(1, enemy.hp / enemy.maxHp));
    if (enemy.isBoss || hpRatio < 0.999) {
      const barW = enemy.isBoss ? size * 0.82 : Math.max(30, size * 0.62);
      const barH = enemy.isBoss ? 8 : 5;
      const barX = cx - barW / 2;
      const barY = cy + bob - size * 0.72;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      this.roundRect(barX - 1.5, barY - 1.5, barW + 3, barH + 3, 5);
      ctx.fill();

      ctx.fillStyle = enemy.isBoss ? '#f43f5e' : hpRatio > 0.45 ? '#22c55e' : '#f59e0b';
      if (hpRatio > 0) {
        this.roundRect(barX, barY, barW * hpRatio, barH, 4);
        ctx.fill();
      }
    }
  }

  private drawProjectiles(pool: ObjectPool<ProjectileEntity>): void {
    const ctx = this.ctx;
    ctx.save();
    pool.forEachActive((p) => {
      const x = p.x * this.width;
      const y = p.y * this.height;
      const tailX = x - p.vx * 24;
      const tailY = y - p.vy * 24;
      const r = Math.max(4, p.radius * this.width);

      // 트레일
      const grad = ctx.createLinearGradient(tailX, tailY, x, y);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(1, p.color);
      ctx.strokeStyle = grad;
      ctx.lineWidth = r * 1.45;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(x, y);
      ctx.stroke();

      // 코어 오브
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    });
    ctx.restore();
  }

  private drawShockwaves(): void {
    const ctx = this.ctx;
    ctx.save();
    this.shockwavePool.forEachActive((sw) => {
      const alpha = Math.max(0, 1 - sw.life / sw.maxLife);
      const cx = sw.x * this.width;
      const cy = sw.y * this.height;
      const r = sw.radius * Math.min(this.width, this.height) * (sw.isFullScreen ? 1.15 : 1.0);

      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * (0.4 + alpha * 0.8);
      ctx.beginPath();
      if (sw.isFullScreen) {
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      } else {
        ctx.ellipse(cx, cy, r, r * 0.56, 0, Math.PI, Math.PI * 2);
      }
      ctx.stroke();

      // 내부 밝은 링
      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, sw.lineWidth * 0.35);
      ctx.beginPath();
      if (sw.isFullScreen) {
        ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
      } else {
        ctx.ellipse(cx, cy, r * 0.88, r * 0.48, 0, Math.PI, Math.PI * 2);
      }
      ctx.stroke();
    });
    ctx.restore();
  }

  private drawLightningArcs(): void {
    const ctx = this.ctx;
    ctx.save();
    this.lightningPool.forEachActive((arc) => {
      if (arc.points.length < 2) return;
      const alpha = Math.max(0, 1 - arc.life / arc.maxLife);

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(arc.points[0].x * this.width, arc.points[0].y * this.height);
      for (let i = 1; i < arc.points.length; i += 1) {
        ctx.lineTo(arc.points[i].x * this.width, arc.points[i].y * this.height);
      }

      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 9;
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    });
    ctx.restore();
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    ctx.save();
    this.particlePool.forEachActive((pt) => {
      const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
      const x = pt.x * this.width;
      const y = pt.y * this.height;
      const s = pt.size * (0.45 + alpha * 0.7);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;

      if (pt.shape === 'star') {
        this.drawFourPointStar(x, y, s * 1.45, s * 0.45);
        ctx.fill();
      } else if (pt.shape === 'spark') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(pt.vy, pt.vx));
        ctx.fillRect(-s * 1.4, -s * 0.4, s * 2.8, s * 0.8);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, s, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.restore();
  }

  private drawFloatingTexts(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    this.textPool.forEachActive((ft) => {
      const progress = ft.life / ft.maxLife;
      const pop = progress < 0.16 ? 0.7 + (progress / 0.16) * 0.48 : 1.18 - (progress - 0.16) * 0.25;
      const alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
      const fontSize = Math.round(16 * ft.scale * pop);
      const x = ft.x * this.width;
      const y = ft.y * this.height;

      ctx.globalAlpha = alpha;
      ctx.font = `900 ${fontSize}px 'Fredoka', 'Jua', 'Noto Sans KR', sans-serif`;
      ctx.lineWidth = Math.max(3, fontSize * 0.24);
      ctx.strokeStyle = ft.strokeColor;
      ctx.lineJoin = 'round';
      ctx.strokeText(ft.text, x, y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, x, y);
    });
    ctx.restore();
  }

  /**
   * 전장 하단에 배치되는 직관적 비트 가이드 바:
   * 좌우에서 중앙 골든 드럼 코어로 수렴하는 마커로 정확한 정박 타이밍을 시각화한다.
   */
  private drawBeatGuideBar(beatPhase: number, isFever: boolean, crashReady: boolean): void {
    const ctx = this.ctx;
    const barW = Math.min(this.width * 0.86, 360);
    const barH = 30;
    const barX = (this.width - barW) / 2;
    const barY = this.height - 40;
    const centerX = this.width / 2;
    const centerY = barY + barH / 2;

    ctx.save();

    // 레일 바탕 (목재/스톤 톤)
    ctx.fillStyle = isFever ? 'rgba(69, 26, 3, 0.90)' : 'rgba(28, 22, 17, 0.86)';
    this.roundRect(barX, barY, barW, barH, 15);
    ctx.fill();
    ctx.strokeStyle = isFever ? '#facc15' : crashReady ? '#fde047' : '#a8a29e';
    ctx.lineWidth = isFever ? 3 : 2;
    ctx.stroke();

    // 중앙 판정 허용 영역 (GREAT / PERFECT)
    const perfectW = 36;
    const greatW = 78;
    ctx.fillStyle = 'rgba(74, 222, 128, 0.18)';
    this.roundRect(centerX - greatW / 2, barY + 3, greatW, barH - 6, 12);
    ctx.fill();
    ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
    this.roundRect(centerX - perfectW / 2, barY + 3, perfectW, barH - 6, 12);
    ctx.fill();

    // 수렴하는 좌우 비트 마커 (2박 분량 표시)
    const halfSpan = barW / 2 - 14;
    for (let k = 0; k < 2; k += 1) {
      const distNorm = (1 - beatPhase + k) / 2; // 0 = 정박 중앙, 1 = 바깥 끝
      if (distNorm < 0 || distNorm > 1) continue;
      const offset = distNorm * halfSpan;
      const alpha = Math.min(1, (1 - distNorm) * 1.45 + 0.18);
      const markerH = 18 - distNorm * 5;
      const markerW = k === 0 ? 7 : 5;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = isFever ? '#fef08a' : distNorm < 0.14 ? '#fde047' : '#f8fafc';
      this.roundRect(centerX - offset - markerW / 2, centerY - markerH / 2, markerW, markerH, 4);
      ctx.fill();
      this.roundRect(centerX + offset - markerW / 2, centerY - markerH / 2, markerW, markerH, 4);
      ctx.fill();
    }

    // 중앙 골든 드럼 코어
    const pulse = Math.pow(1 - Math.min(1, beatPhase * 3.0), 2);
    const coreR = 11 + pulse * 4.5;
    ctx.globalAlpha = 1;
    ctx.fillStyle = isFever ? '#facc15' : '#f59e0b';
    ctx.beginPath();
    ctx.arc(centerX, centerY, coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fffbeb';
    ctx.stroke();

    ctx.restore();
  }

  private drawMeteors(): void {
    const ctx = this.ctx;
    ctx.save();
    this.meteorPool.forEachActive((m) => {
      const progress = Math.max(0, Math.min(1, m.life / m.maxLife));
      const tx = m.targetX * this.width;
      const ty = m.targetY * this.height;

      // 착탄 전 붉은 경고 원
      if (progress < 0.48) {
        const warnP = progress / 0.48;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.scale(1, 0.55);
        ctx.beginPath();
        ctx.arc(0, 0, m.radius * this.width * (0.45 + warnP * 0.55), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(234, 88, 12, ${(0.18 + warnP * 0.2).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(253, 224, 71, ${(0.5 + warnP * 0.5).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();

        // 사선 화염 메테오 본체 + 꼬리
        const t = Math.pow(warnP, 1.5);
        const mx = (m.startX + (m.targetX - m.startX) * t) * this.width;
        const my = (m.startY + (m.targetY - m.startY) * t) * this.height;
        const tailX = mx - 46;
        const tailY = my - 88;

        const grad = ctx.createLinearGradient(tailX, tailY, mx, my);
        grad.addColorStop(0, 'rgba(251, 146, 60, 0)');
        grad.addColorStop(0.6, 'rgba(234, 88, 12, 0.85)');
        grad.addColorStop(1, '#fef08a');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(mx, my);
        ctx.stroke();

        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.arc(mx, my, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ea580c';
        ctx.lineWidth = 4;
        ctx.stroke();
      } else {
        // 착탄 후 잔광 크레이터 페이드
        const afterP = (progress - 0.48) / 0.52;
        const alpha = Math.max(0, 1 - afterP);
        ctx.save();
        ctx.translate(tx, ty);
        ctx.scale(1, 0.5);
        ctx.globalAlpha = alpha * 0.72;
        const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, m.radius * this.width * 0.8);
        grad.addColorStop(0, '#fef08a');
        grad.addColorStop(0.45, m.color);
        grad.addColorStop(1, 'rgba(124, 45, 18, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, m.radius * this.width * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });
    ctx.restore();
  }

  private drawBossDuelBanner(bossDuel: BossDuelState, beatPhase: number): void {
    if (bossDuel.phase === 'inactive') return;
    const ctx = this.ctx;
    const bannerW = Math.min(this.width - 20, 396);
    const bannerH = 82;
    const bannerX = (this.width - bannerW) / 2;
    const bannerY = 58;
    const pulse = Math.pow(1 - Math.min(1, beatPhase * 2.5), 2);

    ctx.save();

    // 배너 외곽 쉐도우 및 양피지 골드 프레임
    ctx.fillStyle = 'rgba(20, 12, 7, 0.48)';
    this.roundRect(bannerX, bannerY + 4, bannerW, bannerH, 16);
    ctx.fill();

    const bgGrad = ctx.createLinearGradient(0, bannerY, 0, bannerY + bannerH);
    if (bossDuel.phase === 'result' && bossDuel.lastOutcome === 'success') {
      bgGrad.addColorStop(0, '#fef9c3');
      bgGrad.addColorStop(1, '#fde047');
    } else if (bossDuel.phase === 'result' && bossDuel.lastOutcome === 'fail') {
      bgGrad.addColorStop(0, '#ffe4e6');
      bgGrad.addColorStop(1, '#fda4af');
    } else if (bossDuel.phase === 'repeat') {
      bgGrad.addColorStop(0, '#fffbeb');
      bgGrad.addColorStop(1, '#fde68a');
    } else {
      bgGrad.addColorStop(0, '#fdf6e3');
      bgGrad.addColorStop(1, '#e8cfa0');
    }
    ctx.fillStyle = bgGrad;
    this.roundRect(bannerX, bannerY, bannerW, bannerH, 16);
    ctx.fill();

    ctx.strokeStyle =
      bossDuel.phase === 'repeat'
        ? `rgba(217, 119, 6, ${(0.8 + pulse * 0.2).toFixed(2)})`
        : bossDuel.phase === 'result' && bossDuel.lastOutcome === 'fail'
          ? '#be123c'
          : '#92400e';
    ctx.lineWidth = bossDuel.phase === 'repeat' ? 3.5 : 3;
    ctx.stroke();

    // 상단 안내 타이틀
    let headline = '';
    if (bossDuel.phase === 'listen') {
      headline = '👹 보스 리듬 듀얼 — 잘 들으세요! (LISTEN)';
    } else if (bossDuel.phase === 'repeat') {
      headline = '🥁 지금 똑같이 따라 치세요! (YOUR TURN!)';
    } else if (bossDuel.lastOutcome === 'success') {
      headline = '⚡ COUNTER BREAK! 보스 대경직!';
    } else {
      headline = '💥 DUEL MISS! 방어 실패!';
    }

    ctx.fillStyle = bossDuel.phase === 'result' && bossDuel.lastOutcome === 'fail' ? '#881337' : '#3b2005';
    ctx.font = `900 13px 'Fredoka', 'Jua', 'Noto Sans KR', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(headline, this.width / 2, bannerY + 18);

    // 4개 컬러 노트 슬롯
    const count = Math.max(4, bossDuel.pattern.length);
    const gap = 10;
    const slotW = Math.min(72, (bannerW - 36 - gap * (count - 1)) / count);
    const slotH = 40;
    const totalW = slotW * count + gap * (count - 1);
    const startX = (this.width - totalW) / 2;
    const slotY = bannerY + 32;

    for (let i = 0; i < count; i += 1) {
      const drumId = bossDuel.pattern[i] ?? 'kick';
      const meta = DUEL_PAD_META[drumId];
      const result = bossDuel.stepResults[i] ?? 'pending';
      const isCurrent =
        (bossDuel.phase === 'listen' || bossDuel.phase === 'repeat') &&
        bossDuel.activeStepIndex === i;
      const sx = startX + i * (slotW + gap);
      const scaleBump = isCurrent ? 1 + (bossDuel.phase === 'listen' ? this.bossDuelPulse * 0.14 : pulse * 0.08) : 1;

      ctx.save();
      ctx.translate(sx + slotW / 2, slotY + slotH / 2);
      ctx.scale(scaleBump, scaleBump);

      ctx.fillStyle =
        result === 'hit'
          ? '#22c55e'
          : result === 'miss'
            ? '#f43f5e'
            : meta.color;
      ctx.globalAlpha =
        bossDuel.phase === 'listen' && bossDuel.activeStepIndex !== -1 && i > bossDuel.activeStepIndex
          ? 0.42
          : 1;
      this.roundRect(-slotW / 2, -slotH / 2, slotW, slotH, 10);
      ctx.fill();

      ctx.lineWidth = isCurrent ? 3.5 : 2;
      ctx.strokeStyle = isCurrent ? '#ffffff' : meta.dark;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 12px 'Fredoka', 'Jua', 'Noto Sans KR', sans-serif`;
      ctx.strokeStyle = 'rgba(20, 12, 7, 0.55)';
      ctx.lineWidth = 3;
      const labelText =
        result === 'hit'
          ? '✓ OK'
          : result === 'miss'
            ? '✕ MISS'
            : `${meta.key}/${meta.shortKo}`;
      ctx.strokeText(labelText, 0, 1);
      ctx.fillText(labelText, 0, 1);

      ctx.restore();
    }

    ctx.restore();
  }

  private drawOverlays(isFever: boolean, beatPhase: number): void {
    const ctx = this.ctx;
    if (isFever) {
      const pulse = Math.pow(1 - Math.min(1, beatPhase * 2.5), 2);
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${(0.35 + pulse * 0.4).toFixed(3)})`;
      ctx.lineWidth = 10 + pulse * 6;
      ctx.strokeRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    if (this.screenFlashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillStyle = this.screenFlashColor;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    if (this.damageVignetteAlpha > 0.01) {
      ctx.save();
      const grad = ctx.createRadialGradient(
        this.width / 2,
        this.height / 2,
        this.width * 0.25,
        this.width / 2,
        this.height / 2,
        this.height * 0.65,
      );
      grad.addColorStop(0, 'rgba(244, 63, 94, 0)');
      grad.addColorStop(1, `rgba(225, 29, 72, ${this.damageVignetteAlpha.toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    shape: ParticleEntity['shape'],
    speed: number,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const pt = this.particlePool.acquire();
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.85);
      pt.active = true;
      pt.x = x;
      pt.y = y;
      pt.vx = Math.cos(angle) * spd;
      pt.vy = Math.sin(angle) * spd - 0.04;
      pt.size = 3 + Math.random() * 4.5;
      pt.color = i % 3 === 0 ? '#fef9c3' : color;
      pt.life = 0;
      pt.maxLife = 0.28 + Math.random() * 0.26;
      pt.gravity = 0.36;
      pt.shape = shape;
    }
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    strokeColor: string,
    scale: number,
    maxLife: number,
  ): void {
    const ft = this.textPool.acquire();
    ft.active = true;
    ft.x = Math.max(0.12, Math.min(0.88, x));
    ft.y = Math.max(0.08, Math.min(0.88, y));
    ft.vy = -0.14;
    ft.text = text;
    ft.color = color;
    ft.strokeColor = strokeColor;
    ft.scale = scale;
    ft.life = 0;
    ft.maxLife = maxLife;
  }

  private drawFourPointStar(cx: number, cy: number, outerR: number, innerR: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / 4;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx;
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}
