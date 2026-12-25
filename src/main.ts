import './styles/index.css';
import { AudioClock } from './audio/AudioClock';
import { ProceduralSoundEngine } from './audio/SoundEngine';
import { BattleSimulation } from './core/BattleSimulation';
import { getBeatPhase, judgeBeatInput } from './core/RhythmJudge';
import { loadSaveData, persistSaveData, resetSaveData } from './core/StorageManager';
import type { DrumId, GameScreen, GrooveId, GrooveRewardChoice, SaveData } from './core/types';
import { CRASH_GAUGE_MAX, MIN_PAD_INTERVAL_SEC } from './data/balance';
import { DRUM_DEFINITIONS, DRUM_ORDER, getDrumUpgradeCost } from './data/drums';
import { GROOVE_DEFINITIONS } from './data/grooves';
import { loadGameAssets } from './game/AssetLoader';
import { BattleRenderer } from './game/BattleRenderer';
import { AppUI } from './ui/AppUI';

class DrumDefenceApp {
  private readonly sim = new BattleSimulation();
  private readonly audioClock = new AudioClock();
  private readonly sound = new ProceduralSoundEngine(this.audioClock);
  private readonly ui: AppUI;
  private readonly renderer: BattleRenderer;

  private save: SaveData = loadSaveData();
  private screen: GameScreen = 'lobby';
  private settingsOpenedFromLobby = false;
  private rafId: number | null = null;
  private lastFrameMs = performance.now();
  private hitStopTimer = 0;
  private elapsedVisualSec = 0;
  private lastPadTimeSec: Partial<Record<DrumId, number>> = {};

  constructor(root: HTMLElement) {
    this.ui = new AppUI(root, {
      onStartBattle: () => this.startBattle(),
      onUpgradeDrum: (drumId) => this.upgradeDrum(drumId),
      onUnlockGroove: (grooveId) => this.unlockGroove(grooveId),
      onSelectStarterGroove: (grooveId) => this.selectStarterGroove(grooveId),
      onDrumInput: (drumId) => this.handleDrumInput(drumId),
      onSelectGrooveReward: (choice) => this.handleGrooveRewardSelect(choice),
      onOpenSettings: () => this.openSettings(),
      onCloseSettings: () => this.closeSettings(),
      onReturnLobby: () => this.returnToLobby(),
      onResetSave: () => this.handleResetSave(),
      onChangeVolume: (vol) => {
        this.save.masterVolume = vol;
        this.sound.setVolume(vol);
        persistSaveData(this.save);
      },
      onToggleBgm: () => {
        this.save.bgmEnabled = !this.save.bgmEnabled;
        this.sound.setBgmEnabled(this.save.bgmEnabled);
        this.ui.syncSettings(this.save);
        persistSaveData(this.save);
      },
      onChangeOffset: (offsetMs) => {
        this.save.inputOffsetMs = offsetMs;
        persistSaveData(this.save);
      },
    });

    this.sound.setVolume(this.save.masterVolume);
    this.sound.setBgmEnabled(this.save.bgmEnabled);
    this.ui.syncSettings(this.save);
    this.ui.renderLobby(this.save);
    this.ui.setScreen('lobby');

    this.renderer = new BattleRenderer(this.ui.canvas, {
      background: null,
      drumTower: null,
      enemies: {},
    });

    void loadGameAssets().then((assets) => {
      this.renderer.setAssets(assets);
    });

    window.addEventListener('resize', () => this.renderer.resize());
    window.addEventListener('keydown', (e) => this.handleKeyDown(e));

    // 첫 사용자 상호작용 시 모바일 Web Audio 잠금 해제
    window.addEventListener(
      'pointerdown',
      () => {
        this.audioClock.unlock();
      },
      { passive: true },
    );

    this.startLoop();
  }

  private startBattle(): void {
    this.audioClock.unlock();
    this.sim.startNewRun(this.save.drumLevels, this.save.starterGrooveId, this.save.unlockedGrooves);
    this.renderer.resetEffects();
    this.hitStopTimer = 0;
    this.lastPadTimeSec = {};

    this.screen = 'playing';
    this.ui.setScreen('playing');
    this.ui.updateHud(this.sim.getStats(), this.sim.getCurrentBpm());

    // 캔버스 레이아웃이 visible로 전환된 직후 HiDPI 크기 재계산
    window.requestAnimationFrame(() => {
      this.renderer.resize();
    });

    this.audioClock.start(this.sim.getCurrentBpm(), (beatIdx, timeSec) => {
      if (this.screen === 'playing') {
        const stats = this.sim.getStats();
        this.sound.playBackingBeat(beatIdx, timeSec, {
          combo: stats.combo,
          isFever: stats.isFever,
          bossActive: stats.bossActive,
          duelPhase: stats.bossDuel.phase,
        });
      }
    });
  }

  private upgradeDrum(drumId: DrumId): void {
    const level = this.save.drumLevels[drumId];
    const cost = getDrumUpgradeCost(drumId, level);
    if (this.save.gold < cost) return;

    this.save.gold -= cost;
    this.save.drumLevels[drumId] = level + 1;
    persistSaveData(this.save);
    this.sound.playUpgrade();
    this.ui.renderLobby(this.save);
  }

  private unlockGroove(grooveId: GrooveId): void {
    if (this.save.unlockedGrooves.includes(grooveId)) return;
    const def = GROOVE_DEFINITIONS[grooveId];
    if (!def || this.save.gold < def.unlockCostGold) return;

    this.save.gold -= def.unlockCostGold;
    this.save.unlockedGrooves = [...this.save.unlockedGrooves, grooveId];
    persistSaveData(this.save);
    this.sound.playUpgrade();
    this.ui.renderLobby(this.save);
  }

  private selectStarterGroove(grooveId: GrooveId): void {
    if (!this.save.unlockedGrooves.includes(grooveId)) return;
    if (this.save.starterGrooveId === grooveId) return;

    this.save.starterGrooveId = grooveId;
    persistSaveData(this.save);
    this.sound.playUpgrade();
    this.ui.renderLobby(this.save);
  }

  private handleDrumInput(drumId: DrumId): void {
    if (this.screen !== 'playing') return;

    const nowSec = this.audioClock.getCurrentTimeSec();
    const prev = this.lastPadTimeSec[drumId] ?? -10;
    if (nowSec - prev < MIN_PAD_INTERVAL_SEC) return;
    this.lastPadTimeSec[drumId] = nowSec;

    const judgment = judgeBeatInput(
      nowSec,
      this.audioClock.getBeatAnchorSec(),
      this.audioClock.getBpm(),
      this.save.inputOffsetMs,
    );

    const { isUltimate } = this.sim.triggerDrumPad(drumId, judgment);
    this.sound.playDrum(drumId, judgment.grade, isUltimate);
    this.processSimulationEvents();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (this.screen === 'playing') {
      for (const id of DRUM_ORDER) {
        if (DRUM_DEFINITIONS[id].keyCode === e.code) {
          e.preventDefault();
          this.ui.pulsePadVisual(id);
          this.handleDrumInput(id);
          return;
        }
      }
    }
    if (e.code === 'Escape') {
      if (this.screen === 'paused') {
        this.closeSettings();
      } else if (this.screen === 'playing') {
        this.openSettings();
      }
    }
  }

  private handleGrooveRewardSelect(choice: GrooveRewardChoice): void {
    if (this.screen !== 'skill-select') return;
    this.sound.playUpgrade();
    this.sim.applyGrooveRewardChoice(choice);
    this.audioClock.setBpm(this.sim.getCurrentBpm());
    this.screen = 'playing';
    this.ui.setScreen('playing');
    this.ui.updateHud(this.sim.getStats(), this.sim.getCurrentBpm());
  }

  private openSettings(): void {
    this.ui.syncSettings(this.save);
    if (this.screen === 'lobby') {
      this.settingsOpenedFromLobby = true;
      this.ui.showSettingsFromCurrentScreen(true);
      return;
    }
    if (this.screen === 'playing') {
      this.settingsOpenedFromLobby = false;
      this.screen = 'paused';
      this.ui.setScreen('paused');
      this.ui.showSettingsFromCurrentScreen(false);
    }
  }

  private closeSettings(): void {
    if (this.settingsOpenedFromLobby) {
      this.ui.hideSettingsModal();
      this.settingsOpenedFromLobby = false;
      return;
    }
    if (this.screen === 'paused') {
      this.screen = 'playing';
      this.ui.setScreen('playing');
    }
  }

  private returnToLobby(): void {
    this.audioClock.stop();
    this.settingsOpenedFromLobby = false;
    this.screen = 'lobby';
    this.ui.hideSettingsModal();
    this.ui.renderLobby(this.save);
    this.ui.setScreen('lobby');
  }

  private handleResetSave(): void {
    this.save = resetSaveData();
    this.sound.setVolume(this.save.masterVolume);
    this.sound.setBgmEnabled(this.save.bgmEnabled);
    this.ui.syncSettings(this.save);
    this.returnToLobby();
  }

  private finalizeRun(): void {
    const stats = this.sim.getStats();
    this.save.gold += stats.goldEarned;
    if (stats.waveNumber > this.save.bestWave) {
      this.save.bestWave = stats.waveNumber;
    }
    if (stats.score > this.save.bestScore) {
      this.save.bestScore = stats.score;
    }
    persistSaveData(this.save);
    this.audioClock.stop();
    this.screen = 'gameover';
    this.ui.renderGameOver(stats);
    this.ui.setScreen('gameover');
  }

  private processSimulationEvents(): void {
    const events = this.sim.consumeEvents();
    if (events.length === 0) return;

    this.renderer.handleEvents(events);

    for (const evt of events) {
      if (evt.type === 'enemy_killed') {
        this.sound.playEnemyKill(evt.isBoss);
      } else if (evt.type === 'castle_hit') {
        this.sound.playCastleHit();
      } else if (evt.type === 'groove_triggered') {
        this.sound.playGrooveCast(GROOVE_DEFINITIONS[evt.grooveId].rarity === 'epic');
      } else if (evt.type === 'duel_note_prompt') {
        this.sound.playBossDuelPrompt(evt.drumId);
      } else if (evt.type === 'duel_resolved') {
        this.sound.playDuelResult(evt.success);
      } else if (evt.type === 'hit_stop') {
        this.hitStopTimer = Math.max(this.hitStopTimer, evt.durationSec);
      } else if (evt.type === 'wave_cleared') {
        this.sound.playWaveClear();
        const choices = this.sim.pickGrooveRewardChoices(3);
        this.ui.renderSkillChoices(choices);
        this.screen = 'skill-select';
        this.ui.setScreen('skill-select');
      } else if (evt.type === 'game_over') {
        this.finalizeRun();
      }
    }
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      const dtRaw = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;

      if (this.screen === 'playing') {
        this.elapsedVisualSec += dtRaw;

        if (this.hitStopTimer > 0) {
          this.hitStopTimer = Math.max(0, this.hitStopTimer - dtRaw);
        } else {
          this.sim.update(dtRaw);
          this.processSimulationEvents();
        }

        this.renderer.update(dtRaw);
        const stats = this.sim.getStats();
        const beatPhase = getBeatPhase(
          this.audioClock.getCurrentTimeSec(),
          this.audioClock.getBeatAnchorSec(),
          this.audioClock.getBpm(),
          this.save.inputOffsetMs,
        );

        this.renderer.render({
          enemies: this.sim.getEnemies(),
          projectilePool: this.sim.getProjectilePool(),
          beatPhase,
          isFever: stats.isFever,
          crashReady: stats.crashGauge >= CRASH_GAUGE_MAX,
          timeSec: this.elapsedVisualSec,
          bossDuel: stats.bossDuel,
        });
        this.ui.updateHud(stats, this.sim.getCurrentBpm());
      }

      this.rafId = window.requestAnimationFrame(tick);
    };

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
    }
    this.lastFrameMs = performance.now();
    this.rafId = window.requestAnimationFrame(tick);
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new DrumDefenceApp(appRoot);
}
