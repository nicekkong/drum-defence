import type {
  DrumId,
  EquippedGrooveState,
  GameScreen,
  GrooveId,
  GrooveRewardChoice,
  RunStats,
  SaveData,
} from '../core/types';
import {
  AUDIO_OFFSET_MAX_MS,
  AUDIO_OFFSET_MIN_MS,
  CRASH_GAUGE_MAX,
  FEVER_DURATION_SEC,
} from '../data/balance';
import {
  DRUM_DEFINITIONS,
  DRUM_ORDER,
  getDrumBaseDamage,
  getDrumUpgradeCost,
} from '../data/drums';
import { GROOVE_DEFINITIONS, GROOVE_ORDER, MAX_EQUIPPED_GROOVES } from '../data/grooves';

export interface UICallbacks {
  onStartBattle: () => void;
  onUpgradeDrum: (drumId: DrumId) => void;
  onUnlockGroove: (grooveId: GrooveId) => void;
  onSelectStarterGroove: (grooveId: GrooveId) => void;
  onDrumInput: (drumId: DrumId) => void;
  onSelectGrooveReward: (choice: GrooveRewardChoice) => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onReturnLobby: () => void;
  onResetSave: () => void;
  onChangeVolume: (volume: number) => void;
  onToggleBgm: () => void;
  onChangeOffset: (offsetMs: number) => void;
}

const DRUM_ICONS_SVG: Record<DrumId, string> = {
  kick: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="16" cy="16" r="10" fill="#fde68a"/><circle cx="16" cy="16" r="5" fill="#d97706"/><path d="M4 16h3M25 16h3M16 4v3M16 25v3"/></svg>`,
  snare: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><ellipse cx="16" cy="20" rx="10" ry="4.5" fill="#fecdd3"/><path d="M6 20v-4c0 2.5 4.5 4.5 10 4.5s10-2 10-4.5v4"/><path d="M7 7l10 9M25 7L15 16"/></svg>`,
  tom: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"><path d="M18 3L7 17h8l-2 12 12-15h-8l1-11z" fill="#7dd3fc"/></svg>`,
  crash: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M16 4l2.8 7.5L27 12l-6.3 5 2 8L16 20.5 9.3 25l2-8L5 12l8.2-.5L16 4z" fill="#fde047"/></svg>`,
};

const GROOVE_ICONS_SVG: Record<GrooveId, string> = {
  'storm-volley': `<svg viewBox="0 0 24 24" fill="none"><path d="M4 8c4-3 12-3 16 0-3 1.5-10 1.5-14 3.5 3.5 1 9 1 12 2.5-3 2-8 2-11 4" stroke="#fda4af" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18" cy="18" r="2.2" fill="#fde047"/></svg>`,
  'quake-march': `<svg viewBox="0 0 24 24" fill="none"><path d="M3 19l5-11 4 6 4-8 5 13H3z" fill="#f59e0b" stroke="#fef3c7" stroke-width="1.6" stroke-linejoin="round"/><path d="M2 20h20" stroke="#fde68a" stroke-width="2" stroke-linecap="round"/></svg>`,
  'thunder-judgment': `<svg viewBox="0 0 24 24" fill="none"><path d="M14 2L5 13h6l-1 9 9-11h-6l1-9z" fill="#38bdf8" stroke="#f0f9ff" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  'guardian-hymn': `<svg viewBox="0 0 24 24" fill="none"><path d="M12 3l8 3v6c0 4.8-3.4 8-8 9-4.6-1-8-4.2-8-9V6l8-3z" fill="#22c55e" stroke="#dcfce7" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 8v8M8.5 12h7" stroke="#fefce8" stroke-width="2" stroke-linecap="round"/></svg>`,
  'meteor-drop': `<svg viewBox="0 0 24 24" fill="none"><path d="M20 4L10 14" stroke="#fdba74" stroke-width="2.8" stroke-linecap="round"/><path d="M16 4l-4 4" stroke="#fef08a" stroke-width="2" stroke-linecap="round"/><circle cx="9.5" cy="14.5" r="5" fill="#ea580c" stroke="#fef08a" stroke-width="1.8"/></svg>`,
  'chrono-freeze': `<svg viewBox="0 0 24 24" fill="none"><path d="M12 3v18M3 12h18M5.8 5.8l12.4 12.4M18.2 5.8L5.8 18.2" stroke="#bae6fd" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="12" r="2.6" fill="#38bdf8" stroke="#ffffff" stroke-width="1.2"/></svg>`,
  'golden-encore': `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" fill="#eab308" stroke="#fef9c3" stroke-width="1.8"/><path d="M12 7.2l1.5 3.1 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.5L12 7.2z" fill="#fefce8"/></svg>`,
  'supernova-fill': `<svg viewBox="0 0 24 24" fill="none"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" fill="#facc15" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/><circle cx="18.5" cy="5.5" r="1.6" fill="#7dd3fc"/></svg>`,
};

const ENCORE_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none"><path d="M3 17l2-9 4.5 4L12 6l2.5 6L19 8l2 9H3z" fill="#facc15" stroke="#fefce8" stroke-width="1.6" stroke-linejoin="round"/><rect x="4" y="18" width="16" height="2.6" rx="1.3" fill="#f59e0b"/></svg>`;

function renderGrooveIconBadge(
  grooveId: GrooveId,
  size: 'xs' | 'sm' | 'lg',
  isEncore = false,
): string {
  const accent = isEncore ? '#facc15' : GROOVE_DEFINITIONS[grooveId].colorHex;
  const svg = isEncore ? ENCORE_ICON_SVG : GROOVE_ICONS_SVG[grooveId];
  return `<span class="groove-icon-badge groove-icon-badge--${size}" style="--badge-accent:${accent}" aria-hidden="true">${svg}</span>`;
}

const DRUM_SHORT_KO: Record<DrumId, string> = {
  kick: '킥',
  snare: '스네어',
  tom: '탐',
  crash: '크래시',
};

const REWARD_KIND_LABELS: Record<GrooveRewardChoice['kind'], string> = {
  acquire: '신규 악보',
  upgrade: '강화',
  replace: '교체',
  'encore-bonus': '앙코르',
};

function renderPatternDotsHtml(
  pattern: readonly [DrumId, DrumId, DrumId, DrumId],
  matchedSteps = 0,
  showGuide = false,
): string {
  return pattern
    .map((drumId, idx) => {
      const def = DRUM_DEFINITIONS[drumId];
      const isLit = showGuide && idx < matchedSteps;
      const isNext = showGuide && matchedSteps > 0 && idx === matchedSteps;
      const cls = isLit ? 'pattern-dot lit' : isNext ? 'pattern-dot next' : 'pattern-dot';
      return `<span class="${cls}" data-drum="${drumId}" title="${def.nameKo} (${def.keyLabel})" style="--dot-color:${def.colorHex}"></span>`;
    })
    .join('');
}

export class AppUI {
  readonly canvas: HTMLCanvasElement;

  private readonly screenLobby: HTMLElement;
  private readonly screenPlaying: HTMLElement;
  private readonly modalSkill: HTMLElement;
  private readonly modalSettings: HTMLElement;
  private readonly modalGameOver: HTMLElement;

  private readonly lobbyGoldEl: HTMLElement;
  private readonly lobbyBestWaveEl: HTMLElement;
  private readonly lobbyBestScoreEl: HTMLElement;
  private readonly tabDrumsBtn: HTMLButtonElement;
  private readonly tabGroovesBtn: HTMLButtonElement;
  private readonly lobbyHintEl: HTMLElement;
  private readonly upgradeGridEl: HTMLElement;
  private readonly grooveCodexGridEl: HTMLElement;

  private readonly hudHpTextEl: HTMLElement;
  private readonly hudShieldBadgeEl: HTMLElement;
  private readonly hudHpFillEl: HTMLElement;
  private readonly hudWaveTextEl: HTMLElement;
  private readonly hudBpmTextEl: HTMLElement;
  private readonly hudWaveFillEl: HTMLElement;
  private readonly hudGoldEl: HTMLElement;
  private readonly hudScoreEl: HTMLElement;
  private readonly hudComboEl: HTMLElement;
  private readonly hudFeverFillEl: HTMLElement;
  private readonly bossBannerEl: HTMLElement;
  private readonly bossNameEl: HTMLElement;
  private readonly bossHpFillEl: HTMLElement;

  private readonly grooveSlotEls: HTMLElement[];
  private readonly grooveSlotSignatures: string[] = ['', '', '', ''];

  private readonly skillCardListEl: HTMLElement;
  private readonly sliderVolumeEl: HTMLInputElement;
  private readonly labelVolumeEl: HTMLElement;
  private readonly btnToggleBgmEl: HTMLButtonElement;
  private readonly sliderOffsetEl: HTMLInputElement;
  private readonly labelOffsetEl: HTMLElement;
  private readonly btnSettingsLobbyEl: HTMLButtonElement;
  private readonly btnSettingsResumeEl: HTMLButtonElement;
  private readonly btnResetSaveEl: HTMLButtonElement;

  private readonly resultTitleEl: HTMLElement;
  private readonly resultWaveEl: HTMLElement;
  private readonly resultKillsEl: HTMLElement;
  private readonly resultComboEl: HTMLElement;
  private readonly resultPerfectEl: HTMLElement;
  private readonly resultGoldEl: HTMLElement;

  private readonly padButtons: Record<DrumId, HTMLButtonElement>;
  private readonly crashChargeEl: HTMLElement;
  private readonly crashSubEl: HTMLElement;

  private currentScreen: GameScreen = 'lobby';
  private activeLobbyTab: 'drums' | 'grooves' = 'drums';
  private padReleaseTimers: Partial<Record<DrumId, number>> = {};
  private resetConfirmArmed = false;
  private resetConfirmTimer: number | null = null;

  constructor(
    root: HTMLElement,
    private readonly callbacks: UICallbacks,
  ) {
    root.innerHTML = `
      <main class="game-shell" id="game-shell">
        <!-- 로비 화면 -->
        <section class="screen lobby-screen" id="screen-lobby" aria-label="메인 로비">
          <div class="lobby-topbar">
            <div class="stat-cluster">
              <div class="resource-chip" aria-label="보유 골드">
                <span>🪙</span>
                <span class="resource-chip__value" id="lobby-gold">0</span>
              </div>
              <div class="resource-chip" aria-label="최고 웨이브">
                <span>🛡️ W</span>
                <span class="resource-chip__value" id="lobby-best-wave">1</span>
              </div>
              <div class="resource-chip" aria-label="최고 점수">
                <span>🏆</span>
                <span class="resource-chip__value" id="lobby-best-score">0</span>
              </div>
            </div>
            <button type="button" class="btn-bevel btn-wood btn-icon" id="btn-open-settings" aria-label="설정 열기">
              ⚙️
            </button>
          </div>

          <div class="lobby-hero">
            <div class="lobby-tower-wrap">
              <img class="lobby-tower-img" src="./assets/sprites/drum-tower.webp" alt="드럼 가디언 타워" />
            </div>
            <h1 class="lobby-title">드럼 디펜스</h1>
            <p class="lobby-subtitle">4박 그루브 콤보로 마법을 울려 왕국 성벽을 지켜라!</p>
          </div>

          <div class="lobby-bottom-panel">
            <div class="lobby-tabs" role="tablist" aria-label="로비 메뉴">
              <button
                type="button"
                role="tab"
                aria-selected="true"
                class="lobby-tab active"
                id="tab-lobby-drums"
              >
                🥁 가디언 강화
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="false"
                class="lobby-tab"
                id="tab-lobby-grooves"
              >
                📜 악보 도감
              </button>
            </div>
            <div class="panel-heading">
              <span id="lobby-panel-hint">키보드: D(킥) · F(스네어) · J(탐) · K(크래시)</span>
            </div>
            <div class="upgrade-grid" id="upgrade-grid"></div>
            <div class="groove-codex-grid hidden" id="groove-codex-grid"></div>
            <button type="button" class="btn-bevel btn-gold btn-start-cta" id="btn-start-battle">
              ⚔️ 전투 시작
            </button>
          </div>
        </section>

        <!-- 인게임 화면 -->
        <section class="screen playing-screen hidden" id="screen-playing" aria-label="전투 화면">
          <header class="hud-bar">
            <div class="hud-row">
              <div class="hp-wrap">
                <div class="hp-label-row">
                  <span>성벽 HP</span>
                  <span class="hp-values">
                    <span class="shield-badge hidden" id="hud-shield-badge">🛡️+0</span>
                    <span id="hud-hp-text">1000 / 1000</span>
                  </span>
                </div>
                <div class="bar-track">
                  <div class="bar-fill bar-fill--hp" id="hud-hp-fill" style="width: 100%"></div>
                </div>
              </div>
              <div class="wave-badge">
                <span class="wave-badge__title" id="hud-wave-text">WAVE 1</span>
                <span class="wave-badge__bpm" id="hud-bpm-text">116 BPM</span>
              </div>
              <button type="button" class="btn-bevel btn-wood btn-icon btn-icon--sm" id="btn-hud-settings" aria-label="일시정지 및 설정">
                ⏸️
              </button>
            </div>
            <div class="hud-row">
              <div class="hud-metrics">
                <span>🪙 <strong id="hud-gold">0</strong></span>
                <span>점수 <strong id="hud-score">0</strong></span>
                <span class="combo-pill" id="hud-combo">0 COMBO</span>
              </div>
              <div class="hud-side-bars">
                <div class="bar-track" style="height: 7px;">
                  <div class="bar-fill bar-fill--wave" id="hud-wave-fill" style="width: 0%"></div>
                </div>
                <div class="bar-track" style="height: 5px;">
                  <div class="bar-fill bar-fill--fever" id="hud-fever-fill" style="width: 0%"></div>
                </div>
              </div>
            </div>
            <div class="boss-banner hidden" id="boss-banner">
              <div class="boss-banner__row">
                <span id="boss-name">보스 출현</span>
                <span>BOSS</span>
              </div>
              <div class="bar-track" style="height: 9px;">
                <div class="bar-fill bar-fill--boss" id="boss-hp-fill" style="width: 100%"></div>
              </div>
            </div>
          </header>

          <div class="battle-stage" id="battle-stage">
            <canvas id="battle-canvas"></canvas>
          </div>

          <section class="groove-deck-bar" id="groove-deck-bar" aria-label="장착된 4박 그루브 악보">
            ${Array.from(
              { length: MAX_EQUIPPED_GROOVES },
              (_, idx) => `<div class="groove-slot groove-slot--empty" id="groove-slot-${idx}"></div>`,
            ).join('')}
          </section>

          <footer class="drum-dock" aria-label="드럼 패드 컨트롤">
            <div class="drum-pad-grid">
              ${DRUM_ORDER.map((id) => {
                const def = DRUM_DEFINITIONS[id];
                return `
                  <button
                    type="button"
                    class="drum-pad drum-pad--${id}"
                    id="pad-${id}"
                    aria-label="${def.nameKo} 드럼 패드 (${def.roleKo})"
                  >
                    ${id === 'crash' ? '<div class="drum-pad__charge" id="crash-charge-fill"></div>' : ''}
                    <span class="drum-pad__key">${def.keyLabel}</span>
                    <span class="drum-pad__icon">${DRUM_ICONS_SVG[id]}</span>
                    <span class="drum-pad__label">${def.nameKo}</span>
                    <span class="drum-pad__sub" id="pad-sub-${id}">${id === 'crash' ? '25%' : def.roleKo.split(' ')[0]}</span>
                  </button>
                `;
              }).join('')}
            </div>
          </footer>
        </section>

        <!-- 웨이브 클리어 3택 그루브 악보 선택 모달 -->
        <div class="modal-backdrop hidden" id="modal-skill-select" role="dialog" aria-modal="true" aria-labelledby="skill-modal-title">
          <div class="modal-card">
            <h2 class="modal-title" id="skill-modal-title">🎉 웨이브 클리어!</h2>
            <p class="modal-desc">강화·장착할 4박 그루브 악보 1장을 선택하세요</p>
            <div class="skill-card-list" id="skill-card-list"></div>
          </div>
        </div>

        <!-- 설정 & 오디오 싱크 보정 모달 -->
        <div class="modal-backdrop hidden" id="modal-settings" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
          <div class="modal-card">
            <h2 class="modal-title" id="settings-modal-title">⚙️ 사운드 · 싱크 설정</h2>
            <div class="setting-group">
              <div class="setting-row">
                <label for="slider-volume">마스터 볼륨</label>
                <span class="setting-value" id="label-volume">75%</span>
              </div>
              <input id="slider-volume" class="setting-slider" type="range" min="0" max="100" step="5" value="75" />
            </div>
            <div class="setting-group">
              <div class="setting-row">
                <span>배경 비트 가이드음</span>
                <button type="button" class="btn-bevel btn-emerald" id="btn-toggle-bgm" style="min-height: 40px; padding: 4px 14px; font-size: 13px;">
                  ON
                </button>
              </div>
            </div>
            <div class="setting-group">
              <div class="setting-row">
                <label for="slider-audio-offset">입력 레이턴시 보정</label>
                <span class="setting-value" id="label-audio-offset">0ms</span>
              </div>
              <input
                id="slider-audio-offset"
                class="setting-slider"
                type="range"
                min="${AUDIO_OFFSET_MIN_MS}"
                max="${AUDIO_OFFSET_MAX_MS}"
                step="5"
                value="0"
              />
            </div>
            <div class="setting-group setting-group--danger">
              <div class="setting-row">
                <span>저장 데이터 초기화</span>
                <button
                  type="button"
                  class="btn-bevel btn-danger"
                  id="btn-reset-save"
                  style="min-height: 40px; padding: 4px 12px; font-size: 12px;"
                >
                  세이브 초기화
                </button>
              </div>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-bevel btn-wood" id="btn-settings-lobby">로비로</button>
              <button type="button" class="btn-bevel btn-gold" id="btn-settings-resume">계속하기</button>
            </div>
          </div>
        </div>

        <!-- 결과 모달 -->
        <div class="modal-backdrop hidden" id="modal-gameover" role="dialog" aria-modal="true" aria-labelledby="result-modal-title">
          <div class="modal-card">
            <h2 class="modal-title" id="result-modal-title">성벽 함락</h2>
            <p class="modal-desc">획득한 골드로 가디언과 그루브 악보를 해금하세요!</p>
            <div class="result-grid">
              <div class="result-stat">
                <span class="result-stat__label">도달 웨이브</span>
                <span class="result-stat__value" id="result-wave">W1</span>
              </div>
              <div class="result-stat">
                <span class="result-stat__label">몬스터 처치</span>
                <span class="result-stat__value" id="result-kills">0</span>
              </div>
              <div class="result-stat">
                <span class="result-stat__label">최대 콤보</span>
                <span class="result-stat__value" id="result-combo">0</span>
              </div>
              <div class="result-stat">
                <span class="result-stat__label">PERFECT 비율</span>
                <span class="result-stat__value" id="result-perfect">0%</span>
              </div>
            </div>
            <div class="resource-chip" style="justify-content: center;">
              <span>획득 골드</span>
              <span class="resource-chip__value" id="result-gold">+0G</span>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn-bevel btn-wood" id="btn-return-lobby">로비로</button>
              <button type="button" class="btn-bevel btn-gold" id="btn-retry-battle">다시 도전</button>
            </div>
          </div>
        </div>
      </main>
    `;

    this.canvas = this.mustGet<HTMLCanvasElement>('#battle-canvas');
    this.screenLobby = this.mustGet('#screen-lobby');
    this.screenPlaying = this.mustGet('#screen-playing');
    this.modalSkill = this.mustGet('#modal-skill-select');
    this.modalSettings = this.mustGet('#modal-settings');
    this.modalGameOver = this.mustGet('#modal-gameover');

    this.lobbyGoldEl = this.mustGet('#lobby-gold');
    this.lobbyBestWaveEl = this.mustGet('#lobby-best-wave');
    this.lobbyBestScoreEl = this.mustGet('#lobby-best-score');
    this.tabDrumsBtn = this.mustGet<HTMLButtonElement>('#tab-lobby-drums');
    this.tabGroovesBtn = this.mustGet<HTMLButtonElement>('#tab-lobby-grooves');
    this.lobbyHintEl = this.mustGet('#lobby-panel-hint');
    this.upgradeGridEl = this.mustGet('#upgrade-grid');
    this.grooveCodexGridEl = this.mustGet('#groove-codex-grid');

    this.hudHpTextEl = this.mustGet('#hud-hp-text');
    this.hudShieldBadgeEl = this.mustGet('#hud-shield-badge');
    this.hudHpFillEl = this.mustGet('#hud-hp-fill');
    this.hudWaveTextEl = this.mustGet('#hud-wave-text');
    this.hudBpmTextEl = this.mustGet('#hud-bpm-text');
    this.hudWaveFillEl = this.mustGet('#hud-wave-fill');
    this.hudGoldEl = this.mustGet('#hud-gold');
    this.hudScoreEl = this.mustGet('#hud-score');
    this.hudComboEl = this.mustGet('#hud-combo');
    this.hudFeverFillEl = this.mustGet('#hud-fever-fill');
    this.bossBannerEl = this.mustGet('#boss-banner');
    this.bossNameEl = this.mustGet('#boss-name');
    this.bossHpFillEl = this.mustGet('#boss-hp-fill');

    this.grooveSlotEls = Array.from({ length: MAX_EQUIPPED_GROOVES }, (_, idx) =>
      this.mustGet(`#groove-slot-${idx}`),
    );

    this.skillCardListEl = this.mustGet('#skill-card-list');
    this.sliderVolumeEl = this.mustGet<HTMLInputElement>('#slider-volume');
    this.labelVolumeEl = this.mustGet('#label-volume');
    this.btnToggleBgmEl = this.mustGet<HTMLButtonElement>('#btn-toggle-bgm');
    this.sliderOffsetEl = this.mustGet<HTMLInputElement>('#slider-audio-offset');
    this.labelOffsetEl = this.mustGet('#label-audio-offset');
    this.btnSettingsLobbyEl = this.mustGet<HTMLButtonElement>('#btn-settings-lobby');
    this.btnSettingsResumeEl = this.mustGet<HTMLButtonElement>('#btn-settings-resume');
    this.btnResetSaveEl = this.mustGet<HTMLButtonElement>('#btn-reset-save');

    this.resultTitleEl = this.mustGet('#result-modal-title');
    this.resultWaveEl = this.mustGet('#result-wave');
    this.resultKillsEl = this.mustGet('#result-kills');
    this.resultComboEl = this.mustGet('#result-combo');
    this.resultPerfectEl = this.mustGet('#result-perfect');
    this.resultGoldEl = this.mustGet('#result-gold');

    this.padButtons = {
      kick: this.mustGet<HTMLButtonElement>('#pad-kick'),
      snare: this.mustGet<HTMLButtonElement>('#pad-snare'),
      tom: this.mustGet<HTMLButtonElement>('#pad-tom'),
      crash: this.mustGet<HTMLButtonElement>('#pad-crash'),
    };
    this.crashChargeEl = this.mustGet('#crash-charge-fill');
    this.crashSubEl = this.mustGet('#pad-sub-crash');

    this.bindEvents();
  }

  private mustGet<T extends HTMLElement = HTMLElement>(selector: string): T {
    const el = document.querySelector<T>(selector);
    if (!el) {
      throw new Error(`UI 요소를 찾을 수 없습니다: ${selector}`);
    }
    return el;
  }

  private bindEvents(): void {
    this.mustGet('#btn-start-battle').addEventListener('click', () => this.callbacks.onStartBattle());
    this.mustGet('#btn-open-settings').addEventListener('click', () => this.callbacks.onOpenSettings());
    this.mustGet('#btn-hud-settings').addEventListener('click', () => this.callbacks.onOpenSettings());
    this.btnSettingsResumeEl.addEventListener('click', () => this.callbacks.onCloseSettings());
    this.btnSettingsLobbyEl.addEventListener('click', () => this.callbacks.onReturnLobby());
    this.mustGet('#btn-return-lobby').addEventListener('click', () => this.callbacks.onReturnLobby());
    this.mustGet('#btn-retry-battle').addEventListener('click', () => this.callbacks.onStartBattle());

    this.tabDrumsBtn.addEventListener('click', () => this.setLobbyTab('drums'));
    this.tabGroovesBtn.addEventListener('click', () => this.setLobbyTab('grooves'));

    this.sliderVolumeEl.addEventListener('input', () => {
      const value = Number(this.sliderVolumeEl.value);
      this.labelVolumeEl.textContent = `${value}%`;
      this.callbacks.onChangeVolume(value / 100);
    });

    this.btnToggleBgmEl.addEventListener('click', () => {
      this.callbacks.onToggleBgm();
    });

    this.sliderOffsetEl.addEventListener('input', () => {
      const offset = Number(this.sliderOffsetEl.value);
      this.labelOffsetEl.textContent = `${offset > 0 ? `+${offset}` : offset}ms`;
      this.callbacks.onChangeOffset(offset);
    });

    this.btnResetSaveEl.addEventListener('click', () => {
      if (!this.resetConfirmArmed) {
        this.resetConfirmArmed = true;
        this.btnResetSaveEl.classList.add('confirming');
        this.btnResetSaveEl.textContent = '한 번 더 눌러 확인';
        if (this.resetConfirmTimer !== null) {
          window.clearTimeout(this.resetConfirmTimer);
        }
        this.resetConfirmTimer = window.setTimeout(() => {
          this.disarmResetConfirm();
        }, 3200);
        return;
      }
      this.disarmResetConfirm();
      this.callbacks.onResetSave();
    });

    // 멀티터치 지연 없는 pointerdown 입력 처리
    for (const id of DRUM_ORDER) {
      const btn = this.padButtons[id];
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.pulsePadVisual(id);
        this.callbacks.onDrumInput(id);
      });
    }
  }

  private disarmResetConfirm(): void {
    this.resetConfirmArmed = false;
    if (this.resetConfirmTimer !== null) {
      window.clearTimeout(this.resetConfirmTimer);
      this.resetConfirmTimer = null;
    }
    this.btnResetSaveEl.classList.remove('confirming');
    this.btnResetSaveEl.textContent = '세이브 초기화';
  }

  private setLobbyTab(tab: 'drums' | 'grooves'): void {
    this.activeLobbyTab = tab;
    const isDrums = tab === 'drums';
    this.tabDrumsBtn.classList.toggle('active', isDrums);
    this.tabDrumsBtn.setAttribute('aria-selected', isDrums ? 'true' : 'false');
    this.tabGroovesBtn.classList.toggle('active', !isDrums);
    this.tabGroovesBtn.setAttribute('aria-selected', !isDrums ? 'true' : 'false');
    this.upgradeGridEl.classList.toggle('hidden', !isDrums);
    this.grooveCodexGridEl.classList.toggle('hidden', isDrums);
    this.lobbyHintEl.textContent = isDrums
      ? '키보드: D(킥) · F(스네어) · J(탐) · K(크래시)'
      : '골드로 악보를 해금하고 시작 4박 그루브를 장착하세요';
  }

  pulsePadVisual(drumId: DrumId): void {
    const btn = this.padButtons[drumId];
    btn.classList.add('pressed');
    const prev = this.padReleaseTimers[drumId];
    if (prev !== undefined) {
      window.clearTimeout(prev);
    }
    this.padReleaseTimers[drumId] = window.setTimeout(() => {
      btn.classList.remove('pressed');
    }, 90);
  }

  setScreen(screen: GameScreen): void {
    this.currentScreen = screen;
    const isLobby = screen === 'lobby';
    this.screenLobby.classList.toggle('hidden', !isLobby);
    this.screenPlaying.classList.toggle('hidden', isLobby);
    this.modalSkill.classList.toggle('hidden', screen !== 'skill-select');
    this.modalSettings.classList.toggle('hidden', screen !== 'paused');
    this.modalGameOver.classList.toggle('hidden', screen !== 'gameover');
    if (screen !== 'paused') {
      this.disarmResetConfirm();
    }
  }

  showSettingsFromCurrentScreen(fromLobby: boolean): void {
    this.disarmResetConfirm();
    this.modalSettings.classList.remove('hidden');
    this.btnSettingsLobbyEl.classList.toggle('hidden', fromLobby);
    this.btnSettingsResumeEl.textContent = fromLobby ? '닫기' : '계속하기';
  }

  hideSettingsModal(): void {
    this.disarmResetConfirm();
    if (this.currentScreen === 'lobby') {
      this.modalSettings.classList.add('hidden');
    }
  }

  renderLobby(save: SaveData): void {
    this.lobbyGoldEl.textContent = save.gold.toLocaleString('ko-KR');
    this.lobbyBestWaveEl.textContent = `${save.bestWave}`;
    this.lobbyBestScoreEl.textContent = save.bestScore.toLocaleString('ko-KR');

    this.upgradeGridEl.innerHTML = DRUM_ORDER.map((id) => {
      const def = DRUM_DEFINITIONS[id];
      const level = save.drumLevels[id];
      const cost = getDrumUpgradeCost(id, level);
      const dmg = getDrumBaseDamage(id, level);
      const canAfford = save.gold >= cost;
      return `
        <div class="upgrade-card">
          <div class="upgrade-card__top">
            <span class="upgrade-card__name">${def.nameKo}</span>
            <span class="upgrade-card__lv">Lv.${level}</span>
          </div>
          <span class="upgrade-card__role">${def.roleKo} · ATK ${dmg}</span>
          <button
            type="button"
            class="btn-bevel ${canAfford ? 'btn-emerald' : 'btn-wood'} upgrade-card__btn"
            id="btn-upgrade-${id}"
            data-drum-id="${id}"
            ${canAfford ? '' : 'disabled'}
          >
            강화 🪙${cost}
          </button>
        </div>
      `;
    }).join('');

    this.upgradeGridEl.querySelectorAll<HTMLButtonElement>('[data-drum-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const drumId = btn.dataset.drumId as DrumId | undefined;
        if (drumId) {
          this.callbacks.onUpgradeDrum(drumId);
        }
      });
    });

    const unlockedSet = new Set(save.unlockedGrooves);
    this.grooveCodexGridEl.innerHTML = GROOVE_ORDER.map((id) => {
      const def = GROOVE_DEFINITIONS[id];
      const isUnlocked = unlockedSet.has(id);
      const isStarter = save.starterGrooveId === id;
      const canAfford = save.gold >= def.unlockCostGold;
      const patternKeys = def.pattern.map((d) => DRUM_DEFINITIONS[d].keyLabel).join('');

      const actionBtn = isUnlocked
        ? `<button
            type="button"
            class="btn-bevel ${isStarter ? 'btn-gold groove-btn-active' : 'btn-emerald'} groove-card__btn"
            id="btn-equip-groove-${id}"
            data-equip-groove="${id}"
          >${isStarter ? '★ 시작 악보' : '시작 장착'}</button>`
        : `<button
            type="button"
            class="btn-bevel ${canAfford ? 'btn-gold' : 'btn-wood'} groove-card__btn"
            id="btn-unlock-groove-${id}"
            data-unlock-groove="${id}"
            ${canAfford ? '' : 'disabled'}
          >해금 🪙${def.unlockCostGold}</button>`;

      return `
        <div class="groove-card ${isStarter ? 'is-starter' : ''} ${isUnlocked ? '' : 'is-locked'}">
          <div class="groove-card__top">
            <span class="groove-card__title">
              ${renderGrooveIconBadge(id, 'sm')}
              <span class="groove-card__title-text">${def.nameKo}</span>
            </span>
          </div>
          <div class="groove-card__pattern-row">
            <div class="pattern-dots">${renderPatternDotsHtml(def.pattern)}</div>
            <span class="groove-card__keys">${patternKeys}</span>
          </div>
          <span class="groove-card__desc">${def.shortDescKo} · ${def.cooldownSec}s</span>
          ${actionBtn}
        </div>
      `;
    }).join('');

    this.grooveCodexGridEl
      .querySelectorAll<HTMLButtonElement>('[data-unlock-groove]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const grooveId = btn.dataset.unlockGroove as GrooveId | undefined;
          if (grooveId) {
            this.callbacks.onUnlockGroove(grooveId);
          }
        });
      });

    this.grooveCodexGridEl
      .querySelectorAll<HTMLButtonElement>('[data-equip-groove]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const grooveId = btn.dataset.equipGroove as GrooveId | undefined;
          if (grooveId) {
            this.callbacks.onSelectStarterGroove(grooveId);
          }
        });
      });

    this.setLobbyTab(this.activeLobbyTab);
  }

  syncSettings(save: SaveData): void {
    const volPct = Math.round(save.masterVolume * 100);
    this.sliderVolumeEl.value = `${volPct}`;
    this.labelVolumeEl.textContent = `${volPct}%`;
    this.btnToggleBgmEl.textContent = save.bgmEnabled ? 'ON' : 'OFF';
    this.btnToggleBgmEl.classList.toggle('btn-emerald', save.bgmEnabled);
    this.btnToggleBgmEl.classList.toggle('btn-wood', !save.bgmEnabled);
    this.sliderOffsetEl.value = `${save.inputOffsetMs}`;
    this.labelOffsetEl.textContent = `${save.inputOffsetMs > 0 ? `+${save.inputOffsetMs}` : save.inputOffsetMs}ms`;
  }

  updateHud(stats: RunStats, bpm: number): void {
    const hpPct = Math.max(0, Math.min(100, (stats.castleHp / Math.max(1, stats.castleMaxHp)) * 100));
    this.hudHpTextEl.textContent = `${stats.castleHp} / ${stats.castleMaxHp}`;
    this.hudHpFillEl.style.width = `${hpPct}%`;

    const hasShield = stats.castleShield > 0;
    this.hudShieldBadgeEl.classList.toggle('hidden', !hasShield);
    if (hasShield) {
      this.hudShieldBadgeEl.textContent = `🛡️+${stats.castleShield}`;
    }

    this.hudWaveTextEl.textContent = `WAVE ${stats.waveNumber}`;
    this.hudBpmTextEl.textContent = `${bpm} BPM`;
    this.hudWaveFillEl.style.width = `${Math.round(stats.waveProgress * 100)}%`;
    this.hudGoldEl.textContent = stats.goldEarned.toLocaleString('ko-KR');
    this.hudScoreEl.textContent = stats.score.toLocaleString('ko-KR');

    this.hudComboEl.textContent = stats.isFever ? `FEVER ×1.6` : `${stats.combo} COMBO`;
    this.hudComboEl.classList.toggle('fever', stats.isFever);

    const feverPct = stats.isFever
      ? Math.max(0, Math.min(100, (stats.feverRemainingSec / FEVER_DURATION_SEC) * 100))
      : 0;
    this.hudFeverFillEl.style.width = `${feverPct}%`;

    const crashPct = Math.max(0, Math.min(100, (stats.crashGauge / CRASH_GAUGE_MAX) * 100));
    this.crashChargeEl.style.height = `${crashPct}%`;
    const crashReady = stats.crashGauge >= CRASH_GAUGE_MAX;
    this.padButtons.crash.classList.toggle('ready', crashReady);
    this.crashSubEl.textContent = crashReady ? '발동!' : `${Math.floor(crashPct)}%`;

    this.bossBannerEl.classList.toggle('hidden', !stats.bossActive);
    if (stats.bossActive) {
      this.bossNameEl.textContent = `⚠ ${stats.bossNameKo}`;
      this.bossHpFillEl.style.width = `${Math.round(stats.bossHpRatio * 100)}%`;
    }

    this.updateGrooveDeck(stats.equippedGrooves);
  }

  updateGrooveDeck(equipped: readonly EquippedGrooveState[]): void {
    for (let i = 0; i < MAX_EQUIPPED_GROOVES; i += 1) {
      const slotEl = this.grooveSlotEls[i];
      const state = equipped[i];

      if (!state) {
        if (this.grooveSlotSignatures[i] !== 'EMPTY') {
          this.grooveSlotSignatures[i] = 'EMPTY';
          slotEl.className = 'groove-slot groove-slot--empty';
          slotEl.innerHTML = `<span class="groove-slot__empty-mark">+</span>`;
        }
        continue;
      }

      const def = GROOVE_DEFINITIONS[state.id];
      const sig = `${state.id}:${state.level}`;
      if (this.grooveSlotSignatures[i] !== sig) {
        this.grooveSlotSignatures[i] = sig;
        slotEl.className = 'groove-slot';
        slotEl.style.setProperty('--groove-color', def.colorHex);
        slotEl.innerHTML = `
          <div class="groove-slot__head">
            <span class="groove-slot__identity">
              ${renderGrooveIconBadge(state.id, 'xs')}
              <span class="groove-slot__name">${def.nameKo}</span>
            </span>
            <span class="groove-slot__lv">Lv.${state.level}</span>
          </div>
          <div class="pattern-dots groove-slot__dots">${renderPatternDotsHtml(def.pattern)}</div>
          <div class="groove-slot__cd-overlay hidden"></div>
        `;
      }

      const isOnCd = state.cooldownRemainingSec > 0.05;
      const isTriggered = state.justTriggeredTimer > 0;
      slotEl.classList.toggle('on-cooldown', isOnCd);
      slotEl.classList.toggle('triggered', isTriggered);
      slotEl.classList.toggle('matching', !isOnCd && state.matchedSteps > 0);

      const dotEls = slotEl.querySelectorAll<HTMLElement>('.pattern-dot');
      dotEls.forEach((dotEl, idx) => {
        const isLit = !isOnCd && idx < state.matchedSteps;
        const isNext = !isOnCd && state.matchedSteps > 0 && idx === state.matchedSteps;
        dotEl.classList.toggle('lit', isLit);
        dotEl.classList.toggle('next', isNext);
      });

      const cdOverlay = slotEl.querySelector<HTMLElement>('.groove-slot__cd-overlay');
      if (cdOverlay) {
        cdOverlay.classList.toggle('hidden', !isOnCd);
        if (isOnCd) {
          cdOverlay.textContent = `${state.cooldownRemainingSec.toFixed(1)}s`;
        }
      }
    }
  }

  renderSkillChoices(choices: readonly GrooveRewardChoice[]): void {
    this.skillCardListEl.innerHTML = choices
      .map((choice, idx) => {
        const patternText = choice.pattern.map((d) => DRUM_SHORT_KO[d]).join('-');
        const isEncore = choice.kind === 'encore-bonus';
        return `
          <button
            type="button"
            class="skill-card skill-card--${choice.rarity}"
            id="skill-card-${idx}"
            data-choice-idx="${idx}"
          >
            ${renderGrooveIconBadge(choice.grooveId, 'lg', isEncore)}
            <div class="skill-card__body">
              <div class="skill-card__header">
                <span class="skill-card__name">${choice.titleKo}</span>
                <span class="rarity-tag rarity-tag--${choice.rarity}">${REWARD_KIND_LABELS[choice.kind]}</span>
              </div>
              <div class="skill-card__pattern">
                <div class="pattern-dots">${renderPatternDotsHtml(choice.pattern)}</div>
                <span>${patternText}</span>
              </div>
              <span class="skill-card__text">${choice.subtitleKo}</span>
            </div>
          </button>
        `;
      })
      .join('');

    this.skillCardListEl.querySelectorAll<HTMLButtonElement>('[data-choice-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.choiceIdx);
        const choice = choices[idx];
        if (choice) {
          this.callbacks.onSelectGrooveReward(choice);
        }
      });
    });
  }

  renderGameOver(stats: RunStats): void {
    this.resultTitleEl.textContent = stats.waveNumber >= 4 ? '장렬한 방어전!' : '성벽 함락';
    this.resultWaveEl.textContent = `W${stats.waveNumber}`;
    this.resultKillsEl.textContent = `${stats.kills}`;
    this.resultComboEl.textContent = `${stats.maxCombo}`;
    const perfectRatio =
      stats.totalHits > 0 ? Math.round((stats.perfectHits / stats.totalHits) * 100) : 0;
    this.resultPerfectEl.textContent = `${perfectRatio}%`;
    this.resultGoldEl.textContent = `+${stats.goldEarned.toLocaleString('ko-KR')}G`;
  }
}
