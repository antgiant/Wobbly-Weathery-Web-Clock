#!/usr/bin/env python3
"""Bakes data/xmas.png from two flat-cutout models, rendered from the front: the yard-cutout nativity (tools/art/nativity_yard_cutout.glb, without
its own star: the page draws a glowing one) and the three wise men on camels (tools/art/wise_men_journeying_on_camels.glb, without its base board,
turned to walk to the left: they stand east of the nativity (a quarter turn clockwise of it) facing it), plus a boat hull drawn here to carry them at sea.
Atlas 1024 x 1024 (cells are read by js/sky/glsl-plants.js: keep the numbers in step):
  nativity (0, 0) 512 x 403    wise men (0, 409) 960 x 452    boat hull (0, 868) 960 x 110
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

# ---------------------------------------------------------------- the two models
def render_glb(name, cell_w, cell_h, art_w, skip=(), flip=False):
    """The front view of a flat-cutout model (painter's order by depth, flat colours), scaled to art_w px wide, standing on the bottom of the cell."""
    d = open(os.path.join(HERE, 'art', name), 'rb').read()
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
        if 'mesh' in nd and not any(k in nd['name'].lower() for k in skip):
            for p in j['meshes'][nd['mesh']]['primitives']:
                pos = acc(p['attributes']['POSITION']); idx = acc(p['indices'])
                ph = np.c_[pos, np.ones(len(pos))] @ M.T
                col = j['materials'][p['material']]['pbrMetallicRoughness']['baseColorFactor'][:3]
                for k in range(0, len(idx), 3):
                    v = ph[idx[k:k + 3], :3]; tris.append((v[:, 2].mean(), v, col))
        for c in nd.get('children', []): walk(c, M)
    walk(0, np.eye(4))
    allv = np.vstack([t[1] for t in tris])
    x0, x1 = allv.min(0)[0], allv.max(0)[0]
    s = min(art_w / (x1 - x0), (cell_h - 4) / allv.max(0)[1])                  # fits the width and the height
    art_w = (x1 - x0) * s
    print(name, 'art height px', allv.max(0)[1] * s)
    im = Image.new('RGBA', (cell_w * SS, cell_h * SS), (0, 0, 0, 0)); dr = ImageDraw.Draw(im)
    ox = (cell_w - art_w) / 2
    for z, v, col in sorted(tris, key=lambda t: t[0]):
        pts = [((p[0] - x0) * s * SS + ox * SS, (cell_h - 2 - p[1] * s) * SS) for p in v]
        dr.polygon(pts, fill=tuple(int(c * 255) for c in col) + (255,))
    out = downscale(im, (cell_w, cell_h))
    return out.transpose(Image.FLIP_LEFT_RIGHT) if flip else out

def nativity():
    return render_glb('nativity_yard_cutout.glb', 512, 403, 440, skip=('star',))

def wise():
    return render_glb('wise_men_journeying_on_camels.glb', 960, 452, 950, skip=('base',), flip=True)

# ---------------------------------------------------------------- a boat hull for them at sea (the same flat wood as the models)
WOOD = (99, 37, 10); WOOD_D = (60, 20, 6); GOLD = (231, 130, 19)
def poly(dr, pts, col, smooth=3):
    dr.polygon([(x * SS, y * SS) for x, y in chaikin(pts, smooth)], fill=col + (255,))
def raw(dr, pts, col):
    dr.polygon([(x * SS, y * SS) for x, y in pts], fill=col + (255,))
def line(dr, a, b, w, col):
    dr.line([(a[0] * SS, a[1] * SS), (b[0] * SS, b[1] * SS)], fill=col + (255,), width=int(w * SS))

def hull(W=960, H=110):
    im = Image.new('RGBA', (W * SS, H * SS), (0, 0, 0, 0)); dr = ImageDraw.Draw(im)
    poly(dr, [(10, 40), (70, 52), (W - 70, 52), (W - 10, 36), (W - 40, 76), (W - 120, H - 4), (120, H - 4), (40, 78)], WOOD, 2)
    raw(dr, [(50, 52), (W - 50, 52), (W - 58, 62), (58, 62)], GOLD)
    for i in range(1, 8):
        x = 120 + (W - 240) * i / 8
        line(dr, (x, 66), (x - 6, H - 10), 3, WOOD_D)
    poly(dr, [(10, 40), (2, 8), (26, 14), (46, 48)], WOOD, 1)                       # the prow rises
    poly(dr, [(W - 10, 36), (W - 4, 6), (W - 28, 12), (W - 48, 46)], WOOD, 1)       # and the stern
    return downscale(im, (W, H))

def main():
    atlas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    atlas.alpha_composite(nativity(), (0, 0))
    atlas.alpha_composite(wise(), (0, 409))
    atlas.alpha_composite(hull(), (0, 868))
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
    atlas = atlas.quantize(colors=128, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)       # flat paint: a small palette (with its transparency) keeps the file small
    atlas.save(out, optimize=True)
    print('wrote', out, os.path.getsize(out), 'bytes')

if __name__ == '__main__':
    main()
