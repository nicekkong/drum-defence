import { describe, expect, it } from 'vitest';
import {
  BASE_BPM,
  CRASH_GAUGE_MAX,
  FEVER_TRIGGER_COMBO,
  GREAT_WINDOW_MS,
  PERFECT_WINDOW_MS,
} from '../../data/balance';
import { BattleSimulation } from '../BattleSimulation';
import { ObjectPool } from '../ObjectPool';
import { getBeatIntervalSec, getBeatPhase, judgeBeatInput } from '../RhythmJudge';
import type { JudgmentResult } from '../types';

function makeJudgment(grade: JudgmentResult['grade'], deltaMs = 0): JudgmentResult {
  const multiplierMap: Record<JudgmentResult['grade'], number> = {
    PERFECT: 2.0,
    GREAT: 1.45,
    GOOD: 1.0,
    OFF_BEAT: 0.45,
  };
  return {
    grade,
    beatIndex: 0,
    deltaMs,
    multiplier: multiplierMap[grade],
    timingHint: deltaMs < 0 ? 'EARLY' : deltaMs > 0 ? 'LATE' : 'ON_TIME',
  };
}

describe('ObjectPool', () => {
  it('재사용 시 capacity가 불필요하게 늘어나지 않고 reset이 수행된다', () => {
    const pool = new ObjectPool(
      () => ({ value: 0 }),
      (item) => {
        item.value = 0;
      },
      2,
    );

    const a = pool.acquire();
    a.value = 42;
    const b = pool.acquire();
    b.value = 99;
    expect(pool.getActiveCount()).toBe(2);

    pool.release(a);
    expect(pool.getActiveCount()).toBe(1);

    const c = pool.acquire();
    expect(c).toBe(a);
    expect(c.value).toBe(0);
    expect(pool.getCapacity()).toBe(2);
  });
});

describe('RhythmJudge', () => {
  const interval = getBeatIntervalSec(BASE_BPM);

  it('정박 및 허용 오차 내 입력을 PERFECT/GREAT/GOOD/OFF_BEAT로 판정한다', () => {
    expect(judgeBeatInput(interval * 2, 0, BASE_BPM, 0).grade).toBe('PERFECT');
    expect(judgeBeatInput(interval * 2 + (PERFECT_WINDOW_MS - 10) / 1000, 0, BASE_BPM, 0).grade).toBe(
      'PERFECT',
    );
    expect(judgeBeatInput(interval * 2 + (GREAT_WINDOW_MS - 15) / 1000, 0, BASE_BPM, 0).grade).toBe(
      'GREAT',
    );
    expect(judgeBeatInput(interval * 2 + 0.175, 0, BASE_BPM, 0).grade).toBe('GOOD');
    expect(judgeBeatInput(interval * 2.5, 0, BASE_BPM, 0).grade).toBe('OFF_BEAT');
  });

  it('입력 오프셋(inputOffsetMs) 보정을 반영한다', () => {
    const lateInputSec = interval * 3 + 0.095; // 무보정 시 GREAT
    expect(judgeBeatInput(lateInputSec, 0, BASE_BPM, 0).grade).toBe('GREAT');
    // +90ms 오프셋 보정 시 PERFECT로 보정됨
    expect(judgeBeatInput(lateInputSec, 0, BASE_BPM, 90).grade).toBe('PERFECT');
  });

  it('비트 위상(phase)은 항상 0 이상 1 미만으로 정규화된다', () => {
    const p1 = getBeatPhase(0, 0, BASE_BPM, 0);
    const p2 = getBeatPhase(interval * 0.5, 0, BASE_BPM, 0);
    const p3 = getBeatPhase(-interval * 0.25, 0, BASE_BPM, 0);
    expect(p1).toBeCloseTo(0, 5);
    expect(p2).toBeCloseTo(0.5, 5);
    expect(p3).toBeCloseTo(0.75, 5);
  });
});

describe('BattleSimulation', () => {
  const levels = { kick: 1, snare: 1, tom: 1, crash: 1 };

  it('연속 PERFECT 타격 시 콤보 누적 후 피버가 발동하고 크래시 궁극기가 작동한다', () => {
    const sim = new BattleSimulation();
    sim.startNewRun(levels);

    // 적 스폰 진행
    for (let i = 0; i < 60; i += 1) {
      sim.update(0.05);
    }
    expect(sim.getEnemies().length).toBeGreaterThan(0);

    for (let i = 0; i < FEVER_TRIGGER_COMBO; i += 1) {
      sim.triggerDrumPad('snare', makeJudgment('PERFECT'));
    }

    const stats = sim.getStats();
    expect(stats.combo).toBe(FEVER_TRIGGER_COMBO);
    expect(stats.isFever).toBe(true);
    expect(stats.crashGauge).toBe(CRASH_GAUGE_MAX);

    const result = sim.triggerDrumPad('crash', makeJudgment('PERFECT'));
    expect(result.isUltimate).toBe(true);
    expect(sim.getStats().crashGauge).toBe(0);
  });

  it('킥 타격은 전방 적에게 넉백을 부여하고 탐 타격은 연쇄 번개를 발생시킨다', () => {
    const sim = new BattleSimulation();
    sim.startNewRun(levels);

    for (let i = 0; i < 140; i += 1) {
      sim.update(0.05);
    }
    expect(sim.getEnemies().length).toBeGreaterThan(0);
    sim.consumeEvents();

    sim.triggerDrumPad('kick', makeJudgment('GREAT'));
    const kickEvents = sim.consumeEvents();
    expect(kickEvents.some((e) => e.type === 'shockwave')).toBe(true);
    expect(sim.getEnemies().some((e) => e.knockbackVelocity > 0)).toBe(true);

    sim.triggerDrumPad('tom', makeJudgment('PERFECT'));
    const tomEvents = sim.consumeEvents();
    expect(tomEvents.some((e) => e.type === 'lightning_chain')).toBe(true);
  });

  it('그루브 보상 3장은 중복 없이 반환되며 선택 시 장착 및 다음 웨이브로 진행한다', () => {
    const sim = new BattleSimulation();
    sim.startNewRun(levels, 'storm-volley', [
      'storm-volley',
      'quake-march',
      'thunder-judgment',
      'guardian-hymn',
    ]);

    const choices = sim.pickGrooveRewardChoices(3);
    expect(choices).toHaveLength(3);
    expect(new Set(choices.map((c) => `${c.kind}:${c.grooveId}`)).size).toBe(3);

    sim.applyGrooveRewardChoice(choices[0]);
    expect(sim.getCurrentWaveNumber()).toBe(2);
    const acquireCount = choices[0].kind === 'acquire' ? 2 : 1;
    expect(sim.getStats().equippedGrooves.length).toBe(acquireCount);
  });

  it('4박 그루브 최장 접미사 매칭이 점등되고 완성 시 발동 및 쿨타임이 설정된다', () => {
    const sim = new BattleSimulation();
    sim.startNewRun(levels, 'meteor-drop', ['meteor-drop']);

    for (let i = 0; i < 60; i += 1) {
      sim.update(0.05);
    }
    sim.consumeEvents();

    // meteor-drop 패턴: kick -> kick -> tom -> crash
    sim.triggerDrumPad('kick', makeJudgment('PERFECT'));
    expect(sim.getStats().equippedGrooves[0].matchedSteps).toBe(1);

    sim.triggerDrumPad('kick', makeJudgment('GREAT'));
    expect(sim.getStats().equippedGrooves[0].matchedSteps).toBe(2);

    sim.triggerDrumPad('tom', makeJudgment('GOOD'));
    expect(sim.getStats().equippedGrooves[0].matchedSteps).toBe(3);

    sim.triggerDrumPad('crash', makeJudgment('PERFECT'));
    const events = sim.consumeEvents();
    expect(events.some((e) => e.type === 'groove_triggered' && e.grooveId === 'meteor-drop')).toBe(true);
    expect(events.some((e) => e.type === 'meteor_strike')).toBe(true);

    const slot = sim.getStats().equippedGrooves[0];
    expect(slot.matchedSteps).toBe(0);
    expect(slot.cooldownRemainingSec).toBeGreaterThan(0);
  });

  it('수호의 성가(guardian-hymn)는 보호막을 부여하고 성벽 피해를 먼저 흡수한다', () => {
    const sim = new BattleSimulation();
    sim.startNewRun(levels, 'guardian-hymn', ['guardian-hymn']);

    // guardian-hymn 패턴: tom -> snare -> tom -> snare
    sim.triggerDrumPad('tom', makeJudgment('PERFECT'));
    sim.triggerDrumPad('snare', makeJudgment('PERFECT'));
    sim.triggerDrumPad('tom', makeJudgment('PERFECT'));
    sim.triggerDrumPad('snare', makeJudgment('PERFECT'));

    expect(sim.getStats().castleShield).toBeGreaterThanOrEqual(120);

    // 웨이브 2 오크 워로드 듀얼을 실패시켜 성벽 피해(48)를 보호막이 전량 흡수하는지 검증
    const shieldBefore = sim.getStats().castleShield;
    const hpBefore = sim.getStats().castleHp;
    sim.startWave(2);
    for (let i = 0; i < 600; i += 1) {
      sim.update(0.05);
      if (sim.getStats().bossDuel.phase === 'repeat') break;
    }
    expect(sim.getStats().bossDuel.phase).toBe('repeat');
    const pattern = sim.getStats().bossDuel.pattern;
    for (const _note of pattern) {
      sim.triggerDrumPad('crash', makeJudgment('OFF_BEAT'));
    }
    const events = sim.consumeEvents();
    const hitEvent = events.find((e) => e.type === 'castle_hit');
    expect(hitEvent).toBeDefined();
    if (hitEvent && hitEvent.type === 'castle_hit') {
      expect(hitEvent.absorbedByShield).toBe(48);
    }
    expect(sim.getStats().castleShield).toBe(shieldBefore - 48);
    expect(sim.getStats().castleHp).toBe(hpBefore);
  });

  it('보스 Call & Response 듀얼에서 4박을 모두 정박으로 따라 치면 대성공 카운터와 스턴이 발동한다', () => {
    const sim = new BattleSimulation();
    sim.startNewRun(levels, 'storm-volley', ['storm-volley']);
    sim.startWave(2); // orc_warlord 등장

    let promptCount = 0;
    for (let i = 0; i < 600; i += 1) {
      sim.update(0.05);
      const events = sim.consumeEvents();
      promptCount += events.filter((e) => e.type === 'duel_note_prompt').length;
      if (sim.getStats().bossDuel.phase === 'repeat') break;
    }

    expect(promptCount).toBe(4);
    const duel = sim.getStats().bossDuel;
    expect(duel.phase).toBe('repeat');
    expect(duel.pattern).toHaveLength(4);

    const bossBefore = sim.getEnemies().find((e) => e.isBoss);
    expect(bossBefore).toBeDefined();
    const hpBefore = bossBefore!.hp;

    for (const expectedDrum of duel.pattern) {
      sim.triggerDrumPad(expectedDrum, makeJudgment('PERFECT'));
    }

    const events = sim.consumeEvents();
    const resolved = events.find((e) => e.type === 'duel_resolved');
    expect(resolved).toBeDefined();
    if (resolved && resolved.type === 'duel_resolved') {
      expect(resolved.success).toBe(true);
      expect(resolved.perfectAll).toBe(true);
      expect(resolved.damage).toBeGreaterThan(0);
    }

    const bossAfter = sim.getEnemies().find((e) => e.isBoss);
    if (bossAfter) {
      expect(bossAfter.stunTimer).toBeGreaterThan(0);
      expect(bossAfter.hp).toBeLessThan(hpBefore);
    }
  });
});
