#!/usr/bin/env python3
"""구미야 OG 이미지(1200×630 JPG) 생성 — assets/hero-gumiho.png + 다크 딥퍼플/핫핑크 배경."""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERO = os.path.join(ROOT, 'assets', 'hero-gumiho.png')
OUT = os.path.join(ROOT, 'assets', 'og-gumiya.jpg')
FONT_SANS = '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf'
FONT_SERIF = '/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf'

W, H = 1200, 630


def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


def lerp(a, b, t):
    return int(a + (b - a) * t)


def main():
    # 세로/가로 그라디언트 배경 (#200e30 → #100b18 → #07070b)
    bg = Image.new('RGB', (W, H))
    px = bg.load()
    for y in range(H):
        for x in range(W):
            t = min(1.0, (x / W) * 0.55 + (y / H) * 0.45)
            if t < 0.55:
                k = t / 0.55
                r, g, b = lerp(32, 16, k), lerp(14, 11, k), lerp(48, 24, k)
            else:
                k = (t - 0.55) / 0.45
                r, g, b = lerp(16, 7, k), lerp(11, 7, k), lerp(24, 11, k)
            px[x, y] = (r, g, b)

    # 핫핑크 글로우 (오른쪽)
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for i, rad in enumerate(range(420, 120, -30)):
        alpha = int(16 + (420 - rad) / 300 * 26)
        gd.ellipse([W - 430 - rad, 250 - rad, W - 430 + rad, 250 + rad], fill=(255, 46, 99, alpha))
    glow = glow.filter(ImageFilter.GaussianBlur(36))
    bg = Image.alpha_composite(bg.convert('RGBA'), glow)

    # 골드 글로우 (왼쪽 아래)
    glow2 = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gd2 = ImageDraw.Draw(glow2)
    gd2.ellipse([-260, H - 220, 380, H + 220], fill=(229, 184, 105, 34))
    glow2 = glow2.filter(ImageFilter.GaussianBlur(60))
    bg = Image.alpha_composite(bg, glow2)

    draw = ImageDraw.Draw(bg)

    # 동심원 문양
    for r in (238, 264, 290):
        draw.ellipse([878 - r, 270 - r, 878 + r, 270 + r], outline=(229, 184, 105, 60), width=3)

    # 히어로 일러스트 (원형 크롭)
    hero = Image.open(HERO).convert('RGBA')
    hw, hh = hero.size
    target_h = 640
    target_w = int(hw * target_h / hh)
    hero = hero.resize((target_w, target_h), Image.LANCZOS)
    mask = Image.new('L', (target_w, target_h), 0)
    md = ImageDraw.Draw(mask)
    # 원형 크롭 (중앙 기준)
    cx, cy, cr = target_w // 2, target_h // 2 - 20, 222
    md.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=255)
    # 원 밖은 페이드 처리
    hero_cut = hero.copy()
    hero_cut.putalpha(mask)
    bg.alpha_composite(hero_cut, (878 - cx, 270 - cy))

    # 원 테두리
    draw.ellipse([878 - 224, 270 - 224, 878 + 224, 270 + 224], outline=(255, 46, 99, 150), width=4)

    # 브랜드
    f_brand = font(FONT_SERIF, 44)
    f_sub = font(FONT_SANS, 24)
    f_title = font(FONT_SERIF, 76)
    f_desc = font(FONT_SANS, 26)
    f_small = font(FONT_SANS, 24)
    f_url = font(FONT_SANS, 32)

    draw.text((62, 58), '구미야', font=f_brand, fill=(255, 46, 99))
    brand_w = draw.textlength('구미야', font=f_brand)
    draw.text((62 + brand_w + 18, 74), '九尾夜 · 구미호 사주', font=f_sub, fill=(229, 184, 105))

    draw.text((60, 170), '구미호 사주', font=f_title, fill=(245, 245, 247))
    draw.text((60, 262), '만세력', font=f_title, fill=(255, 122, 156))

    draw.text((62, 392), '입춘·24절기 절입 시각 기준 사주팔자', font=f_desc, fill=(224, 220, 232))
    draw.text((62, 438), '무료 만세력 · 오행 · 대운 · 세운 · 20가지 테마 풀이', font=f_small, fill=(185, 180, 196))

    # 하단 구분선 + 워터마크
    draw.line([62, 532, 570, 532], fill=(229, 184, 105, 90), width=2)
    draw.text((62, 550), 'gumiya.kr', font=f_url, fill=(229, 184, 105))

    # 외곽 골드 프레임
    draw.rectangle([18, 18, W - 19, H - 19], outline=(229, 184, 105, 80), width=2)

    out = bg.convert('RGB')
    out.save(OUT, 'JPEG', quality=88, optimize=True, progressive=True)
    print('saved', OUT, os.path.getsize(OUT), 'bytes', out.size)


if __name__ == '__main__':
    main()
