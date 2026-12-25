#!/usr/bin/env python3
"""Drum Defence 게임 에셋 후처리 스크립트 (Pillow 기반).

- sprite 모드: 외곽 흰색 배경만 BFS Flood-Fill로 제거하고, 경계 안티에일리어싱 및
  자동 크롭 후 정사각형 WebP/PNG로 저장한다.
- bg 모드: 목표 해상도(기본 720x1280)에 맞춰 커버 크롭 리사이즈 후 WebP로 저장한다.
"""

from __future__ import annotations

import argparse
from collections import deque
from pathlib import Path
from PIL import Image


def is_bg_pixel(r: int, g: int, b: int, threshold: int, max_sat: int) -> bool:
    max_c = max(r, g, b)
    min_c = min(r, g, b)
    return min_c >= threshold and (max_c - min_c) <= max_sat


def remove_white_background(img: Image.Image, threshold: int = 230, max_sat: int = 28) -> Image.Image:
    rgba = img.convert("RGBA")
    width, height = rgba.size
    pixels = rgba.load()
    if pixels is None:
        return rgba

    visited = bytearray(width * height)
    bg_mask = bytearray(width * height)
    queue: deque[tuple[int, int]] = deque()

    def try_seed(x: int, y: int) -> None:
        idx = y * width + x
        if visited[idx]:
            return
        r, g, b, a = pixels[x, y]
        if a < 10 or is_bg_pixel(r, g, b, threshold, max_sat):
            visited[idx] = 1
            bg_mask[idx] = 1
            queue.append((x, y))

    for x in range(width):
        try_seed(x, 0)
        try_seed(x, height - 1)
    for y in range(height):
        try_seed(0, y)
        try_seed(width - 1, y)

    while queue:
        x, y = queue.popleft()
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < width and 0 <= ny < height:
                idx = ny * width + nx
                if not visited[idx]:
                    r, g, b, a = pixels[nx, ny]
                    if a < 10 or is_bg_pixel(r, g, b, threshold, max_sat):
                        visited[idx] = 1
                        bg_mask[idx] = 1
                        queue.append((nx, ny))

    # 배경으로 판정된 픽셀 완전 투명화
    for y in range(height):
        row = y * width
        for x in range(width):
            if bg_mask[row + x]:
                pixels[x, y] = (0, 0, 0, 0)

    # 경계 1~2px 안티에일리어싱(흰색 헤일로 완화)
    fringe_updates: list[tuple[int, int, tuple[int, int, int, int]]] = []
    for y in range(1, height - 1):
        row = y * width
        for x in range(1, width - 1):
            if bg_mask[row + x]:
                continue
            has_bg_neighbor = (
                bg_mask[row + x - 1]
                or bg_mask[row + x + 1]
                or bg_mask[row - width + x]
                or bg_mask[row + width + x]
            )
            if not has_bg_neighbor:
                continue
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            max_c = max(r, g, b)
            min_c = min(r, g, b)
            sat = max_c - min_c
            luma = (r * 299 + g * 587 + b * 114) // 1000
            if sat <= 40 and luma >= 190:
                # 밝고 무채색인 외곽 헤일로 픽셀은 투명도를 낮춰 자연스럽게 녹임
                factor = max(0.0, min(1.0, (242 - luma) / 56.0))
                new_a = int(a * factor)
                fringe_updates.append((x, y, (r, g, b, new_a)))

    for x, y, val in fringe_updates:
        pixels[x, y] = val

    return rgba


def crop_and_fit_square(img: Image.Image, size: int, padding_ratio: float = 0.06) -> Image.Image:
    alpha = img.getchannel("A")
    # 매우 옅은 잔여 알파 노이즈는 무시하고 크롭 영역 계산
    mask = alpha.point(lambda p: 255 if p > 18 else 0)
    bbox = mask.getbbox()
    if bbox is None:
        return Image.new("RGBA", (size, size), (0, 0, 0, 0))

    cropped = img.crop(bbox)
    cw, ch = cropped.size
    inner_size = max(1, int(size * (1.0 - padding_ratio * 2.0)))
    scale = min(inner_size / cw, inner_size / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    offset_x = (size - nw) // 2
    offset_y = (size - nh) // 2
    canvas.paste(resized, (offset_x, offset_y), resized)
    return canvas


def process_bg(input_path: Path, output_path: Path, width: int, height: int, quality: int) -> None:
    with Image.open(input_path) as img:
        rgb = img.convert("RGB")
        src_w, src_h = rgb.size
        target_ratio = width / height
        src_ratio = src_w / src_h

        if src_ratio > target_ratio:
            new_w = int(round(src_h * target_ratio))
            left = (src_w - new_w) // 2
            rgb = rgb.crop((left, 0, left + new_w, src_h))
        elif src_ratio < target_ratio:
            new_h = int(round(src_w / target_ratio))
            top = (src_h - new_h) // 2
            rgb = rgb.crop((0, top, src_w, top + new_h))

        resized = rgb.resize((width, height), Image.Resampling.LANCZOS)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        suffix = output_path.suffix.lower()
        if suffix == ".webp":
            resized.save(output_path, "WEBP", quality=quality, method=6)
        else:
            resized.save(output_path)


def process_sprite(
    input_path: Path,
    output_path: Path,
    size: int,
    threshold: int,
    max_sat: int,
    padding: float,
    quality: int,
) -> None:
    with Image.open(input_path) as img:
        cutout = remove_white_background(img, threshold=threshold, max_sat=max_sat)
        fitted = crop_and_fit_square(cutout, size=size, padding_ratio=padding)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        suffix = output_path.suffix.lower()
        if suffix == ".webp":
            fitted.save(output_path, "WEBP", quality=quality, alpha_quality=100, method=6)
        else:
            fitted.save(output_path)


def main() -> None:
    parser = argparse.ArgumentParser(description="Drum Defence 에셋 후처리 파이프라인")
    parser.add_argument("--mode", choices=("sprite", "bg"), required=True)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--size", type=int, default=256)
    parser.add_argument("--width", type=int, default=720)
    parser.add_argument("--height", type=int, default=1280)
    parser.add_argument("--threshold", type=int, default=230)
    parser.add_argument("--max-sat", type=int, default=28)
    parser.add_argument("--padding", type=float, default=0.06)
    parser.add_argument("--quality", type=int, default=88)
    args = parser.parse_args()

    if args.mode == "sprite":
        process_sprite(
            args.input,
            args.output,
            size=args.size,
            threshold=args.threshold,
            max_sat=args.max_sat,
            padding=args.padding,
            quality=args.quality,
        )
    else:
        process_bg(
            args.input,
            args.output,
            width=args.width,
            height=args.height,
            quality=args.quality,
        )

    size_kb = args.output.stat().st_size / 1024
    print(f"Processed [{args.mode}]: {args.output} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
