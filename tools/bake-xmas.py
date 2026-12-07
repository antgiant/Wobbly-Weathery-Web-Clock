#!/usr/bin/env python3
"""Bakes data/xmas.png: the yard-cutout nativity (from tools/art/nativity_yard_cutout.glb, its front view, without its own star:
the page draws a glowing one) and the three wise men on camels, on land and aboard a boat, drawn here in the same flat style.
Atlas 1024 x 1024 (cells are read by js/sky/glsl-plants.js: keep the numbers in step):
  nativity  (0,   0) 512 x 403   wise men (0, 409) 800 x 308   on a boat (0, 723) 800 x 301
Run: python3 tools/bake-xmas.py   (needs Pillow and numpy)"""
import struct, json, os
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
SS = 4   # supersampling

def chaikin(pts, n=3, closed=True):
    pts = [tuple(p) for p in pts]
    for _ in range(n):
        out = []
        m = len(pts)
        for i in range(m if closed else m - 1):
            a, b = pts[i], pts[(i + 1) % m]
            out += [(0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]), (0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1])]
        pts = out
    return pts

def downscale(im, size):
    return im.convert('RGBa').resize(size, Image.LANCZOS).convert('RGBA')

# ---------------------------------------------------------------- nativity
def nativity(cell_w=512, cell_h=403, art_w=440):
    d = open(os.path.join(HERE, 'art', 'nativity_yard_cutout.glb'), 'rb').read()
    jl, _ = struct.unpack('<II', d[12:20]); j = json.loads(d[20:20 + jl]); bo = 20 + jl + 8
    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
        off = bo + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        if a['type'] == 'VEC3': return np.frombuffer(d, np.float32, a['count'] * 3, off).reshape(-1, 3)
        t = {5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
        return np.frombuffer(d, t, a['count'], off).astype(int)
    tris = []
    def walk(n, T):
        nd = j['nodes'][n]
        t = np.array(nd.get('matrix', np.eye(4).flatten().tolist())).reshape(4, 4).T
        M = T @ t
        if 'mesh' in nd and 'star' not in nd['name'].lower():
            for p in j['meshes'][nd['mesh']]['primitives']:
                pos = acc(p['attributes']['POSITION']); idx = acc(p['indices'])
                ph = np.c_[pos, np.ones(len(pos))] @ M.T
                col = j['materials'][p['material']]['pbrMetallicRoughness']['baseColorFactor'][:3]
                for k in range(0, len(idx), 3):
                    v = ph[idx[k:k + 3], :3]; tris.append((v[:, 2].mean(), v, col))
        for c in nd.get('children', []): walk(c, M)
    walk(0, np.eye(4))
    allv = np.vstack([t[1] for t in tris])
    x0, x1 = allv.min(0)[0], allv.max(0)[0]; y1 = allv.max(0)[1]
    s = art_w / (x1 - x0)
    im = Image.new('RGBA', (cell_w * SS, cell_h * SS), (0, 0, 0, 0)); dr = ImageDraw.Draw(im)
    ox = (cell_w - art_w) / 2
    for z, v, col in sorted(tris, key=lambda t: t[0]):
        pts = [((p[0] - x0) * s * SS + ox * SS, (cell_h - 2 - (p[1]) * s) * SS) for p in v]
        dr.polygon(pts, fill=tuple(int(c * 255) for c in col) + (255,))
    print('nativity art height px', (y1) * s)
    return downscale(im, (cell_w, cell_h))

# ---------------------------------------------------------------- wise men (flat cutouts in the same palette)
WOOD = (99, 37, 10); WOOD_D = (60, 20, 6); CREAM = (231, 204, 157); SKIN = (216, 115, 52); HAIR = (42, 20, 9)
GOLD = (231, 130, 19); TAN = (196, 150, 92); TAN_D = (150, 104, 58)

def poly(dr, pts, col, smooth=3):
    dr.polygon([(x * SS, y * SS) for x, y in chaikin(pts, smooth)], fill=col + (255,))
def raw(dr, pts, col):
    dr.polygon([(x * SS, y * SS) for x, y in pts], fill=col + (255,))
def circ(dr, c, r, col):
    dr.ellipse([(c[0] - r) * SS, (c[1] - r) * SS, (c[0] + r) * SS, (c[1] + r) * SS], fill=col + (255,))
def ell(dr, c, rx, ry, col):
    dr.ellipse([(c[0] - rx) * SS, (c[1] - ry) * SS, (c[0] + rx) * SS, (c[1] + ry) * SS], fill=col + (255,))
def line(dr, a, b, w, col):
    dr.line([(a[0] * SS, a[1] * SS), (b[0] * SS, b[1] * SS)], fill=col + (255,), width=int(w * SS))

def limb(dr, pts, widths, col):
    """A leg or a tail: circles stamped along a path, so the joints are round and the thickness tapers."""
    n = 60
    segs = list(zip(pts[:-1], pts[1:]))
    for i in range(n + 1):
        t = i / n * len(segs); k = min(int(t), len(segs) - 1); f = t - k
        (x0, y0), (x1, y1) = segs[k]
        w0, w1 = widths[k], widths[k + 1]
        circ(dr, (x0 + (x1 - x0) * f, y0 + (y1 - y0) * f), (w0 + (w1 - w0) * f) / 2, col)

def camel_with_king(dr, ox, oy, k):
    """One camel in profile (facing left, the way it walks) with a king riding it, drawn in a 300 x 300 box whose top-left is (ox, oy)."""
    X = lambda x: ox + x; Y = lambda y: oy + y
    P = lambda pts: [(X(x), Y(y)) for x, y in pts]
    L = lambda pts: [(X(x), Y(y)) for x, y in pts]
    st = [8, -8][k % 2]                                                      # mid-stride, a little different on each camel
    SHADE = (150, 104, 58); BELLY = (222, 184, 128); MUZ = (226, 190, 140)
    # the far legs (darker), a tail, then the body
    limb(dr, L([(124, 196), (118 + st, 238), (110 + st, 264), (108 + st, 288)]), [19, 15, 11, 11], SHADE)
    limb(dr, L([(222, 200), (230 - st, 238), (222 - st, 264), (224 - st, 288)]), [22, 15, 11, 11], SHADE)
    limb(dr, L([(266, 154), (276, 180), (278, 208), (276, 228)]), [9, 6, 5, 5], TAN_D)                  # the tail
    ell(dr, (X(276), Y(236)), 7, 13, HAIR)                                                               # its tuft
    body = [(66, 66), (84, 90), (102, 124), (118, 140), (134, 136), (150, 126), (200, 134), (224, 138), (252, 142), (268, 154), (272, 176), (264, 202), (246, 216),
            (200, 214), (150, 214), (118, 206), (108, 188), (96, 158), (80, 128), (66, 106), (50, 114)]
    poly(dr, P(body), TAN, 3)
    ell(dr, (X(152), Y(122)), 36, 34, TAN)                                                                # the hump, tall and round
    poly(dr, P([(112, 196), (150, 214), (206, 214), (240, 212), (246, 216), (200, 220), (150, 220), (116, 212)]), BELLY, 2)   # a paler underside
    poly(dr, P([(66, 66), (84, 90), (102, 124), (96, 130), (80, 106), (64, 84)]), TAN_D, 2)                # the neck's shadow side
    # the head: long, with a heavy upper lip, a dark nostril, an eye with a lid, an ear
    poly(dr, P([(12, 106), (13, 98), (22, 90), (38, 80), (52, 70), (64, 64), (72, 78), (70, 96), (60, 108), (40, 116), (22, 116)]), TAN, 2)
    poly(dr, P([(12, 106), (13, 98), (22, 92), (30, 96), (30, 110), (22, 116), (14, 114)]), MUZ, 2)       # the muzzle, paler
    circ(dr, (X(19), Y(99)), 2.4, HAIR)                                                                   # nostril
    line(dr, (X(15), Y(110)), (X(32), Y(106)), 1.6, TAN_D)                                                # the mouth
    ell(dr, (X(50), Y(81)), 5.5, 4.2, (250, 240, 220)); circ(dr, (X(49), Y(81)), 3.0, HAIR)             # the eye
    line(dr, (X(43), Y(76)), (X(57), Y(75)), 1.8, TAN_D)                                                  # its lid
    poly(dr, P([(62, 66), (66, 48), (74, 44), (76, 62), (70, 70)]), TAN, 2)                               # the ear
    poly(dr, P([(66, 62), (68, 52), (72, 50), (72, 62)]), SHADE, 1)
    # the near legs
    limb(dr, L([(146, 196), (140 - st, 238), (148 - st, 264), (146 - st, 288)]), [23, 17, 12, 12], TAN)
    limb(dr, L([(240, 202), (250 + st, 236), (240 + st, 262), (242 + st, 288)]), [26, 17, 12, 12], TAN)
    for fx in (146 - st, 242 + st, 108 + st, 224 - st):
        ell(dr, (X(fx), Y(290)), 11, 5, WOOD_D)                                                           # the pads of the feet
    # the saddle blanket over the back, in the king's colour, with a gold band and a fringe
    cloth = [(150, 40, 45), (25, 52, 140), (84, 40, 120)][k]
    poly(dr, P([(160, 118), (230, 130), (240, 196), (226, 184), (214, 198), (200, 184), (186, 198), (172, 184), (160, 198), (154, 160)]), cloth, 2)
    raw(dr, P([(158, 140), (234, 148), (235, 157), (159, 149)]), GOLD)
    # the king, riding: robe, sash, a hand on the reins, a head in profile looking ahead, a crown
    robe = [(176, 38, 52), (30, 70, 170), (106, 46, 150)][k]
    dx = 22
    R = lambda pts: P([(x + dx, y) for x, y in pts])
    poly(dr, R([(142, 124), (152, 84), (170, 64), (190, 70), (198, 104), (210, 150), (176, 156), (150, 150)]), robe, 3)
    raw(dr, R([(166, 104), (192, 108), (194, 152), (168, 152)]), CREAM)                                    # a lighter sash
    poly(dr, R([(160, 80), (170, 108), (156, 118), (142, 114), (148, 100)]), robe, 2)                        # the arm bent down
    line(dr, (X(144 + dx - 6), Y(112)), (X(24), Y(106)), 1.6, (110, 30, 30))                              # the rein back to the camel's head
    circ(dr, (X(142 + dx - 4), Y(113)), 6, SKIN)                                                          # the hand on the rein
    beard = [(235, 232, 225), HAIR, (120, 72, 30)][k]
    hair = beard if k != 1 else (70, 40, 20)
    H = lambda pts: P([(x + dx, y) for x, y in pts])
    circ(dr, (X(178 + dx), Y(46)), 15, hair)                                                              # hair, behind
    poly(dr, H([(168, 32), (180, 30), (190, 40), (190, 58), (176, 62), (164, 58), (160, 48), (162, 38)]), SKIN, 2)
    raw(dr, H([(163, 44), (154, 51), (163, 55)]), SKIN)                                                   # the nose
    poly(dr, H([(162, 54), (160, 64), (168, 76), (180, 74), (190, 62), (186, 54), (174, 58)]), beard, 2)  # the beard
    circ(dr, (X(168 + dx), Y(45)), 2.2, HAIR)                                                             # the eye
    raw(dr, H([(163, 50), (171, 49), (171, 50.5), (163, 51.5)]), beard if k != 1 else HAIR)               # a brow
    raw(dr, H([(162, 34), (162, 18), (169, 26), (177, 12), (185, 26), (193, 18), (193, 34)]), GOLD)       # the crown

def wise(boat=False, cell_w=800, cell_h=308):
    im = Image.new('RGBA', (cell_w * SS, cell_h * SS), (0, 0, 0, 0)); dr = ImageDraw.Draw(im)
    lift = 0 if not boat else 38
    sc = (cell_h - lift - 4) / 300.0
    sub = Image.new('RGBA', (300 * SS, 300 * SS), (0, 0, 0, 0))
    for k in range(3):
        sub = Image.new('RGBA', (300 * SS, 300 * SS), (0, 0, 0, 0)); sd = ImageDraw.Draw(sub)
        camel_with_king(sd, 0, 0, k)
        scaled = sub.resize((int(300 * sc * SS), int(300 * sc * SS)), Image.LANCZOS)
        x = int((22 + k * 262 - 10 * (1 - sc)) * SS) if False else int((cell_w / 3 * k + (cell_w / 3 - 300 * sc) / 2 - 20 + 20) * SS)
        im.alpha_composite(scaled, (max(0, x), int((cell_h - lift - 300 * sc - 2) * SS) + (lift) * SS * 0 + 0) if False else (max(0, x), int((cell_h - 300 * sc - lift - 2) * SS)))
    if boat:
        dr = ImageDraw.Draw(im)
        W, H = cell_w, cell_h
        hull = [(8, H - 70), (60, H - 56), (W - 60, H - 56), (W - 8, H - 76), (W - 30, H - 40), (W - 90, H - 8), (90, H - 8), (30, H - 38)]
        poly(dr, hull, WOOD, 2)
        raw(dr, [(40, H - 60), (W - 40, H - 60), (W - 46, H - 50), (46, H - 50)], GOLD)
        for i in range(1, 6):
            line(dr, (90 + (W - 180) * i / 6, H - 46), (90 + (W - 180) * i / 6 - 4, H - 12), 3, WOOD_D)
        poly(dr, [(8, H - 70), (4, H - 100), (22, H - 96), (36, H - 66)], WOOD, 1)       # the prow rises
        poly(dr, [(W - 8, H - 76), (W - 6, H - 104), (W - 24, H - 100), (W - 38, H - 70)], WOOD, 1)
    return downscale(im, (cell_w, cell_h))

def main():
    atlas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    atlas.alpha_composite(nativity(), (0, 0))
    atlas.alpha_composite(wise(False, 800, 308), (0, 409))
    atlas.alpha_composite(wise(True, 800, 301), (0, 723))
    a = np.array(atlas); solid = a[..., 3] > 0                          # let the colour of the edge run on into the clear pixels: the mip levels then do not darken the outlines
    for _ in range(24):
        grow = ~solid
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            src = np.roll(np.roll(a, dy, 0), dx, 1); ok = np.roll(np.roll(solid, dy, 0), dx, 1) & grow
            a[ok, :3] = src[ok, :3]; solid = solid | ok
            grow = ~solid
    a[..., 3] = np.array(atlas)[..., 3]
    atlas = Image.fromarray(a, 'RGBA')
    out = os.path.join(HERE, '..', 'data', 'xmas.png')
    atlas = atlas.quantize(colors=96, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)       # flat paint: a small palette (with its transparency) keeps the file small
    atlas.save(out, optimize=True)
    print('wrote', out, os.path.getsize(out), 'bytes')

if __name__ == '__main__':
    main()
