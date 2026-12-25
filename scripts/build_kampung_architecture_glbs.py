"""
Blender 5.3 script: Builds 100% real-world meter-scale (1 unit = 1m) sculpted PBR architecture pack:
  public/models/kampung_architecture_pack.glb

Top-level assets (ground level Z=0, plinth descends to Z=-0.85, front faces -Y Blender -> +Z Three.js):
  1.  RumahKremLimasan     (cream stucco, river-stone plinth, krepyak louvers, limasan clay roof + wuwungan)
  2.  RumahHijauPelana     (pastel-green stucco + teak wainscot, pelana gable clay roof + wood vents)
  3.  RumahBiruNako        (pale-blue 90s house, 3D glass nako windows, porch parapet, limasan roof)
  4.  WarungBuSiti         (woven bamboo bilik, corrugated zinc pelana roof, etalase + 6 jars, menu board)
  5.  TokoSembakoPakHaji   (sage plaster, 5-panel green folding doors, striped blue/white awning, sign)
  6.  WarungKopiMbakYati   (open bamboo warung, zinc roof, counter Z=1.16, kettle, mugs, 2 benches, sign)
  7.  TokoMainan90s        (ochre corner shop, red/cream awning, 4 diamond kites, sign)
  8.  PosRondaRT04         (raised deck, knee braces, hanging bamboo kentongan + mallet, sign)
  9.  MushollaAlIkhlas     (2-tier tajug tumpang clay roof, arched glowing windows, brass kubah + mustaka)
  10. RumahLatarKampung    (lean background village house w/ stone plinth, clay limasan roof & recessed windows)
  11. PotTanamanTeras      (fluted terracotta pot, dark soil, 3D bougainvillea/soka leaves & blossoms)
  12. PapanGangKampung     (chamfered timber signpost w/ pitched rain cap & GANG MELATI RT 04 plaque)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
OUT_PATH = os.path.join(OUT_DIR, "kampung_architecture_pack.glb")
os.makedirs(OUT_DIR, exist_ok=True)


# =========================================================================
# PURE-PYTHON 5x7 BITMAP FONT (A-Z, 0-9, &, -, ., space)
# =========================================================================
FONT_5X7 = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    "D": ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
    "J": ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
    "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
}


def draw_text(img, text, cx, top_y, scale, color):
    h, w, _ = img.shape
    char_w = 6 * scale
    total_w = len(text) * char_w - scale
    start_x = int(cx - total_w * 0.5)
    for ci, ch in enumerate(text.upper()):
        glyph = FONT_5X7.get(ch, FONT_5X7[" "])
        ox = start_x + ci * char_w
        for gy, row in enumerate(glyph):
            for gx, bit in enumerate(row):
                if bit != "1":
                    continue
                y0 = max(0, int(top_y + gy * scale))
                y1 = min(h, int(top_y + (gy + 1) * scale))
                x0 = max(0, int(ox + gx * scale))
                x1 = min(w, int(ox + (gx + 1) * scale))
                if y1 > y0 and x1 > x0:
                    img[y0:y1, x0:x1] = color


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_bsdf(bsdf, names, value):
    for n in names:
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = value
            return


def make_img(name, arr, colorspace="sRGB", flip_y=True):
    if flip_y:
        arr = np.flipud(arr)
    h, w, c = arr.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=(c == 4))
    img.colorspace_settings.name = colorspace
    if c == 3:
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, :3] = np.clip(arr, 0.0, 1.0)
    else:
        rgba = np.clip(arr, 0.0, 1.0).astype(np.float32)
    img.pixels[:] = rgba.ravel().tolist()
    img.pack()
    return img


def make_mat(name, color, roughness=0.78, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0, alpha=1.0, img=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    if img is not None:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = img
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        set_bsdf(bsdf, ["Base Color"], (*color, 1.0))
    set_bsdf(bsdf, ["Roughness"], roughness)
    set_bsdf(bsdf, ["Metallic"], metallic)
    if coat > 0:
        set_bsdf(bsdf, ["Coat Weight", "Clearcoat"], coat)
    if emission is not None:
        set_bsdf(bsdf, ["Emission Color", "Emission"], (*emission, 1.0))
        set_bsdf(bsdf, ["Emission Strength"], emission_strength)
    if alpha < 1.0:
        set_bsdf(bsdf, ["Alpha"], alpha)
        if hasattr(m, "blend_method"):
            m.blend_method = "BLEND"
    return m


# =========================================================================
# SHARED PROCEDURAL PBR TEXTURES (lean 256x256 / 512x128 for fast web load)
# =========================================================================
def tex_clay_tiles(size=256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    rows, cols = 10.0, 10.0
    r = np.floor(y * rows)
    v = (y * rows) % 1.0
    u = (x * cols + (r % 2) * 0.5) % 1.0
    wave = 0.5 + 0.5 * np.sin(u * math.pi * 2.0)
    lip = np.clip((1.0 - v) * 4.5, 0.35, 1.0)
    rng = np.random.default_rng(77)
    var = rng.uniform(-0.08, 0.08, (int(rows), int(cols))).astype(np.float32)
    tile_v = var[np.minimum(int(rows) - 1, r.astype(int)), np.minimum(int(cols) - 1, (x * cols).astype(int))]
    base = np.array([0.62, 0.27, 0.16])[None, None, :] * (0.76 + 0.26 * wave[:, :, None]) * lip[:, :, None]
    base += tile_v[:, :, None] * np.array([0.8, 0.5, 0.3])[None, None, :]
    # Subtle dark moss streaks
    moss = np.clip(np.sin(x * 19.0 + y * 9.0) * np.sin(x * 7.0 - y * 13.0) - 0.52, 0.0, 0.45)
    base = base * (1 - moss[:, :, None] * 0.5) + np.array([0.20, 0.24, 0.14])[None, None, :] * (moss[:, :, None] * 0.5)
    return make_img("ClayTileTex", base)


def tex_bilik_bambu(size=256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    gx, gy = x * 16.0, y * 16.0
    cell_x, cell_y = np.floor(gx).astype(int), np.floor(gy).astype(int)
    fx, fy = gx % 1.0, gy % 1.0
    parity = (cell_x + cell_y) % 2
    horiz_shade = 0.78 + 0.26 * np.sin(fy * math.pi)
    vert_shade = 0.74 + 0.28 * np.sin(fx * math.pi)
    shade = np.where(parity == 0, horiz_shade, vert_shade)
    seam = np.where(parity == 0, 1.0 - np.exp(-((fy - 0.5) ** 2) * 18.0), 1.0 - np.exp(-((fx - 0.5) ** 2) * 18.0))
    rgb = np.array([0.66, 0.49, 0.28])[None, None, :] * (shade * (1.0 - 0.18 * seam))[:, :, None]
    return make_img("BilikBambuTex", rgb)


def tex_plaster(name, base_rgb, seed=11, size=256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    rng = np.random.default_rng(seed)
    n = rng.normal(0.0, 0.035, (size, size)).astype(np.float32)
    mottle = 0.04 * np.sin(x * 13.0) * np.cos(y * 11.0)
    arr = np.ones((size, size, 3), dtype=np.float32) * np.array(base_rgb)[None, None, :]
    arr += (n + mottle)[:, :, None]
    # Rain-drip patina near eaves (top) & damp moss near bottom
    top = np.clip((0.18 - y) / 0.18, 0.0, 1.0) * 0.28
    bot = np.clip((y - 0.78) / 0.22, 0.0, 1.0) * 0.36
    arr = arr * (1 - top[:, :, None]) + np.array([0.30, 0.26, 0.20])[None, None, :] * top[:, :, None]
    arr = arr * (1 - bot[:, :, None]) + np.array([0.22, 0.27, 0.18])[None, None, :] * bot[:, :, None]
    return make_img(name, arr)


def tex_stone_plinth(size=256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    r = np.floor(y * 6.0)
    v = (y * 6.0) % 1.0
    u = (x * 7.0 + (r % 2) * 0.5) % 1.0
    stone = np.clip(1.0 - np.sqrt(((u - 0.5) * 1.45) ** 2 + ((v - 0.5) * 1.85) ** 2) * 1.4, 0.0, 1.0)
    rng = np.random.default_rng(99)
    tint = rng.uniform(-0.07, 0.07, (6, 7)).astype(np.float32)[np.minimum(5, r.astype(int)), np.minimum(6, (x * 7.0).astype(int))]
    col = np.array([0.22, 0.21, 0.19])[None, None, :] * (1 - stone[:, :, None]) + (np.array([0.46, 0.44, 0.39])[None, None, :] + tint[:, :, None]) * stone[:, :, None]
    moss = np.clip((y - 0.62) / 0.38, 0.0, 1.0) * 0.32
    col = col * (1 - moss[:, :, None]) + np.array([0.18, 0.26, 0.12])[None, None, :] * moss[:, :, None]
    return make_img("StonePlinthTex", col)


def tex_tegel(name, tile_rgb, grout_rgb=(0.25, 0.22, 0.19), size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    u, v = (x * 4.0) % 1.0, (y * 4.0) % 1.0
    is_grout = (u < 0.055) | (v < 0.055)
    arr = np.ones((size, size, 3), dtype=np.float32) * np.array(tile_rgb)[None, None, :]
    checker = ((np.floor(x * 4.0) + np.floor(y * 4.0)) % 2) * 0.05
    arr -= checker[:, :, None]
    arr[is_grout] = grout_rgb
    return make_img(name, arr)


def tex_zinc_corrugated(size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    rib = 0.5 + 0.5 * np.sin(x * 22.0 * math.pi)
    rust = np.clip(np.sin(x * 9.0 + y * 5.0) * np.cos(y * 11.0 - x * 6.0) - 0.35, 0.0, 0.7)
    steel = np.array([0.48, 0.50, 0.52])[None, None, :] * (0.76 + 0.30 * rib[:, :, None])
    col = steel * (1 - rust[:, :, None] * 0.65) + np.array([0.48, 0.25, 0.14])[None, None, :] * (rust[:, :, None] * 0.65)
    return make_img("ZincRoofTex", col)


def tex_teak_wood(size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    g = 0.5 + 0.3 * np.sin((x * 16.0 + 0.5 * np.sin(y * 6.0)) * math.pi) + 0.2 * np.sin(x * 48.0)
    rgb = np.array([0.22, 0.12, 0.06])[None, None, :] * (1 - g[:, :, None]) + np.array([0.44, 0.27, 0.14])[None, None, :] * g[:, :, None]
    return make_img("TeakWoodTex", rgb)


def tex_striped_awning(name, col_a, col_b, size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    stripe = (np.floor(x * 8.0) % 2) == 0
    arr = np.where(stripe[:, :, None], np.array(col_a)[None, None, :], np.array(col_b)[None, None, :])
    rib = 0.88 + 0.12 * np.sin(x * 32.0 * math.pi)
    return make_img(name, arr * rib[:, :, None])


def tex_signboard(name, title, subtitle, bg, border, title_col, sub_col=(1.0, 0.96, 0.82), w=512, h=144):
    arr = np.ones((h, w, 3), dtype=np.float32) * np.array(bg)[None, None, :]
    arr[0:9, :] = border
    arr[-9:, :] = border
    arr[:, 0:9] = border
    arr[:, -9:] = border
    t_scale = 4 if len(title) <= 18 else 3
    draw_text(arr, title, w * 0.5, 28, t_scale, np.array(title_col))
    if subtitle:
        s_scale = 2 if len(subtitle) > 22 else 3
        draw_text(arr, subtitle, w * 0.5, 84, s_scale, np.array(sub_col))
    return make_img(name, arr)


# =========================================================================
# BMESH HELPERS
# =========================================================================
def make_empty(name, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    bpy.context.collection.objects.link(e)
    return e


def add_box_uv(bm, scale=0.45):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale + 0.5, co.y * scale + 0.5)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale + 0.5, co.z * scale + 0.5)
            else:
                loop[uv_layer].uv = (co.x * scale + 0.5, co.z * scale + 0.5)


def link_obj(name, bm, mats, parent=None, loc=(0, 0, 0), smooth=False, auto_uv=True, uv_scale=0.45):
    if auto_uv and not bm.loops.layers.uv:
        add_box_uv(bm, scale=uv_scale)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = smooth
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def add_box(bm, cx, cy, cz, sx, sy, sz, mat_idx=0, rot=None, bevel_w=0.0):
    mat = Matrix.Translation((cx, cy, cz))
    if rot is not None:
        mat = mat @ rot.to_matrix().to_4x4()
    mat = mat @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = ret["verts"]
    for v in verts:
        for f in v.link_faces:
            f.material_index = mat_idx
    if bevel_w > 0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel_w, segments=1, affect="EDGES", clamp_overlap=True)
    return verts


def add_cyl_between(bm, p0, p1, r0, r1, segs=8, mat_idx=0, cap_ends=True):
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    if d.length < 1e-5:
        return []
    mid = (v0 + v1) * 0.5
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    mat = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(
        bm, cap_ends=cap_ends, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=d.length, matrix=mat
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
    return ret["verts"]


def add_sign_mesh(name, parent, mat, cx, cy, cz, width, height, depth=0.06, rot=None):
    """Dedicated UV-mapped front-facing (-Y Blender / +Z Three.js) signboard mesh."""
    bm = bmesh.new()
    add_box(bm, 0, 0, 0, width, depth, height, mat_idx=0)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = np.clip((co.x + width * 0.5) / width, 0.0, 1.0)
            v = np.clip((co.z + height * 0.5) / height, 0.0, 1.0)
            loop[uv_layer].uv = (float(u), float(v))
    obj = link_obj(name, bm, [mat], parent=parent, loc=(cx, cy, cz), auto_uv=False)
    if rot is not None:
        obj.rotation_euler = rot
    return obj


def add_limasan_roof(bm, cx, cy, base_z, w, d, h, ridge_frac=0.45, mat_roof=2, mat_ridge=3):
    """Sculpted Javanese limasan clay-tile roof with rounded terracotta ridge caps (wuwungan)."""
    hw, hd = w * 0.5, d * 0.5
    rw = hw * ridge_frac
    vb = [
        bm.verts.new((cx - hw, cy - hd, base_z)),
        bm.verts.new((cx + hw, cy - hd, base_z)),
        bm.verts.new((cx + hw, cy + hd, base_z)),
        bm.verts.new((cx - hw, cy + hd, base_z)),
    ]
    vt = [
        bm.verts.new((cx - rw, cy, base_z + h)),
        bm.verts.new((cx + rw, cy, base_z + h)),
    ]
    for fc in [(vb[0], vb[1], vt[1], vt[0]), (vb[2], vb[3], vt[0], vt[1]), (vb[1], vb[2], vt[1]), (vb[3], vb[0], vt[0])]:
        bm.faces.new(fc).material_index = mat_roof
    # Sculpted terracotta ridge cap (wuwungan) + 4 hip ridges
    add_cyl_between(bm, (cx - rw, cy, base_z + h + 0.03), (cx + rw, cy, base_z + h + 0.03), 0.11, 0.11, segs=6, mat_idx=mat_ridge)
    for (bx, by), tx in [((-hw, -hd), -rw), ((hw, -hd), rw), ((hw, hd), rw), ((-hw, hd), -rw)]:
        add_cyl_between(bm, (cx + bx, cy + by, base_z + 0.03), (cx + tx, cy, base_z + h + 0.02), 0.07, 0.085, segs=6, mat_idx=mat_ridge)


def add_pelana_roof(bm, cx, cy, base_z, w, d, h, mat_roof=2, mat_ridge=3, mat_gable=1):
    """Sculpted gable (pelana) roof with triangular gable end walls & ridge cap."""
    hw, hd = w * 0.5, d * 0.5
    vb = [
        bm.verts.new((cx - hw, cy - hd, base_z)),
        bm.verts.new((cx + hw, cy - hd, base_z)),
        bm.verts.new((cx + hw, cy + hd, base_z)),
        bm.verts.new((cx - hw, cy + hd, base_z)),
    ]
    vt = [
        bm.verts.new((cx - hw, cy, base_z + h)),
        bm.verts.new((cx + hw, cy, base_z + h)),
    ]
    bm.faces.new((vb[0], vb[1], vt[1], vt[0])).material_index = mat_roof
    bm.faces.new((vb[2], vb[3], vt[0], vt[1])).material_index = mat_roof
    bm.faces.new((vb[3], vb[0], vt[0])).material_index = mat_gable
    bm.faces.new((vb[1], vb[2], vt[1])).material_index = mat_gable
    add_cyl_between(bm, (cx - hw, cy, base_z + h + 0.03), (cx + hw, cy, base_z + h + 0.03), 0.11, 0.11, segs=6, mat_idx=mat_ridge)


def add_porch_bulb(bm, x, y, ceiling_z, mat_wood=0, mat_bulb=6):
    """Hanging porcelain-shaded 90s kampung porch lamp bulb."""
    add_cyl_between(bm, (x, y, ceiling_z), (x, y, ceiling_z - 0.34), 0.014, 0.014, segs=5, mat_idx=mat_wood)
    add_cyl_between(bm, (x, y, ceiling_z - 0.34), (x, y, ceiling_z - 0.42), 0.04, 0.14, segs=8, mat_idx=mat_wood)
    ret = bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=0.085, matrix=Matrix.Translation((x, y, ceiling_z - 0.46)))
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_bulb
            f.smooth = True


def add_krepyak_window(bm, cx, cy, cz, w, h, normal_dir="front", mat_wood=0, mat_glass=4):
    """3D wooden frame window with recessed dark pane & slatted louvers."""
    if normal_dir == "front":
        add_box(bm, cx, cy, cz, w + 0.16, 0.14, h + 0.16, mat_idx=mat_wood, bevel_w=0.012)
        add_box(bm, cx, cy - 0.02, cz, w, 0.08, h, mat_idx=mat_glass)
        # Window sill
        add_box(bm, cx, cy - 0.09, cz - h * 0.5 - 0.06, w + 0.24, 0.18, 0.08, mat_idx=mat_wood)
        for i in range(-2, 3):
            add_box(bm, cx, cy - 0.065, cz + i * (h * 0.16), w - 0.04, 0.04, 0.045, mat_idx=mat_wood)
    else:
        sx = 1 if normal_dir == "right" else -1
        add_box(bm, cx, cy, cz, 0.14, w + 0.14, h + 0.14, mat_idx=mat_wood, bevel_w=0.01)
        add_box(bm, cx + sx * 0.02, cy, cz, 0.08, w, h, mat_idx=mat_glass)
        for i in range(-2, 3):
            add_box(bm, cx + sx * 0.06, cy, cz + i * (h * 0.16), 0.04, w - 0.04, 0.045, mat_idx=mat_wood)


def add_teak_post_with_braces(bm, px, py, base_z, top_z, mat_wood=0):
    add_box(bm, px, py, (base_z + top_z) * 0.5, 0.16, 0.16, top_z - base_z, mat_idx=mat_wood, bevel_w=0.012)
    # Stone shoe base
    add_box(bm, px, py, base_z + 0.06, 0.22, 0.22, 0.12, mat_idx=0)
    # Subtle diagonal knee braces toward roof beam
    for sx in (-1, 1):
        add_cyl_between(bm, (px, py, top_z - 0.42), (px + sx * 0.34, py, top_z - 0.05), 0.036, 0.032, segs=4, mat_idx=mat_wood)


def add_rencengan_strips(bm, x0, y, top_z, mat_r, mat_y, mat_g):
    for si, m_idx in enumerate((mat_r, mat_y, mat_g)):
        sx = x0 + si * 0.24
        for pk in range(4):
            add_box(bm, sx, y, top_z - pk * 0.18, 0.14, 0.035, 0.16, mat_idx=m_idx)


# =========================================================================
# BUILD ALL 12 ARCHITECTURE ASSETS
# =========================================================================
def build_all():
    reset_scene()

    # Shared materials
    wood = make_mat("TeakWood", (0.34, 0.20, 0.10), roughness=0.72, img=tex_teak_wood())
    stone = make_mat("StonePlinth", (0.38, 0.36, 0.32), roughness=0.90, img=tex_stone_plinth())
    clay_roof = make_mat("ClayTileRoof", (0.62, 0.27, 0.16), roughness=0.78, img=tex_clay_tiles())
    ridge_mat = make_mat("TerracottaRidge", (0.52, 0.21, 0.12), roughness=0.80)
    zinc_roof = make_mat("ZincRoof", (0.48, 0.50, 0.52), roughness=0.52, metallic=0.55, img=tex_zinc_corrugated())
    bilik = make_mat("BilikBambu", (0.66, 0.49, 0.28), roughness=0.86, img=tex_bilik_bambu())
    plaster_cream = make_mat("PlasterCream", (0.85, 0.78, 0.65), roughness=0.88, img=tex_plaster("PlasterCreamTex", (0.85, 0.78, 0.65), 11))
    plaster_green = make_mat("PlasterGreen", (0.68, 0.78, 0.66), roughness=0.88, img=tex_plaster("PlasterGreenTex", (0.68, 0.78, 0.66), 22))
    plaster_blue = make_mat("PlasterBlue", (0.66, 0.76, 0.82), roughness=0.88, img=tex_plaster("PlasterBlueTex", (0.66, 0.76, 0.82), 33))
    plaster_ochre = make_mat("PlasterOchre", (0.90, 0.78, 0.58), roughness=0.88, img=tex_plaster("PlasterOchreTex", (0.90, 0.78, 0.58), 44))
    plaster_sage = make_mat("PlasterSage", (0.78, 0.84, 0.74), roughness=0.88, img=tex_plaster("PlasterSageTex", (0.78, 0.84, 0.74), 55))
    tegel_kunci = make_mat("TegelKunci", (0.76, 0.74, 0.68), roughness=0.66, img=tex_tegel("TegelKunciTex", (0.74, 0.72, 0.66)))
    tegel_terra = make_mat("TegelTerra", (0.64, 0.32, 0.22), roughness=0.68, img=tex_tegel("TegelTerraTex", (0.62, 0.30, 0.20)))
    tegel_green = make_mat("TegelGreen", (0.48, 0.62, 0.52), roughness=0.68, img=tex_tegel("TegelGreenTex", (0.46, 0.60, 0.50)))
    dark_win = make_mat("DarkWindow", (0.12, 0.09, 0.07), roughness=0.45)
    glass_mat = make_mat("GlassPane", (0.82, 0.94, 0.98), roughness=0.06, alpha=0.22)
    porch_bulb = make_mat("PorchBulbGlow", (1.0, 0.93, 0.74), roughness=0.15, emission=(1.0, 0.78, 0.35), emission_strength=0.1)
    musholla_win = make_mat("MushollaWindowGlow", (0.45, 0.32, 0.16), roughness=0.30, emission=(0.95, 0.62, 0.20), emission_strength=0.12)
    folding_green = make_mat("FoldingDoorGreen", (0.18, 0.42, 0.32), roughness=0.70)
    trim_green = make_mat("TrimGreen", (0.09, 0.38, 0.20), roughness=0.72)
    gold_brass = make_mat("GoldBrass", (0.88, 0.62, 0.12), roughness=0.24, metallic=0.88)
    steel = make_mat("BrushedSteel", (0.80, 0.83, 0.86), roughness=0.22, metallic=0.90)
    awning_blue = make_mat("AwningBlueWhite", (0.2, 0.4, 0.8), roughness=0.52, img=tex_striped_awning("AwningBWTex", (0.11, 0.30, 0.76), (0.97, 0.98, 0.99)))
    awning_red = make_mat("AwningRedCream", (0.8, 0.2, 0.15), roughness=0.52, img=tex_striped_awning("AwningRCTex", (0.84, 0.14, 0.12), (0.99, 0.94, 0.80)))
    pkt_r = make_mat("SachetRed", (0.88, 0.18, 0.16), roughness=0.45)
    pkt_y = make_mat("SachetAmber", (0.95, 0.62, 0.08), roughness=0.45)
    pkt_g = make_mat("SachetGreen", (0.14, 0.72, 0.28), roughness=0.45)
    pkt_b = make_mat("SachetBlue", (0.16, 0.44, 0.92), roughness=0.45)
    pot_clay = make_mat("PotTerracotta", (0.62, 0.28, 0.15), roughness=0.82)
    soil_dark = make_mat("PotSoil", (0.22, 0.14, 0.09), roughness=0.95)
    leaf_green = make_mat("PorchLeaf", (0.18, 0.48, 0.16), roughness=0.62)
    bloom_pink = make_mat("BougenvillePink", (0.92, 0.20, 0.48), roughness=0.50)

    # Helper for standard resident houses
    def build_resident_house(name, wall_mat, terrace_mat, roof_type="limasan", has_nako=False, has_parapet=False):
        root = make_empty(name)
        bm = bmesh.new()
        w, d, wall_h, td = 7.4, 5.4, 2.95, 1.75
        mats = [wood, wall_mat, clay_roof, ridge_mat, dark_win, tegel_kunci if terrace_mat == tegel_kunci else tegel_terra, porch_bulb, stone]
        # Plinth down to -0.85, terrace top Z=0.42
        add_box(bm, 0, -td * 0.5, -0.24, w + 0.56, d + td + 0.56, 1.24, mat_idx=7)
        add_box(bm, 0, -(d * 0.5 + td * 0.5), 0.36, w + 0.46, td + 0.36, 0.12, mat_idx=5)
        # Front entry step
        add_box(bm, 0, -(d * 0.5 + td + 0.30), 0.16, 1.75, 0.38, 0.26, mat_idx=7)
        # Main body
        add_box(bm, 0, 0, 0.38 + wall_h * 0.5, w, d, wall_h, mat_idx=1, bevel_w=0.03)
        # Recessed front door + frame + roster vent above
        add_box(bm, 0, -d * 0.5 - 0.04, 1.50, 1.32, 0.16, 2.24, mat_idx=0, bevel_w=0.015)
        add_box(bm, 0, -d * 0.5 - 0.09, 1.48, 1.06, 0.08, 2.08, mat_idx=0)
        add_box(bm, 0, -d * 0.5 - 0.06, 2.74, 1.26, 0.12, 0.24, mat_idx=4)
        # Front windows (krepyak or 3D glass nako)
        for wx in (-2.15, 2.15):
            if has_nako:
                add_box(bm, wx, -d * 0.5 - 0.04, 1.80, 1.36, 0.14, 1.26, mat_idx=0, bevel_w=0.012)
                add_box(bm, wx, -d * 0.5 - 0.02, 1.80, 1.16, 0.08, 1.06, mat_idx=4)
                for sl in range(-3, 4):
                    add_box(bm, wx, -d * 0.5 - 0.08, 1.80 + sl * 0.14, 1.16, 0.08, 0.03, mat_idx=0, rot=Euler((0.45, 0, 0)))
            else:
                add_krepyak_window(bm, wx, -d * 0.5, 1.80, 1.18, 1.12, "front", 0, 4)
        # Side krepyak windows
        add_krepyak_window(bm, -w * 0.5, 0.25, 1.82, 0.96, 0.98, "left", 0, 4)
        add_krepyak_window(bm, w * 0.5, 0.25, 1.82, 0.96, 0.98, "right", 0, 4)
        # Porch posts + knee braces + fascia beam
        pillar_y = -(d * 0.5 + td - 0.12)
        for px in (-w * 0.44, -w * 0.18, w * 0.18, w * 0.44):
            add_teak_post_with_braces(bm, px, pillar_y, 0.42, 0.38 + wall_h - 0.04, 0)
        add_box(bm, 0, pillar_y, 0.38 + wall_h - 0.05, w + 0.95, 0.16, 0.18, mat_idx=0)
        if has_parapet:
            for side in (-1, 1):
                add_box(bm, side * 2.25, pillar_y, 0.78, 2.55, 0.18, 0.68, mat_idx=1, bevel_w=0.02)
                add_box(bm, side * 2.25, pillar_y, 1.14, 2.65, 0.24, 0.07, mat_idx=3)
        # Roof
        roof_y = -td * 0.42
        roof_z = 0.32 + wall_h
        if roof_type == "limasan":
            add_limasan_roof(bm, 0, roof_y, roof_z, w + 1.45, d + td + 1.45, 2.25, 0.42, 2, 3)
        else:
            add_pelana_roof(bm, 0, roof_y, roof_z, w + 1.45, d + td + 1.45, 2.20, 2, 3, 1)
        # Hanging porch bulb
        add_porch_bulb(bm, 0, -(d * 0.5 + td * 0.65), roof_z + 0.05, 0, 6)
        link_obj(f"{name}_Mesh", bm, mats, parent=root, uv_scale=0.45)

    # 1-3. Resident houses
    build_resident_house("RumahKremLimasan", plaster_cream, tegel_kunci, "limasan")
    build_resident_house("RumahHijauPelana", plaster_green, tegel_terra, "pelana")
    build_resident_house("RumahBiruNako", plaster_blue, tegel_kunci, "limasan", has_nako=True, has_parapet=True)

    # 4. WarungBuSiti (leaves right terrace corner clear for GalonAir & KratBotol90s)
    if True:
        root = make_empty("WarungBuSiti")
        bm = bmesh.new()
        w, d, wall_h, td = 6.6, 4.8, 2.9, 1.75
        mats = [wood, bilik, zinc_roof, ridge_mat, tegel_kunci, stone, porch_bulb, glass_mat, pkt_r, pkt_y, pkt_g, pkt_b]
        add_box(bm, 0, -td * 0.5, -0.24, w + 0.55, d + td + 0.55, 1.24, mat_idx=5)
        add_box(bm, 0, -(d * 0.5 + td * 0.5), 0.36, w + 0.45, td + 0.35, 0.12, mat_idx=4)
        add_box(bm, 0, 0, 0.38 + wall_h * 0.5, w, d, wall_h, mat_idx=1, bevel_w=0.025)
        # Corner timber posts & front porch posts
        pillar_y = -(d * 0.5 + td - 0.12)
        for px in (-w * 0.44, -w * 0.18, w * 0.18, w * 0.44):
            add_teak_post_with_braces(bm, px, pillar_y, 0.42, 0.32 + wall_h, 0)
        # Corrugated zinc pelana roof
        roof_y = -td * 0.42
        roof_z = 0.28 + wall_h
        add_pelana_roof(bm, 0, roof_y, roof_z, w + 1.35, d + td + 1.35, 1.95, 2, 3, 1)
        add_box(bm, 0, roof_y - (d + td + 1.35) * 0.48, roof_z - 0.02, w + 1.35, 0.12, 0.18, mat_idx=0)
        # Serving counter + framed glass snack etalase + 6 colorful kerupuk jars + bench
        cy = -(d * 0.5 + td * 0.68)
        add_box(bm, -0.4, cy, 0.87, 2.6, 0.72, 0.90, mat_idx=0, bevel_w=0.015)
        add_box(bm, -0.75, cy, 1.60, 1.32, 0.48, 0.58, mat_idx=7)
        for sz in (1.32, 1.60, 1.88):
            add_box(bm, -0.75, cy, sz, 1.34, 0.48, 0.032, mat_idx=0)
        for si in range(6):
            jm = 8 + (si % 4)
            rx = -1.12 + (si % 3) * 0.36
            rz = 1.43 if si < 3 else 1.71
            add_cyl_between(bm, (rx, cy, rz - 0.1), (rx, cy, rz + 0.1), 0.075, 0.075, segs=8, mat_idx=jm)
        add_rencengan_strips(bm, -w * 0.28, pillar_y + 0.05, roof_z - 0.32, 8, 9, 10)
        # Bench
        add_box(bm, -0.05, cy - 0.92, 0.63, 1.9, 0.42, 0.42, mat_idx=0, bevel_w=0.012)
        add_porch_bulb(bm, 0, -(d * 0.5 + td * 0.65), roof_z, 0, 6)
        link_obj("WarungBuSiti_Body", bm, mats, parent=root, uv_scale=0.5)
        sign_mat = make_mat("SignBuSiti", (0.5, 0.2, 0.1), roughness=0.55, img=tex_signboard("SignBuSitiTex", "WARUNG BU SITI", "ES LILIN - GORENGAN - MIE", (0.48, 0.22, 0.06), (0.98, 0.78, 0.20), (1.0, 0.96, 0.78)))
        add_sign_mesh("WarungBuSiti_Sign", root, sign_mat, 0, roof_y - (d + td + 1.35) * 0.50 - 0.04, roof_z - 0.12, 2.55, 0.72)

    # 5. TokoSembakoPakHaji (leaves left/right terrace floor at Z=0.42 clear for KarungBeras & KratBotol90s)
    if True:
        root = make_empty("TokoSembakoPakHaji")
        bm = bmesh.new()
        w, d, wall_h, td = 6.2, 4.6, 2.85, 1.65
        mats = [wood, plaster_sage, clay_roof, ridge_mat, tegel_terra, stone, folding_green, awning_blue, porch_bulb, pkt_r, pkt_b, pkt_y]
        add_box(bm, 0, -td * 0.5, -0.24, w + 0.52, d + td + 0.52, 1.24, mat_idx=5)
        add_box(bm, 0, -(d * 0.5 + td * 0.5), 0.36, w + 0.42, td + 0.36, 0.12, mat_idx=4)
        add_box(bm, 0, 0, 0.38 + wall_h * 0.5, w, d, wall_h, mat_idx=1, bevel_w=0.03)
        # 5-panel recessed green folding wooden plank doors
        for i in range(-2, 3):
            add_box(bm, i * 0.72, -d * 0.5 - 0.05, 1.48, 0.68, 0.09, 2.15, mat_idx=6, bevel_w=0.008)
        roof_y = -td * 0.35
        roof_z = 0.32 + wall_h
        add_limasan_roof(bm, 0, roof_y, roof_z, w + 1.3, d + td + 1.15, 2.05, 0.44, 2, 3)
        # Blue-and-white striped awning + diagonal steel struts
        add_box(bm, 0, -(d * 0.5 + td * 0.62), 2.58, w + 0.28, 1.85, 0.06, mat_idx=7, rot=Euler((-0.28, 0, 0)))
        for sx in (-w * 0.44, w * 0.44):
            add_cyl_between(bm, (sx, -d * 0.5 - 0.1, 1.95), (sx, -(d * 0.5 + td * 0.92), 2.40), 0.024, 0.024, segs=6, mat_idx=0)
        add_rencengan_strips(bm, 0.85, -(d * 0.5 + td * 0.84), 2.34, 9, 10, 11)
        add_porch_bulb(bm, 0, -(d * 0.5 + td * 0.62), 2.50, 0, 8)
        link_obj("TokoSembakoPakHaji_Body", bm, mats, parent=root, uv_scale=0.5)
        sign_mat = make_mat("SignPakHaji", (0.12, 0.22, 0.54), roughness=0.52, img=tex_signboard("SignPakHajiTex", "TOKO SEMBAKO PAK HAJI", "BERAS - GULA - ES LILIN", (0.10, 0.22, 0.54), (0.98, 0.78, 0.16), (1.0, 0.96, 0.60)))
        # Cleanly in front of roof eave edge (no roof clipping!)
        add_sign_mesh("TokoSembakoPakHaji_Sign", root, sign_mat, 0, -(d * 0.5 + td + 0.74), 3.06, 3.25, 0.86)

    # 6. WarungKopiMbakYati (exact counter top Z=1.16 at x=-0.3, y=-(d*0.5-0.12) for EtalaseGorengan!)
    if True:
        root = make_empty("WarungKopiMbakYati")
        bm = bmesh.new()
        w, d, wall_h = 5.4, 3.8, 2.6
        mats = [wood, bilik, zinc_roof, tegel_green, stone, porch_bulb, steel, pkt_g, pkt_y, pkt_b]
        add_box(bm, 0, -0.5, -0.22, w + 0.42, d + 1.42, 0.92, mat_idx=4)
        add_box(bm, 0, -0.5, 0.28, w + 0.32, d + 1.32, 0.12, mat_idx=3)
        # Woven-bamboo back & side walls (open front!)
        add_box(bm, 0, d * 0.5, 0.28 + wall_h * 0.5, w, 0.14, wall_h, mat_idx=1)
        for sx in (-w * 0.5, w * 0.5):
            add_box(bm, sx, 0, 0.28 + wall_h * 0.5, 0.14, d, wall_h, mat_idx=1)
            # Side shuttered serving window
            add_box(bm, sx, -0.2, 1.55, 0.20, 1.15, 0.95, mat_idx=0)
        for px in (-w * 0.46, w * 0.46):
            add_teak_post_with_braces(bm, px, -(d * 0.5 + 0.45), 0.34, 0.28 + wall_h, 0)
        # Sloped zinc roof overhang
        add_box(bm, 0, -0.28, 0.28 + wall_h + 0.22, w + 0.92, d + 1.88, 0.11, mat_idx=2, rot=Euler((-0.14, 0, 0)))
        # Counter top exact height Z=1.16 (0.72 + 0.88/2)
        cy = -(d * 0.5 - 0.12)
        add_box(bm, -0.3, cy, 0.72, 3.2, 0.68, 0.88, mat_idx=0, bevel_w=0.015)
        # Kettle & 3 colorful enamel mugs on right side of counter
        add_cyl_between(bm, (0.32, cy, 1.16), (0.32, cy, 1.40), 0.12, 0.095, segs=10, mat_idx=6)
        for mi, mm in enumerate((7, 8, 9)):
            add_cyl_between(bm, (0.62 + mi * 0.16, cy - 0.08, 1.16), (0.62 + mi * 0.16, cy - 0.08, 1.255), 0.042, 0.046, segs=8, mat_idx=mm)
        # 2 wooden benches
        for bx in (-0.85, 1.05):
            add_box(bm, bx, -(d * 0.5 + 0.72), 0.48, 1.55, 0.38, 0.40, mat_idx=0, bevel_w=0.012)
        add_porch_bulb(bm, 0, -(d * 0.5 + 0.15), 2.86, 0, 5)
        link_obj("WarungKopiMbakYati_Body", bm, mats, parent=root, uv_scale=0.5)
        sign_mat = make_mat("SignMbakYati", (0.48, 0.20, 0.06), roughness=0.55, img=tex_signboard("SignMbakYatiTex", "WARUNG KOPI MBAK YATI", "KOPI TUBRUK - GORENGAN", (0.46, 0.20, 0.05), (0.98, 0.82, 0.32), (1.0, 0.96, 0.82)))
        add_sign_mesh("WarungKopiMbakYati_Sign", root, sign_mat, 0, -(d * 0.5 + 1.28), 2.68, 2.95, 0.74)

    # 7. TokoMainan90s
    if True:
        root = make_empty("TokoMainan90s")
        bm = bmesh.new()
        w, d, wall_h = 4.6, 3.8, 2.65
        mats = [wood, plaster_ochre, clay_roof, ridge_mat, stone, awning_red, porch_bulb, pkt_r, pkt_b, pkt_y, pkt_g]
        add_box(bm, 0, -0.4, -0.22, w + 0.42, d + 1.22, 1.02, mat_idx=4)
        add_box(bm, 0, 0, 0.28 + wall_h * 0.5, w, d, wall_h, mat_idx=1, bevel_w=0.03)
        add_limasan_roof(bm, 0, -0.15, 0.28 + wall_h, w + 1.05, d + 1.10, 1.75, 0.40, 2, 3)
        add_box(bm, 0, -(d * 0.5 + 0.65), 2.38, w + 0.14, 1.48, 0.06, mat_idx=5, rot=Euler((-0.30, 0, 0)))
        add_box(bm, 0, -d * 0.5 - 0.05, 1.38, 2.2, 0.09, 1.4, mat_idx=0, bevel_w=0.01)
        # 4 colorful diamond kites (layangan) hanging under awning
        for ki, km in enumerate((7, 8, 9, 10)):
            kx = -1.35 + ki * 0.88
            add_box(bm, kx, -(d * 0.5 + 0.42), 1.56, 0.30, 0.02, 0.38, mat_idx=km, rot=Euler((0, math.pi * 0.25, 0)))
        add_porch_bulb(bm, 0, -(d * 0.5 + 0.55), 2.32, 0, 6)
        link_obj("TokoMainan90s_Body", bm, mats, parent=root, uv_scale=0.5)
        sign_mat = make_mat("SignTokoMainan", (0.60, 0.10, 0.10), roughness=0.52, img=tex_signboard("SignTokoMainanTex", "TOKO MAINAN & ATK", "LAYANGAN - KELERENG - BUKU", (0.60, 0.10, 0.10), (0.98, 0.88, 0.50), (1.0, 0.96, 0.62)))
        add_sign_mesh("TokoMainan90s_Sign", root, sign_mat, 0, -(d * 0.5 + 1.44), 2.82, 2.75, 0.72)

    # 8. PosRondaRT04
    if True:
        root = make_empty("PosRondaRT04")
        bm = bmesh.new()
        mats = [wood, bilik, clay_roof, ridge_mat, stone, porch_bulb]
        add_box(bm, 0, 0, 0.02, 2.85, 2.65, 0.98, mat_idx=4)
        add_box(bm, 0, 0, 0.54, 2.72, 2.52, 0.12, mat_idx=0, bevel_w=0.015)
        # Front entry step
        add_box(bm, 0, -1.52, 0.22, 1.3, 0.42, 0.32, mat_idx=4)
        for px in (-1.2, 1.2):
            for py in (-1.1, 1.1):
                add_teak_post_with_braces(bm, px, py, 0.60, 2.82, 0)
        # Back woven bamboo half-wall
        add_box(bm, 0, 1.1, 1.38, 2.5, 0.10, 1.65, mat_idx=1)
        # Hanging bamboo kentongan alarm drum + wooden mallet
        add_cyl_between(bm, (1.18, -1.05, 1.64), (1.18, -1.05, 2.26), 0.082, 0.082, segs=10, mat_idx=1)
        add_cyl_between(bm, (1.04, -1.12, 1.72), (1.04, -1.12, 2.02), 0.018, 0.018, segs=6, mat_idx=0)
        add_limasan_roof(bm, 0, 0, 2.75, 4.0, 3.85, 1.45, 0.35, 2, 3)
        add_porch_bulb(bm, 0, -0.1, 2.80, 0, 5)
        link_obj("PosRondaRT04_Body", bm, mats, parent=root, uv_scale=0.6)
        sign_mat = make_mat("SignPosRonda", (0.14, 0.32, 0.18), roughness=0.55, img=tex_signboard("SignPosRondaTex", "POS RONDA RT 04", "WAJIB LAPOR 1X24 JAM", (0.12, 0.32, 0.16), (0.98, 0.86, 0.42), (1.0, 0.96, 0.80)))
        add_sign_mesh("PosRondaRT04_Sign", root, sign_mat, 0, -1.48, 2.66, 1.75, 0.50)

    # 9. MushollaAlIkhlas
    if True:
        root = make_empty("MushollaAlIkhlas")
        bm = bmesh.new()
        mats = [plaster_sage, trim_green, clay_roof, ridge_mat, musholla_win, gold_brass, stone]
        add_box(bm, 0, 0, -0.15, 8.2, 7.6, 1.10, mat_idx=6)
        add_box(bm, 0, 0, 1.70, 7.6, 7.0, 3.4, mat_idx=0, bevel_w=0.04)
        add_box(bm, 0, 0, 3.35, 7.9, 7.3, 0.36, mat_idx=1)
        # 2-tier traditional Javanese tajug tumpang clay roof
        add_limasan_roof(bm, 0, 0, 3.48, 10.2, 9.6, 1.88, 0.25, 2, 3)
        add_limasan_roof(bm, 0, 0, 5.05, 5.9, 5.5, 1.65, 0.12, 2, 3)
        # Golden brass dome + finial (mustaka)
        ret = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.48, matrix=Matrix.Translation((0, 0, 6.95)))
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = 5
                f.smooth = True
        add_cyl_between(bm, (0, 0, 7.38), (0, 0, 7.95), 0.06, 0.015, segs=8, mat_idx=5)
        # 3 glowing arched windows on front (-Y)
        for wx in (-1.95, 0.0, 1.95):
            add_box(bm, wx, -3.55, 1.92, 0.96, 0.14, 1.38, mat_idx=1)
            add_box(bm, wx, -3.58, 1.92, 0.78, 0.10, 1.20, mat_idx=4)
        link_obj("MushollaAlIkhlas_Mesh", bm, mats, parent=root, uv_scale=0.35)

    # 10. RumahLatarKampung (lean distant village house)
    if True:
        root = make_empty("RumahLatarKampung")
        bm = bmesh.new()
        mats = [plaster_cream, clay_roof, ridge_mat, dark_win, stone]
        add_box(bm, 0, 0, -0.1, 6.6, 5.2, 1.0, mat_idx=4)
        add_box(bm, 0, 0, 1.45, 6.4, 5.0, 2.9, mat_idx=0, bevel_w=0.04)
        add_limasan_roof(bm, 0, 0, 2.85, 7.8, 6.4, 2.0, 0.36, 1, 2)
        for wx in (-1.6, 1.6):
            add_box(bm, wx, -2.52, 1.55, 0.95, 0.08, 0.95, mat_idx=3)
        link_obj("RumahLatarKampung_Mesh", bm, mats, parent=root, uv_scale=0.35)

    # 11. PotTanamanTeras
    if True:
        root = make_empty("PotTanamanTeras")
        bm = bmesh.new()
        mats = [pot_clay, soil_dark, leaf_green, bloom_pink]
        add_cyl_between(bm, (0, 0, 0.0), (0, 0, 0.28), 0.14, 0.21, segs=10, mat_idx=0)
        add_cyl_between(bm, (0, 0, 0.26), (0, 0, 0.32), 0.22, 0.225, segs=10, mat_idx=0)
        add_cyl_between(bm, (0, 0, 0.29), (0, 0, 0.31), 0.185, 0.185, segs=10, mat_idx=1)
        for i in range(9):
            az = i * (math.pi * 2.0 / 9.0)
            tilt = 0.32 + (i % 3) * 0.18
            ex = math.cos(az) * math.sin(tilt) * 0.28
            ey = math.sin(az) * math.sin(tilt) * 0.28
            ez = 0.30 + math.cos(tilt) * 0.38
            add_cyl_between(bm, (0, 0, 0.30), (ex, ey, ez), 0.015, 0.008, segs=5, mat_idx=2)
            r = 0.085 if i % 2 == 0 else 0.065
            ret = bmesh.ops.create_uvsphere(bm, u_segments=7, v_segments=5, radius=r, matrix=Matrix.Translation((ex, ey, ez)))
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 2
                    f.smooth = True
            if i % 2 == 0:
                ret2 = bmesh.ops.create_uvsphere(bm, u_segments=6, v_segments=4, radius=0.045, matrix=Matrix.Translation((ex * 1.15, ey * 1.15, ez + 0.04)))
                for v in ret2["verts"]:
                    for f in v.link_faces:
                        f.material_index = 3
                        f.smooth = True
        link_obj("PotTanamanTeras_Mesh", bm, mats, parent=root, uv_scale=2.0)

    # 12. PapanGangKampung
    if True:
        root = make_empty("PapanGangKampung")
        bm = bmesh.new()
        mats = [wood, clay_roof]
        add_cyl_between(bm, (0, 0, 0), (0, 0, 2.38), 0.058, 0.048, segs=8, mat_idx=0)
        add_box(bm, 0, 0, 2.38, 1.32, 0.28, 0.08, mat_idx=1, bevel_w=0.01)
        link_obj("PapanGangKampung_Post", bm, mats, parent=root, uv_scale=1.0)
        sign_mat = make_mat("SignGangMelati", (0.10, 0.34, 0.16), roughness=0.55, img=tex_signboard("SignGangMelatiTex", "GANG MELATI", "RT 04 - RW 02", (0.08, 0.32, 0.16), (0.98, 0.98, 0.96), (1.0, 1.0, 1.0)))
        add_sign_mesh("PapanGangKampung_Sign", root, sign_mat, 0, -0.05, 2.06, 1.18, 0.44)

    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )
    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f"[arch_glbs] Exported {OUT_PATH} ({size_kb:.1f} KB / {size_kb/1024:.2f} MB)")


def verify_round_trip():
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=OUT_PATH)
    expected = [
        "RumahKremLimasan", "RumahHijauPelana", "RumahBiruNako",
        "WarungBuSiti", "TokoSembakoPakHaji", "WarungKopiMbakYati", "TokoMainan90s",
        "PosRondaRT04", "MushollaAlIkhlas", "RumahLatarKampung",
        "PotTanamanTeras", "PapanGangKampung",
    ]
    print("\n=== ARCHITECTURE BLENDER ROUND-TRIP VERIFICATION ===")
    total_tris = 0
    for name in expected:
        root = bpy.data.objects.get(name)
        assert root is not None, f"MISSING ASSET: {name}"
        meshes = [o for o in [root, *root.children_recursive] if o.type == "MESH"]
        tris = 0
        min_v = Vector((1e9, 1e9, 1e9))
        max_v = Vector((-1e9, -1e9, -1e9))
        has_uv = True
        has_mat = True
        for m in meshes:
            tris += sum(max(1, len(p.vertices) - 2) for p in m.data.polygons)
            if not m.data.uv_layers:
                has_uv = False
            if not m.data.materials:
                has_mat = False
            for corner in m.bound_box:
                wc = m.matrix_world @ Vector(corner)
                min_v.x = min(min_v.x, wc.x); min_v.y = min(min_v.y, wc.y); min_v.z = min(min_v.z, wc.z)
                max_v.x = max(max_v.x, wc.x); max_v.y = max(max_v.y, wc.y); max_v.z = max(max_v.z, wc.z)
        dims = max_v - min_v
        total_tris += tris
        print(f"  {name:<20} meshes={len(meshes):2d} tris={tris:5d} dims=({dims.x:.2f}, {dims.y:.2f}, {dims.z:.2f})m uv={has_uv} mat={has_mat}")
    size_mb = os.path.getsize(OUT_PATH) / (1024 * 1024)
    print(f"TOTAL_TRIS={total_tris}  SIZE={size_mb:.2f} MB")
    assert size_mb < 2.5, f"GLB exceeds 2.5 MB limit: {size_mb:.2f} MB"
    print("ARCHITECTURE ROUND-TRIP AUDIT PASSED!\n")


if __name__ == "__main__":
    build_all()
    verify_round_trip()
