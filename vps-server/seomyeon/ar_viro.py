import cv2, numpy as np, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
W, H, VF, PITCH, YAW, CAMH = 1080, 2340, 72, 6, 180, 1.4
f = (H / 2) / math.tan(math.radians(VF / 2)); cx, cy = W / 2, H / 2
p = math.radians(PITCH)
xc, yc, zc = np.array([1, 0, 0.]), np.array([0, -math.cos(p), -math.sin(p)]), np.array([0, -math.sin(p), math.cos(p)])
cap = cv2.VideoCapture("/home/sang94082/vps/data/seomyeon/raw/v5.mp4"); cap.set(cv2.CAP_PROP_POS_MSEC, 30000); _, fr = cap.read()
u, v = np.meshgrid(np.arange(W) + .5, np.arange(H) + .5); x, y = (u - cx) / f, (v - cy) / f
d = x[..., None] * xc + y[..., None] * yc + zc
a = math.radians(YAW); dx = d[..., 0] * math.cos(a) + d[..., 2] * math.sin(a); dz = -d[..., 0] * math.sin(a) + d[..., 2] * math.cos(a)
lon, lat = np.arctan2(dx, dz), np.arcsin(d[..., 1] / np.linalg.norm(d, axis=-1))
Hh, Ww = fr.shape[:2]
img = cv2.remap(fr, ((lon / (2 * math.pi) + .5) * Ww).astype(np.float32), ((.5 - lat / math.pi) * Hh).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)
im = Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).filter(ImageFilter.UnsharpMask(2, 60, 2)).convert("RGBA")

def proj(P):
    P = np.asarray(P, float); zz = P @ zc
    return (cx + f * (P @ xc) / zz, cy + f * (P @ yc) / zz)
def ribbon(dr, pts, width, color):
    pts = np.asarray(pts, float)
    for A, B in zip(pts, pts[1:]):
        t = B - A; t /= np.linalg.norm(t); s = np.cross(t, [0, 1, 0]); s /= np.linalg.norm(s); s *= width / 2
        dr.polygon([proj(A + s), proj(B + s), proj(B - s), proj(A - s)], fill=color)
    for P in pts[1:-1]:
        q = [proj(P + width / 2 * np.array([math.cos(k), 0, math.sin(k)])) for k in np.linspace(0, 2 * math.pi, 16)]
        dr.polygon(q, fill=color)

F = lambda s, b=False: ImageFont.truetype("/tmp/malgunbd.ttf" if b else "/tmp/malgun.ttf", s)
def stroke(dr, pts, width, color):  # ViroPolyline: camera-facing ribbon, `thickness` metres wide
    pts = [np.asarray(q, float) for q in pts]
    for A, B in zip(pts, pts[1:]):
        t = B - A; m = (A + B) / 2; s_ = np.cross(t, m); s_ = s_ / np.linalg.norm(s_) * width / 2
        dr.polygon([proj(A + s_), proj(B + s_), proj(B - s_), proj(A - s_)], fill=color)
    for P in pts[1:-1]:
        r = width / 2; q = [proj(P + r * (np.cos(k) * xc + np.sin(k) * np.array([0, 1, 0]))) for k in np.linspace(0, 2 * math.pi, 14)]
        dr.polygon(q, fill=color)
FL = -CAMH
start = np.array([0, FL, 0.]); esc = np.array([-2.5, FL, 10.0]); hall = np.array([-2.5, FL + 5, 17.0])
L = 0.03
lay = Image.new("RGBA", im.size); dr = ImageDraw.Draw(lay)
stroke(dr, [start + [0, L, 0.6], esc + [0, L, 0], hall + [0, L, 0]], 0.12, (0, 163, 255, 255))
def chev(at, to):
    d_ = to - at; d_[1] = 0; d_ /= np.linalg.norm(d_); side = np.array([-d_[2], 0, d_[0]]); c = at + d_ + [0, 2 * L, 0]
    return [c - .2 * d_ + .4 * side, c + .4 * d_, c - .2 * d_ - .4 * side]
stroke(dr, chev(start, esc), 0.10, (255, 212, 0, 255))
stroke(dr, chev(esc, hall), 0.10, (255, 212, 0, 255))
im = Image.alpha_composite(im, lay); dr = ImageDraw.Draw(im)
def label(P, text, color):  # ViroText 2.5 x 0.6 box at scale 0.5 -> 1.25 m wide, billboard, black outline
    x0_, y_ = proj(P); x1_, _ = proj(P + xc * 1.25); px = x1_ - x0_
    fs_ = F(max(12, int(px * 0.075)), True); words, lines, cur = text.split(" "), [], ""
    for w_ in words:
        if dr.textlength((cur + " " + w_).strip(), font=fs_) > px: lines.append(cur); cur = w_
        else: cur = (cur + " " + w_).strip()
    lines.append(cur)
    for k, ln in enumerate(lines):
        w_ = dr.textlength(ln, font=fs_); dr.text((x0_ - w_ / 2, y_ + k * fs_.size * 1.25 - len(lines) * fs_.size * .6), ln, font=fs_, fill=color, stroke_width=max(2, fs_.size // 9), stroke_fill="black")
label(esc + [0, 1.6, 0], "에스컬레이터를 타고 2호선 대합실 (지하 2층)까지 올라가세요", "white")
S = 2.75  # dp -> px
dr.text((60, 30), "9:41", font=F(40, True), fill="white")
dr.text((W - 130, 30), "82%", font=F(32), fill="white")
top = 130
dr.ellipse((14 * S, top, 14 * S + 44 * S, top + 44 * S), fill=(0, 0, 0, 110))
c0 = (14 * S + 22 * S, top + 22 * S); dr.line([(c0[0] + 12, c0[1] - 24), (c0[0] - 12, c0[1]), (c0[0] + 12, c0[1] + 24)], fill="white", width=9, joint="curve")
cardT = top + 55 * S; cw, ch = W * 0.92, 96 * S; x0 = (W - cw) / 2
card = Image.new("RGBA", im.size); cd = ImageDraw.Draw(card)
cd.rounded_rectangle((x0, cardT, x0 + cw, cardT + ch), radius=18 * S, fill=(44, 80, 224, 235))
im = Image.alpha_composite(im, card); dr = ImageDraw.Draw(im)
ax, ay = x0 + 16 * S + 14 * S, cardT + ch / 2
dr.line([(ax + 30, ay), (ax - 28, ay)], fill="white", width=10); dr.line([(ax - 6, ay - 22), (ax - 30, ay), (ax - 6, ay + 22)], fill="white", width=10, joint="curve")
tx = x0 + 16 * S + 28 * S + 12 * S
dr.text((tx, cardT + 13 * S), "왼쪽으로 돌아 2호선 승강장", font=F(int(18 * S), True), fill="white")
dr.text((tx, cardT + 13 * S + 24 * S), "에스컬레이터 쪽으로 가세요", font=F(int(18 * S), True), fill="white")
dr.text((tx, cardT + 13 * S + 50 * S), "10 m · 약 1분", font=F(int(13 * S)), fill=(197, 211, 255))
im.convert("RGB").save("/tmp/ar-viro.jpg", quality=90)
