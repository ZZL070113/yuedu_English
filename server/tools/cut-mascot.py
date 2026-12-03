# -*- coding: utf-8 -*-
"""
把定稿的 Q 版吉祥物素材裁成 AI 陪伴要用的头像/表情图。
源图：物料-基础姿态-修正版.png（四姿态）、物料-表情集.png（六表情）
输出：assets/ai/*.png（透明底，正方形）
"""
import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "assets", "ai")
os.makedirs(OUT, exist_ok=True)


def largest_blob(alpha, w, h):
    """返回布尔数组：属于最大不透明连通块的像素为 True"""
    px = alpha.load()
    seen = bytearray(w * h)
    best = None
    best_n = 0
    for sy in range(h):
        for sx in range(w):
            idx = sy * w + sx
            if seen[idx] or px[sx, sy] < 40:
                continue
            stack = [(sx, sy)]
            seen[idx] = 1
            blob = [idx]
            while stack:
                x, y = stack.pop()
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        ni = ny * w + nx
                        if not seen[ni] and px[nx, ny] >= 40:
                            seen[ni] = 1
                            blob.append(ni)
                            stack.append((nx, ny))
            if len(blob) > best_n:
                best_n = len(blob)
                best = blob
    out = bytearray(w * h)
    for i in (best or []):
        out[i] = 1
    return out


def cut_transparent(src_path, box, out_name, pad=0):
    im = Image.open(src_path).convert("RGB")
    crop = im.crop(box)
    w, h = crop.size

    # 从四角做泛洪填充，只去掉与边缘连通的背景，保留肚皮/眼白等内部浅色
    work = crop.copy()
    bg = crop.getpixel((1, 1))
    for xy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        try:
            ImageDraw.floodfill(work, xy, (255, 0, 255), thresh=26)
        except Exception:
            pass

    px_w = work.load()
    alpha = Image.new("L", (w, h), 255)
    pa = alpha.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px_w[x, y]
            if r > 240 and g < 30 and b > 240:
                pa[x, y] = 0

    # 相邻素材会被裁进画面边缘，只保留最大连通块（鸟本体），碎片一律清掉
    keep = largest_blob(alpha, w, h)
    for y in range(h):
        for x in range(w):
            if not keep[y * w + x]:
                pa[x, y] = 0

    # 边缘轻微柔化，避免锯齿
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.8))

    out = crop.convert("RGBA")
    out.putalpha(alpha)

    bbox = out.getbbox()
    if bbox:
        out = out.crop(bbox)
    # 补成正方形
    w2, h2 = out.size
    side = max(w2, h2) + pad * 2
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(out, ((side - w2) // 2, (side - h2) // 2), out)
    canvas = canvas.resize((256, 256), Image.LANCZOS)
    path = os.path.join(OUT, out_name)
    canvas.save(path, optimize=True)
    print("%-22s %s" % (out_name, canvas.size), path)


def main():
    pose = os.path.join(ROOT, "物料-基础姿态-修正版.png")
    faces = os.path.join(ROOT, "物料-表情集.png")

    # 四姿态：挥手 / 点赞 / 举牌 / 抱臂（1024x1024，横向四等分，身上区域 y≈300..780）
    cut_transparent(pose, (20, 300, 322, 780), "pose-wave.png")
    cut_transparent(pose, (292, 300, 540, 780), "pose-thumb.png")
    cut_transparent(pose, (528, 300, 792, 796), "pose-card.png")
    cut_transparent(pose, (778, 300, 1020, 780), "pose-arms.png")

    # 六表情：只取头部（2 行 x 3 列）
    cut_transparent(faces, (30, 95, 350, 500), "face-happy.png")
    cut_transparent(faces, (365, 95, 685, 500), "face-wow.png")
    cut_transparent(faces, (700, 95, 1020, 500), "face-thumb.png")
    cut_transparent(faces, (30, 580, 350, 995), "face-sad.png")
    cut_transparent(faces, (365, 580, 685, 995), "face-yay.png")
    cut_transparent(faces, (700, 580, 1020, 995), "face-think.png")


if __name__ == "__main__":
    main()
