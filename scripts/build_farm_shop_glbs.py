"""
Blender 5.3 script: Builds 100% real-world meter-scale (1 unit = 1m) sculpted PBR hero pack:
  public/models/kampung_farm_shop_pack.glb

Top-level assets (bottom pivot Z=0 Blender -> Y=0 Three.js, facing -Y Blender -> +Z Three.js):
  1.  AyamJago          (articulated Empty + Body, HeadPivot, WingL, WingR, LegL, LegR)
  2.  AyamBetina        (articulated Empty + Body, HeadPivot, WingL, WingR, LegL, LegR)
  3.  AnakAyam          (articulated Empty + Body, HeadPivot, LegL, LegR)
  4.  TanamanTomat      (bamboo ajir stake, winding stem, serrated leaf fronds, yellow blooms, ribbed tomatoes)
  5.  TanamanCabe       (woody branching stem, pointed leaf sprays, white blooms, curved red & green cabe)
  6.  RumpunKemangi     (multi-stemmed basil mound, cupped oval leaves, pale flower racemes)
  7.  TiangKawatBerduri (chamfered concrete/wood post, steel cap, 3 rusted wire-clamp insulators)
  8.  KarungBeras       (slumped burlap rice sack, tied ears, stitched seam, BERAS ROJOLELE label)
  9.  EtalaseGorengan   (bevelled teak glass showcase, tampah trays, pisang goreng, bakwan, tempe, cabe rawit)
  10. KratBotol90s      (ribbed red plastic crate + 12 emerald/amber glass bottles w/ crown caps)
  11. GalonAir          (lathe-spun translucent aqua-blue 19L polycarbonate water jug w/ grip rings)
  12. GerobakBakso90s   (bevelled teak/blue street cart, spoked wheels, dandang soup pot, bowls & signboard)
"""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
OUT_PATH = os.path.join(OUT_DIR, "kampung_farm_shop_pack.glb")
os.makedirs(OUT_DIR, exist_ok=True)


# =========================================================================
# PURE-PYTHON 5x7 BITMAP FONT (crisp painted signs w/ zero external deps)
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
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
}


def draw_text(img, text, cx, top_y, scale, color):
    """Draw centered crisp bitmap text into HxWx3 float32 numpy array (row 0 = top)."""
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


def make_mat(name, color, roughness=0.72, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0, alpha=1.0, img=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    if img is not None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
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


def make_img_from_array(name, arr, colorspace="sRGB", flip_y=True):
    """Create a packed Blender Image from HxWxC float32 array (row 0 = top if flip_y=True)."""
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


# =========================================================================
# PROCEDURAL PACKED TEXTURES
# =========================================================================
def make_feather_texture(name, base_rgb, dark_rgb, size=256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    row = np.floor(y * 16.0)
    u = (x * 10.0 + (row % 2) * 0.5) % 1.0
    v = (y * 16.0) % 1.0
    scallop = np.clip(1.0 - np.sqrt((u - 0.5) ** 2 * 1.6 + (v - 0.35) ** 2) / 0.58, 0.0, 1.0)
    grain = 0.5 + 0.5 * np.sin((x * 64.0 + y * 12.0) * math.pi)
    t = np.clip(scallop * 0.72 + grain * 0.16, 0.0, 1.0)
    rgb = np.array(dark_rgb)[None, None, :] * (1 - t[:, :, None]) + np.array(base_rgb)[None, None, :] * t[:, :, None]
    return make_img_from_array(name, rgb, "sRGB")


def make_burlap_rice_texture(w=256, h=256):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32) / float(w)
    weave = 0.5 + 0.25 * np.sin(x * 190.0) + 0.25 * np.sin(y * 190.0)
    base = np.array([0.66, 0.55, 0.37])[None, None, :] * (0.86 + 0.22 * weave[:, :, None])
    # Red & green classic Indonesian rice sack stripes
    stripe_band = ((y > 0.22) & (y < 0.26)) | ((y > 0.74) & (y < 0.78))
    base[stripe_band] = np.array([0.72, 0.16, 0.12])
    thin_green = ((y > 0.27) & (y < 0.295)) | ((y > 0.705) & (y < 0.73))
    base[thin_green] = np.array([0.14, 0.45, 0.18])
    # Label panel
    label = (x > 0.14) & (x < 0.86) & (y > 0.33) & (y < 0.67)
    base[label] = np.array([0.92, 0.89, 0.78])
    draw_text(base, "BERAS", 128, 96, 4, np.array([0.74, 0.14, 0.10]))
    draw_text(base, "ROJOLELE", 128, 132, 3, np.array([0.12, 0.42, 0.16]))
    return make_img_from_array("BurlapRiceTex", base, "sRGB", flip_y=True)


def make_bakso_sign_texture(w=512, h=128):
    arr = np.ones((h, w, 3), dtype=np.float32) * np.array([0.09, 0.42, 0.66])
    # Warm golden border
    arr[0:8, :] = [0.95, 0.78, 0.20]
    arr[-8:, :] = [0.95, 0.78, 0.20]
    arr[:, 0:8] = [0.95, 0.78, 0.20]
    arr[:, -8:] = [0.95, 0.78, 0.20]
    draw_text(arr, "BAKSO & MIE AYAM", 256, 26, 4, np.array([1.0, 0.96, 0.78]))
    draw_text(arr, "KAMPUNG RT 04", 256, 74, 3, np.array([0.98, 0.80, 0.22]))
    return make_img_from_array("BaksoSignTex", arr, "sRGB", flip_y=True)


def make_concrete_post_texture(size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    rng = np.random.default_rng(1997)
    noise = rng.normal(0.0, 0.06, (size, size)).astype(np.float32)
    base = np.ones((size, size, 3), dtype=np.float32) * np.array([0.52, 0.49, 0.43])
    base += noise[:, :, None]
    # Damp mossy patina near bottom (v close to 0 -> y near 1 in flip_y image)
    moss = np.clip((y - 0.68) / 0.32, 0.0, 1.0)
    base = base * (1 - moss[:, :, None] * 0.62) + np.array([0.19, 0.27, 0.14])[None, None, :] * (moss[:, :, None] * 0.62)
    return make_img_from_array("ConcretePostTex", base, "sRGB", flip_y=True)


def make_wood_texture(name, c_light, c_dark, size=256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    grain = 0.5 + 0.32 * np.sin((x * 18.0 + 0.6 * np.sin(y * 7.0)) * math.pi) + 0.18 * np.sin(x * 58.0)
    t = np.clip(grain, 0.0, 1.0)
    rgb = np.array(c_dark)[None, None, :] * (1 - t[:, :, None]) + np.array(c_light)[None, None, :] * t[:, :, None]
    return make_img_from_array(name, rgb, "sRGB")


# =========================================================================
# BMESH GEOMETRY HELPERS
# =========================================================================
def add_box_uv(bm, scale=1.5):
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


def link_obj(name, bm, mats, parent=None, location=(0, 0, 0), smooth=True, auto_uv=True, uv_scale=1.6):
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
    obj.location = location
    bpy.context.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def make_empty(name, location=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    e.location = location
    bpy.context.collection.objects.link(e)
    return e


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
        bmesh.ops.bevel(bm, geom=edges, offset=bevel_w, segments=2, affect="EDGES", clamp_overlap=True)
    return verts


def add_cyl_between(bm, p0, p1, r0, r1, segs=8, mat_idx=0, cap_ends=True):
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    length = d.length
    if length < 1e-5:
        return []
    mid = (v0 + v1) * 0.5
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    mat = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(
        bm, cap_ends=cap_ends, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=mat
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
    return ret["verts"]


def add_sphere(bm, center, rx, ry, rz, u_seg=10, v_seg=7, mat_idx=0, rot=None):
    mat = Matrix.Translation(center)
    if rot is not None:
        mat = mat @ rot.to_matrix().to_4x4()
    mat = mat @ Matrix.Diagonal((rx, ry, rz, 1.0))
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0, matrix=mat)
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
    return ret["verts"]


def add_curved_tube(bm, points, radii, segs=7, mat_idx=0, cap=True):
    """Build smooth tube along polyline points with per-station radii."""
    rings = []
    n = len(points)
    for i, pt in enumerate(points):
        p = Vector(pt)
        if i == 0:
            tangent = (Vector(points[1]) - p).normalized()
        elif i == n - 1:
            tangent = (p - Vector(points[i - 1])).normalized()
        else:
            tangent = (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()
        ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        binorm = tangent.cross(ref).normalized()
        norm = binorm.cross(tangent).normalized()
        r = radii[i]
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0
            co = p + (binorm * math.cos(ang) + norm * math.sin(ang)) * r
            ring.append(bm.verts.new(co))
        rings.append(ring)

    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_idx
    if cap and n >= 2:
        f0 = bm.faces.new(list(reversed(rings[0])))
        f0.material_index = mat_idx
        f1 = bm.faces.new(rings[-1])
        f1.material_index = mat_idx


def add_leaf_blade(bm, origin, direction, up_hint, length, width, arch=0.04, cup=0.015, mat_idx=0, segs=3):
    """Sculpted curved organic 3D leaf blade with midrib cupping and natural arch."""
    o = Vector(origin)
    fwd = Vector(direction).normalized()
    up = Vector(up_hint).normalized()
    side = fwd.cross(up)
    if side.length < 1e-4:
        side = fwd.cross(Vector((1, 0, 0)))
    side.normalize()
    up = side.cross(fwd).normalized()

    rows = []
    for i in range(segs + 1):
        t = i / segs
        w = width * math.sin(math.pow(t, 0.72) * math.pi)
        droop = math.sin(t * math.pi) * arch - (t * t) * arch * 0.9
        center = o + fwd * (t * length) + up * droop
        if i == segs:
            tip = bm.verts.new(center)
            rows.append([tip])
        else:
            vl = bm.verts.new(center - side * (w * 0.5) + up * cup * math.sin(t * math.pi))
            vm = bm.verts.new(center)
            vr = bm.verts.new(center + side * (w * 0.5) + up * cup * math.sin(t * math.pi))
            rows.append([vl, vm, vr])

    for i in range(segs):
        r0 = rows[i]
        r1 = rows[i + 1]
        if len(r1) == 1:
            f1 = bm.faces.new((r0[0], r0[1], r1[0]))
            f2 = bm.faces.new((r0[1], r0[2], r1[0]))
            f1.material_index = mat_idx
            f2.material_index = mat_idx
        else:
            for j in range(2):
                f = bm.faces.new((r0[j], r0[j + 1], r1[j + 1], r1[j]))
                f.material_index = mat_idx


def add_lathe(bm, profile_rz, segs=16, mat_idx=0, cap_bottom=True, cap_top=True):
    """Lathe revolution around Z axis from list of (radius, z) tuples."""
    rings = []
    for r, z in profile_rz:
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0
            ring.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_idx
    if cap_bottom and profile_rz[0][0] > 1e-4:
        bm.faces.new(list(reversed(rings[0]))).material_index = mat_idx
    if cap_top and profile_rz[-1][0] > 1e-4:
        bm.faces.new(rings[-1]).material_index = mat_idx


# =========================================================================
# 1-3. ARTICULATED CHICKENS (AyamJago, AyamBetina, AnakAyam)
# =========================================================================
def build_chicken(name, kind, mats):
    """
    Create articulated chicken hierarchy facing -Y in Blender (+Z in Three.js).
    Children: Body, HeadPivot, (WingL, WingR if not chick), LegL, LegR.
    """
    root = make_empty(name)
    is_rooster = kind == "rooster"
    is_chick = kind == "chick"

    plumage_mat, comb_mat, beak_mat, eye_mat, tail_mat, leg_mat = mats

    if is_chick:
        body_z = 0.088
        body_rx, body_ry, body_rz = 0.052, 0.068, 0.050
        neck_origin = (0, -0.042, 0.118)
        leg_x, leg_z, leg_len = 0.022, 0.055, 0.055
    elif is_rooster:
        body_z = 0.235
        body_rx, body_ry, body_rz = 0.115, 0.165, 0.115
        neck_origin = (0, -0.105, 0.275)
        leg_x, leg_z, leg_len = 0.052, 0.165, 0.165
    else:
        body_z = 0.200
        body_rx, body_ry, body_rz = 0.105, 0.145, 0.102
        neck_origin = (0, -0.095, 0.232)
        leg_x, leg_z, leg_len = 0.048, 0.138, 0.138

    # Body (+ curved tail feathers)
    bbm = bmesh.new()
    # Sculpted teardrop torso
    torso_verts = add_sphere(bbm, (0, 0.01, body_z), body_rx, body_ry, body_rz, u_seg=12, v_seg=9, mat_idx=0)
    for v in torso_verts:
        # Plump lower chest toward -Y, tapered rump toward +Y
        if v.co.y < 0:
            v.co.z -= 0.012 * abs(v.co.y / body_ry)
        else:
            t = v.co.y / body_ry
            v.co.x *= 1.0 - t * 0.28
            v.co.z += t * (0.045 if is_rooster else 0.028)
    if is_rooster:
        # 5 curving iridescent sickle tail feathers
        for i in range(5):
            ang = (i - 2) * 0.24
            h_scale = 1.0 - abs(i - 2) * 0.11
            pts = [
                (math.sin(ang) * 0.025, 0.125, body_z + 0.055),
                (math.sin(ang) * 0.055, 0.195, body_z + 0.145 * h_scale),
                (math.sin(ang) * 0.075, 0.270, body_z + 0.175 * h_scale),
                (math.sin(ang) * 0.082, 0.325, body_z + 0.115 * h_scale),
            ]
            add_curved_tube(bbm, pts, [0.024, 0.020, 0.014, 0.004], segs=6, mat_idx=1)
    elif not is_chick:
        # Fanned compact hen tail
        for i in range(3):
            ang = (i - 1) * 0.28
            pts = [
                (math.sin(ang) * 0.02, 0.115, body_z + 0.04),
                (math.sin(ang) * 0.048, 0.185, body_z + 0.095),
                (math.sin(ang) * 0.055, 0.220, body_z + 0.120),
            ]
            add_curved_tube(bbm, pts, [0.028, 0.024, 0.010], segs=6, mat_idx=1)

    link_obj(f"{name}_Body", bbm, [plumage_mat, tail_mat], parent=root, uv_scale=3.2)

    # HeadPivot (local origin at neck base so pecking pivots naturally!)
    hbm = bmesh.new()
    if is_chick:
        add_sphere(hbm, (0, -0.012, 0.028), 0.040, 0.042, 0.038, u_seg=10, v_seg=8, mat_idx=0)
        # Tiny beak
        add_cyl_between(hbm, (0, -0.048, 0.026), (0, -0.072, 0.020), 0.012, 0.002, segs=5, mat_idx=2)
        for ex in (-0.027, 0.027):
            add_sphere(hbm, (ex, -0.038, 0.036), 0.007, 0.007, 0.007, u_seg=6, v_seg=5, mat_idx=3)
    else:
        nk_h = 0.145 if is_rooster else 0.118
        add_curved_tube(
            hbm,
            [(0, 0.0, 0.0), (0, -0.022, nk_h * 0.45), (0, -0.040, nk_h * 0.9)],
            [0.062 if is_rooster else 0.055, 0.048, 0.042],
            segs=8,
            mat_idx=0,
        )
        hz = nk_h + 0.012
        hy = -0.046
        hr = 0.048 if is_rooster else 0.043
        add_sphere(hbm, (0, hy, hz), hr * 0.92, hr * 1.08, hr * 0.94, u_seg=10, v_seg=8, mat_idx=0)
        # Two-part yellow beak pointing -Y
        add_cyl_between(hbm, (0, hy - hr * 0.85, hz + 0.004), (0, hy - hr * 1.85, hz - 0.008), 0.019, 0.003, segs=6, mat_idx=2)
        add_cyl_between(hbm, (0, hy - hr * 0.82, hz - 0.010), (0, hy - hr * 1.55, hz - 0.018), 0.014, 0.003, segs=5, mat_idx=2)
        # Glossy eyes
        for ex in (-hr * 0.72, hr * 0.72):
            add_sphere(hbm, (ex, hy - hr * 0.56, hz + 0.012), 0.009, 0.009, 0.009, u_seg=6, v_seg=5, mat_idx=3)
        # Serrated red comb (jengger)
        bumps = 4 if is_rooster else 3
        for b in range(bumps):
            by = hy - hr * 0.42 + b * (0.022 if is_rooster else 0.017)
            bz = hz + hr * 0.88 + math.sin((b / (bumps - 1)) * math.pi) * 0.012
            add_sphere(
                hbm, (0, by, bz),
                0.012 if is_rooster else 0.009,
                0.018 if is_rooster else 0.013,
                0.028 if is_rooster else 0.018,
                u_seg=6, v_seg=5, mat_idx=1,
            )
        # Red wattles (gelambir)
        for wx in (-0.011, 0.011):
            add_sphere(
                hbm, (wx, hy - hr * 0.82, hz - (0.036 if is_rooster else 0.026)),
                0.009 if is_rooster else 0.007,
                0.012,
                0.024 if is_rooster else 0.014,
                u_seg=6, v_seg=5, mat_idx=1,
            )
    link_obj(f"{name}_HeadPivot", hbm, [plumage_mat, comb_mat, beak_mat, eye_mat], parent=root, location=neck_origin, uv_scale=3.2)

    # Layered sculpted wings
    if not is_chick:
        for side, wname in ((-1, "WingL"), (1, "WingR")):
            wbm = bmesh.new()
            wx = side * 0.012
            add_sphere(wbm, (wx, 0.03, -0.022), 0.026, 0.112 if is_rooster else 0.098, 0.068 if is_rooster else 0.058, u_seg=9, v_seg=7, mat_idx=0)
            # Layered primary flight feathers
            for f in range(3):
                add_leaf_blade(
                    wbm,
                    (wx + side * 0.006, 0.05 + f * 0.02, -0.035 + f * 0.008),
                    (side * 0.08, 0.96, -0.26),
                    (side, 0, 0.25),
                    0.095 if is_rooster else 0.082,
                    0.042,
                    arch=0.012,
                    cup=0.006,
                    mat_idx=1 if (is_rooster and f == 2) else 0,
                    segs=2,
                )
            link_obj(
                f"{name}_{wname}", wbm, [plumage_mat, tail_mat],
                parent=root, location=(side * (body_rx * 0.88), -0.015, body_z + 0.015), uv_scale=3.2
            )

    # Articulated legs with 3-toed feet
    for side, lname in ((-1, "LegL"), (1, "LegR")):
        lbm = bmesh.new()
        # Upper feathered drumstick stub
        if not is_chick:
            add_cyl_between(lbm, (0, 0, 0.0), (0, 0.008, -leg_len * 0.36), 0.028, 0.014, segs=7, mat_idx=0)
        # Yellow scaly shin
        r_shin = 0.006 if is_chick else 0.010
        add_cyl_between(lbm, (0, 0.006, -leg_len * 0.32), (0, 0.0, -leg_len), r_shin, r_shin * 0.82, segs=6, mat_idx=1)
        # 3 forward toes + 1 rear spur
        toe_len = 0.024 if is_chick else 0.052
        for ta in (-0.48, 0.0, 0.48):
            add_cyl_between(
                lbm, (0, 0, -leg_len + 0.006),
                (math.sin(ta) * toe_len, -math.cos(ta) * toe_len, -leg_len + 0.004),
                r_shin * 0.72, r_shin * 0.35, segs=5, mat_idx=1
            )
        add_cyl_between(
            lbm, (0, 0, -leg_len + 0.006), (0, toe_len * 0.55, -leg_len + 0.004),
            r_shin * 0.65, r_shin * 0.3, segs=5, mat_idx=1
        )
        link_obj(
            f"{name}_{lname}", lbm, [plumage_mat, leg_mat],
            parent=root, location=(side * leg_x, 0.0, leg_z), uv_scale=2.0
        )

    return root


# =========================================================================
# 4-6. SCULPTED 3D VEGETABLE CROPS (Tomat, Cabe, Kemangi)
# =========================================================================
def build_tanaman_tomat():
    root = make_empty("TanamanTomat")
    bm = bmesh.new()

    bamboo_mat = make_mat("TomatBamboo", (0.76, 0.62, 0.35), roughness=0.72, img=make_wood_texture("BambooTex", (0.82, 0.70, 0.42), (0.58, 0.46, 0.24), 128))
    stem_mat = make_mat("TomatStem", (0.20, 0.42, 0.14), roughness=0.74)
    leaf_mat = make_mat("TomatLeaf", (0.18, 0.48, 0.14), roughness=0.62)
    red_mat = make_mat("TomatRed", (0.84, 0.10, 0.08), roughness=0.18, coat=0.85)
    orange_mat = make_mat("TomatOrange", (0.94, 0.42, 0.08), roughness=0.22, coat=0.75)
    yellow_mat = make_mat("TomatFlower", (0.98, 0.86, 0.16), roughness=0.52)
    mats = [bamboo_mat, stem_mat, leaf_mat, red_mat, orange_mat, yellow_mat]

    # Notched bamboo ajir stake (1.28m)
    add_cyl_between(bm, (0, 0.03, 0), (0.02, 0.04, 1.28), 0.020, 0.014, segs=7, mat_idx=0)
    for nz in (0.28, 0.60, 0.92):
        add_cyl_between(bm, (0.005, 0.032, nz - 0.015), (0.005, 0.032, nz + 0.015), 0.024, 0.024, segs=7, mat_idx=0)

    # Winding organic main vine stem
    vine_pts = [(0.0, -0.02, 0.0)]
    for i in range(1, 9):
        t = i / 8.0
        ang = t * math.pi * 2.8
        vine_pts.append((math.cos(ang) * 0.055, -0.02 + math.sin(ang) * 0.055, t * 1.12))
    add_curved_tube(bm, vine_pts, [0.016 - i * 0.001 for i in range(9)], segs=6, mat_idx=1)

    # 8 compound serrated tomato leaf fronds radiating naturally
    rng = np.random.default_rng(101)
    for i in range(8):
        z = 0.22 + i * 0.105
        az = i * 2.39996
        base = Vector((math.cos(az) * 0.04, math.sin(az) * 0.04, z))
        branch_dir = Vector((math.cos(az), math.sin(az), 0.22)).normalized()
        end = base + branch_dir * 0.26
        add_cyl_between(bm, base, end, 0.006, 0.003, segs=4, mat_idx=1)
        # Terminal leaflet + 2 side pairs
        add_leaf_blade(bm, end, branch_dir, (0, 0, 1), 0.14, 0.085, arch=0.045, cup=0.012, mat_idx=2, segs=2)
        side = branch_dir.cross(Vector((0, 0, 1))).normalized()
        for f_t in (0.45, 0.78):
            st = base.lerp(end, f_t)
            for sgn in (-1, 1):
                ld = (branch_dir * 0.45 + side * sgn * 0.90 + Vector((0, 0, -0.15))).normalized()
                add_leaf_blade(bm, st, ld, (0, 0, 1), 0.12, 0.072, arch=0.032, cup=0.01, mat_idx=2, segs=2)

    # 5 ribbed glossy red & orange tomatoes with green star calyx tops
    fruit_spots = [
        (0.14, -0.12, 0.42, 0.046, 3),
        (-0.13, -0.10, 0.58, 0.042, 3),
        (0.11, 0.13, 0.72, 0.044, 4),
        (-0.12, 0.10, 0.34, 0.038, 4),
        (0.06, -0.16, 0.88, 0.038, 3),
    ]
    for fx, fy, fz, fr, fm in fruit_spots:
        add_cyl_between(bm, (fx * 0.4, fy * 0.4, fz + 0.08), (fx, fy, fz + fr * 0.7), 0.004, 0.003, segs=4, mat_idx=1)
        verts = add_sphere(bm, (fx, fy, fz), fr, fr, fr * 0.82, u_seg=10, v_seg=7, mat_idx=fm)
        for v in verts:
            ang = math.atan2(v.co.y - fy, v.co.x - fx)
            rib = 1.0 + 0.09 * math.cos(ang * 5.0)
            v.co.x = fx + (v.co.x - fx) * rib
            v.co.y = fy + (v.co.y - fy) * rib
        # Star calyx cap
        for c_i in range(5):
            ca = (c_i / 5.0) * math.pi * 2.0
            add_leaf_blade(bm, (fx, fy, fz + fr * 0.78), (math.cos(ca), math.sin(ca), 0.12), (0, 0, 1), fr * 0.75, 0.018, arch=0.01, cup=0.0, mat_idx=2, segs=2)

    # Small yellow tomato blossoms near top
    for i in range(4):
        az = i * 1.6 + 0.4
        add_sphere(bm, (math.cos(az) * 0.14, math.sin(az) * 0.14, 0.96 + (i % 2) * 0.10), 0.018, 0.018, 0.008, u_seg=6, v_seg=4, mat_idx=5)

    link_obj("TanamanTomat_Mesh", bm, mats, parent=root, uv_scale=2.2)
    return root


def build_tanaman_cabe():
    root = make_empty("TanamanCabe")
    bm = bmesh.new()

    stem_mat = make_mat("CabeStem", (0.28, 0.34, 0.16), roughness=0.80)
    leaf_mat = make_mat("CabeLeaf", (0.14, 0.42, 0.12), roughness=0.58)
    red_mat = make_mat("CabeRed", (0.86, 0.07, 0.05), roughness=0.14, coat=0.90)
    green_mat = make_mat("CabeGreen", (0.32, 0.62, 0.10), roughness=0.16, coat=0.82)
    flower_mat = make_mat("CabeFlower", (0.96, 0.97, 0.92), roughness=0.45)
    mats = [stem_mat, leaf_mat, red_mat, green_mat, flower_mat]

    # Branching woody stem
    add_cyl_between(bm, (0, 0, 0), (0, 0, 0.24), 0.016, 0.012, segs=6, mat_idx=0)
    for b in range(5):
        az = b * (math.pi * 2.0 / 5.0) + 0.3
        b_mid = (math.cos(az) * 0.11, math.sin(az) * 0.11, 0.42)
        b_top = (math.cos(az) * 0.20, math.sin(az) * 0.20, 0.68 + (b % 2) * 0.06)
        add_curved_tube(bm, [(0, 0, 0.22), b_mid, b_top], [0.011, 0.008, 0.004], segs=5, mat_idx=0)

        # Pointed tapered chili leaf sprays along branch
        for li in range(5):
            la = az + (li - 2) * 0.85
            lt = 0.28 + li * 0.17
            lo = Vector(b_mid).lerp(Vector(b_top), min(1.0, lt))
            ld = Vector((math.cos(la), math.sin(la), 0.32 - li * 0.08)).normalized()
            add_leaf_blade(bm, lo, ld, (0, 0, 1), 0.15, 0.068, arch=0.036, cup=0.012, mat_idx=1, segs=2)

        # Curved hanging glossy red & green cabe pods!
        for pi in range(2):
            pa = az + (pi - 0.5) * 0.9
            p_base = Vector(b_mid).lerp(Vector(b_top), 0.35 + pi * 0.38)
            p_mat = 2 if (b + pi) % 3 != 0 else 3
            ox, oy = math.cos(pa) * 0.04, math.sin(pa) * 0.04
            pod_pts = [
                (p_base.x, p_base.y, p_base.z),
                (p_base.x + ox * 0.9, p_base.y + oy * 0.9, p_base.z - 0.045),
                (p_base.x + ox * 1.4, p_base.y + oy * 1.4, p_base.z - 0.095),
                (p_base.x + ox * 1.0, p_base.y + oy * 1.0, p_base.z - 0.135),
            ]
            add_curved_tube(bm, pod_pts, [0.012, 0.011, 0.007, 0.002], segs=5, mat_idx=p_mat)

        # Tiny white chili blossom
        add_sphere(bm, (b_top[0] * 0.85, b_top[1] * 0.85, b_top[2] + 0.02), 0.014, 0.014, 0.007, u_seg=5, v_seg=4, mat_idx=4)

    link_obj("TanamanCabe_Mesh", bm, mats, parent=root, uv_scale=2.4)
    return root


def build_rumpun_kemangi():
    root = make_empty("RumpunKemangi")
    bm = bmesh.new()

    stem_mat = make_mat("KemangiStem", (0.28, 0.54, 0.18), roughness=0.68)
    leaf_mat = make_mat("KemangiLeaf", (0.30, 0.68, 0.18), roughness=0.50)
    raceme_mat = make_mat("KemangiFlower", (0.93, 0.90, 0.96), roughness=0.52)
    mats = [stem_mat, leaf_mat, raceme_mat]

    for s in range(7):
        az = s * (math.pi * 2.0 / 7.0)
        r = 0.03 if s == 0 else 0.11 + (s % 2) * 0.04
        tx = math.cos(az) * r
        ty = math.sin(az) * r
        sh = 0.42 if s == 0 else 0.30 + (s % 3) * 0.05
        add_curved_tube(bm, [(tx * 0.3, ty * 0.3, 0.0), (tx * 0.75, ty * 0.75, sh * 0.55), (tx, ty, sh)], [0.009, 0.007, 0.004], segs=5, mat_idx=0)
        # Tiered cupped oval basil leaf pairs
        for tier in range(4):
            tz = 0.09 + tier * (sh * 0.21)
            for pair in range(2):
                la = az + tier * 1.15 + pair * math.pi
                ld = Vector((math.cos(la), math.sin(la), 0.28)).normalized()
                lo = (tx * (tz / sh), ty * (tz / sh), tz)
                add_leaf_blade(bm, lo, ld, (0, 0, 1), 0.12 - tier * 0.014, 0.088 - tier * 0.008, arch=0.025, cup=0.022, mat_idx=1, segs=2)
        # Delicate tiered white/lavender flower spike raceme at top
        if s % 2 == 0:
            for fl in range(4):
                fz = sh + 0.018 + fl * 0.024
                fr = 0.016 - fl * 0.003
                add_sphere(bm, (tx, ty, fz), fr, fr, 0.014, u_seg=6, v_seg=4, mat_idx=2)

    link_obj("RumpunKemangi_Mesh", bm, mats, parent=root, uv_scale=2.6)
    return root


# =========================================================================
# 7. TIANG KAWAT BERDURI
# =========================================================================
def build_tiang_kawat_berduri():
    root = make_empty("TiangKawatBerduri")
    bm = bmesh.new()

    post_mat = make_mat("PostConcrete", (0.52, 0.49, 0.43), roughness=0.90, img=make_concrete_post_texture())
    iron_mat = make_mat("PostIron", (0.30, 0.24, 0.20), roughness=0.52, metallic=0.72)
    cap_mat = make_mat("PostSteelCap", (0.44, 0.48, 0.52), roughness=0.38, metallic=0.80)
    mats = [post_mat, iron_mat, cap_mat]

    # Chamfered octagonal concrete/wood post (1.35m tall, base Z=0)
    add_box(bm, 0, 0, 0.64, 0.115, 0.115, 1.28, mat_idx=0, bevel_w=0.016)
    # Angled galvanized top cap bracket
    add_box(bm, 0, 0, 1.30, 0.132, 0.132, 0.055, mat_idx=2, bevel_w=0.01)
    add_cyl_between(bm, (0, 0, 1.32), (0, -0.02, 1.38), 0.052, 0.016, segs=6, mat_idx=2)
    # 3 rusted iron wire-clamp insulators at Z = 0.36, 0.74, 1.12
    for wz in (0.36, 0.74, 1.12):
        add_box(bm, 0, 0, wz, 0.140, 0.140, 0.032, mat_idx=1, bevel_w=0.004)
        for sx in (-0.075, 0.075):
            add_cyl_between(bm, (sx, 0, wz), (sx * 1.18, 0, wz), 0.016, 0.016, segs=6, mat_idx=1)

    link_obj("TiangKawatBerduri_Mesh", bm, mats, parent=root, uv_scale=1.2)
    return root


# =========================================================================
# 8. KARUNG BERAS
# =========================================================================
def build_karung_beras():
    root = make_empty("KarungBeras")
    bm = bmesh.new()

    sack_mat = make_mat("BurlapRiceMat", (0.72, 0.62, 0.44), roughness=0.92, img=make_burlap_rice_texture())
    rope_mat = make_mat("SackRopeMat", (0.48, 0.34, 0.18), roughness=0.88)
    mats = [sack_mat, rope_mat]

    # Slumped pillow-shaped sack (0.48m W x 0.28m D x 0.68m H) with front-mapped label
    verts = add_sphere(bm, (0, 0, 0.34), 0.24, 0.145, 0.35, u_seg=14, v_seg=10, mat_idx=0)
    for v in verts:
        nz = (v.co.z - 0.34) / 0.35
        # Flat settled bottom, bulged belly, pinched top seam
        if nz < -0.75:
            v.co.z = max(0.0, v.co.z * 0.4)
        bulge = 1.0 + 0.16 * (1.0 - nz * nz) * (-0.3 if nz > 0.5 else 1.0)
        v.co.x *= bulge
        v.co.y *= 1.0 - 0.38 * max(0.0, nz) ** 2
    # Tied corner ears at top
    for sx in (-0.21, 0.21):
        add_sphere(bm, (sx, 0, 0.64), 0.048, 0.036, 0.042, u_seg=7, v_seg=5, mat_idx=0)
    # Stitched top seam rope
    add_cyl_between(bm, (-0.20, 0, 0.655), (0.20, 0, 0.655), 0.015, 0.015, segs=6, mat_idx=1)

    # Front UV projection so BERAS ROJOLELE label is crystal clear on -Y (+Z Three.js)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = np.clip((co.x / 0.52) + 0.5, 0.02, 0.98)
            v = np.clip(co.z / 0.68, 0.02, 0.98)
            loop[uv_layer].uv = (float(u), float(v))

    link_obj("KarungBeras_Mesh", bm, mats, parent=root, auto_uv=False)
    return root


# =========================================================================
# 9. ETALASE GORENGAN
# =========================================================================
def build_etalase_gorengan():
    root = make_empty("EtalaseGorengan")
    bm = bmesh.new()

    wood_mat = make_mat("EtalaseTeak", (0.34, 0.20, 0.10), roughness=0.68, img=make_wood_texture("TeakWood", (0.42, 0.26, 0.13), (0.24, 0.13, 0.06), 128))
    glass_mat = make_mat("EtalaseGlass", (0.86, 0.95, 0.98), roughness=0.06, alpha=0.22)
    tampah_mat = make_mat("TampahBamboo", (0.72, 0.56, 0.28), roughness=0.82)
    fry_dark = make_mat("GorenganGolden", (0.78, 0.44, 0.10), roughness=0.72)
    fry_light = make_mat("GorenganCrispy", (0.88, 0.62, 0.18), roughness=0.68)
    rawit_mat = make_mat("CabeRawitDish", (0.24, 0.62, 0.10), roughness=0.25)
    dish_mat = make_mat("SmallPlate", (0.90, 0.92, 0.90), roughness=0.22)
    mats = [wood_mat, glass_mat, tampah_mat, fry_dark, fry_light, rawit_mat, dish_mat]

    w, d, h = 1.18, 0.46, 0.56
    # Bottom frame + 4 bevelled corner posts + top cap
    add_box(bm, 0, 0, 0.025, w, d, 0.05, mat_idx=0, bevel_w=0.008)
    add_box(bm, 0, 0, h - 0.02, w, d * 0.86, 0.04, mat_idx=0, bevel_w=0.008)
    for sx in (-w * 0.48, w * 0.48):
        add_cyl_between(bm, (sx, -d * 0.46, 0.03), (sx, -d * 0.40, h - 0.02), 0.020, 0.020, segs=6, mat_idx=0)
        add_cyl_between(bm, (sx, d * 0.46, 0.03), (sx, d * 0.40, h - 0.02), 0.020, 0.020, segs=6, mat_idx=0)
    # 2 slatted shelves
    for sz in (0.06, 0.29):
        for s_i in (-0.12, 0.0, 0.12):
            add_box(bm, 0, s_i, sz, w - 0.06, 0.08, 0.018, mat_idx=0)
    # Angled transparent front glass + side panes
    add_box(bm, 0, -d * 0.43, h * 0.5, w - 0.05, 0.012, h - 0.08, mat_idx=1, rot=Euler((-0.10, 0, 0)))
    for sx in (-w * 0.48, w * 0.48):
        add_box(bm, sx, 0, h * 0.5, 0.012, d - 0.06, h - 0.08, mat_idx=1)

    # Woven bamboo tampah trays + golden pisang goreng, bakwan, tempe
    for tx, tz in ((-0.28, 0.08), (0.28, 0.08), (-0.28, 0.31), (0.22, 0.31)):
        add_cyl_between(bm, (tx, 0, tz), (tx, 0, tz + 0.024), 0.19, 0.20, segs=12, mat_idx=2)
        for p_i in range(5):
            pa = p_i * 1.25
            px = tx + math.cos(pa) * 0.08
            py = math.sin(pa) * 0.065
            add_box(bm, px, py, tz + 0.048 + (p_i % 2) * 0.022, 0.11, 0.065, 0.028, mat_idx=3 if p_i % 2 == 0 else 4, rot=Euler((0.1, 0.08, pa * 0.3)), bevel_w=0.008)

    # Green cabe rawit dish on top shelf
    add_cyl_between(bm, (0.45, 0.02, 0.305), (0.45, 0.02, 0.325), 0.068, 0.078, segs=10, mat_idx=6)
    for r_i in range(5):
        ra = r_i * 1.25
        add_cyl_between(bm, (0.45, 0.02, 0.332), (0.45 + math.cos(ra) * 0.04, 0.02 + math.sin(ra) * 0.04, 0.340), 0.008, 0.002, segs=5, mat_idx=5)

    link_obj("EtalaseGorengan_Mesh", bm, mats, parent=root, uv_scale=2.0)
    return root


# =========================================================================
# 10. KRAT BOTOL 90-AN
# =========================================================================
def build_krat_botol_90s():
    root = make_empty("KratBotol90s")
    bm = bmesh.new()

    crate_mat = make_mat("CrateRedPlastic", (0.76, 0.10, 0.08), roughness=0.40)
    emerald_mat = make_mat("BottleEmerald", (0.08, 0.44, 0.18), roughness=0.08, coat=0.95)
    amber_mat = make_mat("BottleAmber", (0.58, 0.28, 0.06), roughness=0.08, coat=0.95)
    cap_mat = make_mat("CrownCapMetal", (0.86, 0.88, 0.90), roughness=0.22, metallic=0.88)
    mats = [crate_mat, emerald_mat, amber_mat, cap_mat]

    cw, cd, ch = 0.48, 0.36, 0.24
    # Solid base & ribbed corner columns
    add_box(bm, 0, 0, 0.015, cw, cd, 0.03, mat_idx=0, bevel_w=0.005)
    for sx in (-cw * 0.48, cw * 0.48):
        for sy in (-cd * 0.48, cd * 0.48):
            add_box(bm, sx, sy, ch * 0.5, 0.035, 0.035, ch, mat_idx=0, bevel_w=0.006)
    # Upper & lower horizontal perimeter ribs (leaving handle cutout space)
    for rz in (0.08, 0.215):
        add_box(bm, 0, -cd * 0.48, rz, cw, 0.022, 0.042, mat_idx=0, bevel_w=0.004)
        add_box(bm, 0, cd * 0.48, rz, cw, 0.022, 0.042, mat_idx=0, bevel_w=0.004)
        add_box(bm, -cw * 0.48, 0, rz, 0.022, cd, 0.042, mat_idx=0, bevel_w=0.004)
        add_box(bm, cw * 0.48, 0, rz, 0.022, cd, 0.042, mat_idx=0, bevel_w=0.004)

    # 12 glossy glass soda bottles (4x3 grid) w/ metallic crown caps
    for ix in range(4):
        for iy in range(3):
            bx = -0.155 + ix * 0.103
            by = -0.102 + iy * 0.102
            bm_idx = 1 if (ix + iy) % 2 == 0 else 2
            add_cyl_between(bm, (bx, by, 0.03), (bx, by, 0.19), 0.034, 0.033, segs=8, mat_idx=bm_idx)
            add_cyl_between(bm, (bx, by, 0.19), (bx, by, 0.27), 0.033, 0.013, segs=8, mat_idx=bm_idx)
            add_cyl_between(bm, (bx, by, 0.27), (bx, by, 0.305), 0.013, 0.013, segs=8, mat_idx=bm_idx)
            add_cyl_between(bm, (bx, by, 0.305), (bx, by, 0.318), 0.016, 0.015, segs=8, mat_idx=3)

    link_obj("KratBotol90s_Mesh", bm, mats, parent=root, uv_scale=2.0)
    return root


# =========================================================================
# 11. GALON AIR (19L translucent aqua-blue polycarbonate)
# =========================================================================
def build_galon_air():
    root = make_empty("GalonAir")
    bm = bmesh.new()

    jug_mat = make_mat("GalonAquaBlue", (0.04, 0.56, 0.88), roughness=0.10, coat=0.95, alpha=0.80)
    cap_mat = make_mat("GalonBlueCap", (0.02, 0.28, 0.72), roughness=0.35)
    mats = [jug_mat, cap_mat]

    profile = [
        (0.125, 0.0), (0.135, 0.03), (0.135, 0.085), (0.122, 0.105),
        (0.135, 0.125), (0.135, 0.185), (0.120, 0.205), (0.135, 0.225),
        (0.135, 0.285), (0.118, 0.315), (0.132, 0.340), (0.095, 0.388),
        (0.042, 0.422), (0.032, 0.435), (0.032, 0.478),
    ]
    add_lathe(bm, profile, segs=16, mat_idx=0)
    # Sealed cap
    add_cyl_between(bm, (0, 0, 0.472), (0, 0, 0.498), 0.036, 0.036, segs=12, mat_idx=1)

    link_obj("GalonAir_Mesh", bm, mats, parent=root, uv_scale=2.0)
    return root


# =========================================================================
# 12. GEROBAK BAKSO 90-AN
# =========================================================================
def build_gerobak_bakso_90s():
    root = make_empty("GerobakBakso90s")
    bm = bmesh.new()

    wood_mat = make_mat("GerobakTeak", (0.38, 0.22, 0.11), roughness=0.65, img=make_wood_texture("GerobakWood", (0.48, 0.30, 0.15), (0.28, 0.16, 0.08), 256))
    blue_mat = make_mat("GerobakSkyBlue", (0.12, 0.56, 0.80), roughness=0.42)
    tire_mat = make_mat("GerobakTire", (0.10, 0.10, 0.11), roughness=0.85)
    steel_mat = make_mat("GerobakSteel", (0.82, 0.85, 0.88), roughness=0.18, metallic=0.92)
    glass_mat = make_mat("GerobakGlass", (0.86, 0.96, 0.98), roughness=0.06, alpha=0.22)
    bowl_mat = make_mat("BaksoBowl", (0.95, 0.95, 0.93), roughness=0.20)
    noodle_mat = make_mat("MieKuning", (0.95, 0.78, 0.18), roughness=0.62)
    sign_mat = make_mat("BaksoSignMat", (0.10, 0.45, 0.70), roughness=0.48, img=make_bakso_sign_texture())
    mats = [wood_mat, blue_mat, tire_mat, steel_mat, glass_mat, bowl_mat, noodle_mat, sign_mat]

    # Spoked wooden wheels (radius 0.36m, centered Z=0.36 -> touch ground Z=0!)
    wheel_r = 0.36
    for sy in (-0.42, 0.42):
        # Black rubber tire ring
        segs = 18
        for s in range(segs):
            a0 = (s / segs) * math.pi * 2.0
            a1 = ((s + 1) / segs) * math.pi * 2.0
            p0 = (math.cos(a0) * wheel_r, sy, wheel_r + math.sin(a0) * wheel_r)
            p1 = (math.cos(a1) * wheel_r, sy, wheel_r + math.sin(a1) * wheel_r)
            add_cyl_between(bm, p0, p1, 0.032, 0.032, segs=6, mat_idx=2)
        # Hub & 8 spokes
        add_cyl_between(bm, (0, sy - 0.04, wheel_r), (0, sy + 0.04, wheel_r), 0.055, 0.055, segs=8, mat_idx=0)
        for sp in range(8):
            ang = (sp / 8.0) * math.pi * 2.0
            add_cyl_between(bm, (0, sy, wheel_r), (math.cos(ang) * (wheel_r - 0.025), sy, wheel_r + math.sin(ang) * (wheel_r - 0.025)), 0.015, 0.015, segs=5, mat_idx=0)
    # Axle & front resting support leg
    add_cyl_between(bm, (0, -0.45, wheel_r), (0, 0.45, wheel_r), 0.024, 0.024, segs=6, mat_idx=2)
    for sy in (-0.30, 0.30):
        add_cyl_between(bm, (0.64, sy, 0.0), (0.64, sy, 0.40), 0.025, 0.025, segs=6, mat_idx=0)

    # Lower painted sky-blue wooden cart body (1.42m L x 0.72m D x 0.62m H)
    add_box(bm, 0.06, 0, 0.71, 1.42, 0.72, 0.62, mat_idx=1, bevel_w=0.018)
    # Bevelled teak trim framing & counter top
    add_box(bm, 0.06, 0, 1.04, 1.50, 0.80, 0.055, mat_idx=0, bevel_w=0.012)
    for sx in (-0.65, 0.77):
        for sy in (-0.36, 0.36):
            add_box(bm, sx, sy, 0.72, 0.06, 0.06, 0.68, mat_idx=0, bevel_w=0.006)
    # Rear push handles (-X side)
    for sy in (-0.30, 0.30):
        add_cyl_between(bm, (-0.64, sy, 0.92), (-1.02, sy, 0.96), 0.024, 0.022, segs=6, mat_idx=0)

    # Upper glass display cabinet (left half X: -0.58..0.18)
    cab_cx, cab_w = -0.20, 0.78
    for sx in (cab_cx - cab_w * 0.48, cab_cx + cab_w * 0.48):
        for sy in (-0.32, 0.32):
            add_box(bm, sx, sy, 1.38, 0.042, 0.042, 0.64, mat_idx=0, bevel_w=0.005)
    add_box(bm, cab_cx, -0.32, 1.38, cab_w, 0.012, 0.58, mat_idx=4)
    add_box(bm, cab_cx, 0.32, 1.38, cab_w, 0.012, 0.58, mat_idx=4)
    add_box(bm, cab_cx - cab_w * 0.48, 0, 1.38, 0.012, 0.62, 0.58, mat_idx=4)
    # Sloped wooden canopy roof across full upper cart
    add_box(bm, 0.04, 0, 1.72, 1.56, 0.86, 0.06, mat_idx=0, bevel_w=0.01)

    # Stacked bowls & yellow mie inside glass display
    for i in range(4):
        add_cyl_between(bm, (-0.42, 0.04, 1.075 + i * 0.036), (-0.42, 0.04, 1.11 + i * 0.036), 0.062, 0.088, segs=10, mat_idx=5)
    add_sphere(bm, (-0.08, -0.02, 1.15), 0.14, 0.12, 0.08, u_seg=10, v_seg=7, mat_idx=6)

    # Stainless steel dandang soup pot + lid + ladle (right half X: 0.44)
    add_cyl_between(bm, (0.44, 0, 1.06), (0.44, 0, 1.44), 0.22, 0.22, segs=16, mat_idx=3)
    add_cyl_between(bm, (0.44, 0, 1.44), (0.44, 0, 1.475), 0.235, 0.21, segs=16, mat_idx=3)
    add_sphere(bm, (0.44, 0, 1.495), 0.035, 0.035, 0.028, u_seg=8, v_seg=6, mat_idx=0)
    # Ladle handle sticking out
    add_cyl_between(bm, (0.52, -0.04, 1.42), (0.64, -0.14, 1.62), 0.008, 0.007, segs=5, mat_idx=3)

    # Separate signboard mesh so its UV maps 1:1 to BaksoSignTex
    link_obj("GerobakBakso90s_Body", bm, mats, parent=root, uv_scale=1.1)

    sbm = bmesh.new()
    # Front signboard facing -Y (+Z Three.js)
    add_box(sbm, 0.04, -0.45, 1.66, 1.38, 0.04, 0.34, mat_idx=0)
    uv_layer = sbm.loops.layers.uv.verify()
    for f in sbm.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = np.clip((co.x - (0.04 - 0.69)) / 1.38, 0.0, 1.0)
            v = np.clip((co.z - (1.66 - 0.17)) / 0.34, 0.0, 1.0)
            loop[uv_layer].uv = (float(u), float(v))
    link_obj("GerobakBakso90s_Sign", sbm, [sign_mat], parent=root, auto_uv=False)
    return root


# =========================================================================
# MAIN BUILD + EXPORT + ROUND-TRIP VERIFICATION
# =========================================================================
def build_all():
    reset_scene()

    # Shared chicken materials (keep hen plumage warm-neutral so Three.js can tint variants!)
    rooster_tex = make_feather_texture("RoosterPlumage", (0.76, 0.24, 0.08), (0.34, 0.08, 0.04))
    hen_tex = make_feather_texture("HenPlumage", (0.94, 0.91, 0.86), (0.72, 0.68, 0.62))
    chick_tex = make_feather_texture("ChickPlumage", (0.99, 0.84, 0.16), (0.86, 0.66, 0.08))

    comb_mat = make_mat("ChickenComb", (0.84, 0.09, 0.09), roughness=0.45)
    beak_mat = make_mat("ChickenBeak", (0.96, 0.66, 0.08), roughness=0.42)
    eye_mat = make_mat("ChickenEye", (0.04, 0.04, 0.05), roughness=0.08, coat=0.9)
    leg_mat = make_mat("ChickenLeg", (0.90, 0.70, 0.10), roughness=0.52)
    rooster_tail_mat = make_mat("RoosterTail", (0.05, 0.24, 0.18), roughness=0.28, metallic=0.35, coat=0.6)

    rooster_mat = make_mat("PlumageRooster", (0.72, 0.22, 0.08), roughness=0.76, img=rooster_tex)
    hen_mat = make_mat("PlumageHen", (0.92, 0.88, 0.82), roughness=0.80, img=hen_tex)
    chick_mat = make_mat("PlumageChick", (0.98, 0.82, 0.14), roughness=0.86, img=chick_tex)

    build_chicken("AyamJago", "rooster", [rooster_mat, comb_mat, beak_mat, eye_mat, rooster_tail_mat, leg_mat])
    build_chicken("AyamBetina", "hen", [hen_mat, comb_mat, beak_mat, eye_mat, hen_mat, leg_mat])
    build_chicken("AnakAyam", "chick", [chick_mat, comb_mat, beak_mat, eye_mat, chick_mat, leg_mat])

    build_tanaman_tomat()
    build_tanaman_cabe()
    build_rumpun_kemangi()
    build_tiang_kawat_berduri()
    build_karung_beras()
    build_etalase_gorengan()
    build_krat_botol_90s()
    build_galon_air()
    build_gerobak_bakso_90s()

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
    print(f"[farm_shop_glbs] Exported {OUT_PATH} ({size_kb:.1f} KB / {size_kb/1024:.2f} MB)")


def verify_round_trip():
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=OUT_PATH)
    expected = [
        "AyamJago", "AyamBetina", "AnakAyam", "TanamanTomat", "TanamanCabe", "RumpunKemangi",
        "TiangKawatBerduri", "KarungBeras", "EtalaseGorengan", "KratBotol90s", "GalonAir", "GerobakBakso90s",
    ]
    print("\n=== BLENDER ROUND-TRIP VERIFICATION ===")
    total_tris = 0
    for name in expected:
        root = bpy.data.objects.get(name)
        assert root is not None, f"MISSING TOP-LEVEL ASSET: {name}"
        meshes = [o for o in [root, *root.children_recursive] if o.type == "MESH"]
        assert len(meshes) > 0, f"NO MESHES UNDER: {name}"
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
        print(f"  {name:<18} meshes={len(meshes):2d} tris={tris:5d} dims=({dims.x:.2f}, {dims.y:.2f}, {dims.z:.2f})m uv={has_uv} mat={has_mat}")
    size_mb = os.path.getsize(OUT_PATH) / (1024 * 1024)
    print(f"TOTAL_TRIS={total_tris}  SIZE={size_mb:.2f} MB")
    assert size_mb < 2.5, f"GLB exceeds 2.5 MB limit: {size_mb:.2f} MB"
    print("ROUND-TRIP AUDIT PASSED!\n")


if __name__ == "__main__":
    build_all()
    verify_round_trip()
