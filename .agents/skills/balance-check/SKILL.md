---
name: balance-check
description: Drum Defence의 BPM, 리듬 판정 윈도우, 드럼/적/웨이브/스킬 밸런스 데이터를 수정한 뒤 코어 테스트와 빌드로 안정성을 검증하는 스킬
---
# Balance Check (밸런스 및 리듬 판정 검증)

`src/data/` 또는 `src/core/`의 수치·로직을 수정한 경우 반드시 아래 절차로 회귀 검증을 수행합니다.

## 검증 절차

1. **단위 테스트 실행** (판정 윈도우, 입력 오프셋 보정, 오브젝트 풀, 드럼 스킬·피버·웨이브 진행 검증):
   ```bash
   npm test
   ```
2. **타입 체크 및 프로덕션 빌드 검증**:
   ```bash
   npm run typecheck && npm run build
   ```
3. **체크리스트**:
   - `PERFECT_WINDOW_MS < GREAT_WINDOW_MS < GOOD_WINDOW_MS` 순서가 유지되는가?
   - `OFF_BEAT` 배율이 `GOOD` 배율보다 낮아 박자 타격 보상이 명확한가?
   - Wave 1에서 첫 플레이어가 10~20초 안에 무난히 적응하고, 보스 웨이브(Wave 3, Wave 6)에서 `kick` 넉백과 `crash` 궁극기 타이밍이 유효한가?
   - 코드에 매직 넘버를 하드코딩하지 않고 `src/data/` 테이블로 분리했는가?
