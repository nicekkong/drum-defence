---
name: asset-pipeline
description: Drum Defence 게임용 생성 이미지(원화)를 투명 배경 스프라이트 또는 9:16 최적화 배경 WebP 에셋으로 후처리하는 파이프라인 스킬
---
# Asset Pipeline (에셋 후처리 파이프라인)

`generate_image`로 생성하거나 사용자가 제공한 게임 원화 이미지를 `public/assets/` 규격의 최적화 WebP 에셋으로 변환할 때 사용합니다.

## 사용법

### 1. 캐릭터·타워·보스 스프라이트 투명화 & 규격화
네 모서리와 테두리에서 시작하는 BFS Flood-Fill로 외곽의 흰색 단색 배경만 투명화하여 캐릭터 내부의 흰색 눈·하이라이트를 보존합니다. 이후 외곽 여백을 자동 크롭하고 정사각형 캔버스 중앙에 여백(패딩)과 함께 배치해 `.webp`로 저장합니다.

```bash
python3 .agents/skills/asset-pipeline/scripts/process_sprite.py \
  --mode sprite \
  --input <원본_이미지_경로> \
  --output public/assets/sprites/<에셋명>.webp \
  --size 256
```

- 보스 등 큰 스프라이트는 `--size 320`을 권장합니다.
- 배경 허용 오차를 조정하려면 `--threshold 230` 옵션을 사용할 수 있습니다.

### 2. 전장 배경 이미지 최적화 (9:16)
비율 왜곡 없이 중앙 커버 크롭 후 리사이즈하여 `.webp`로 저장합니다.

```bash
python3 .agents/skills/asset-pipeline/scripts/process_sprite.py \
  --mode bg \
  --input <원본_배경_경로> \
  --output public/assets/ui/battlefield-bg.webp \
  --width 720 \
  --height 1280
```

## 네이밍 & 디렉터리 규칙
- 파일명은 반드시 `kebab-case`를 사용합니다.
- 캐릭터/타워/몬스터: `public/assets/sprites/`
- 배경/UI 이미지: `public/assets/ui/`
- VFX 텍스처: `public/assets/vfx/`
- 오디오 파일: `public/assets/audio/`
