"""
Blender 5.3 script: Builds 100% real-world meter-scale (1 unit = 1m) sculpted PBR 1990s Pasar pack:
  public/models/pasar_90s_pack.glb

Top-level assets (ground level Z=0, front faces -Y Blender -> +Z Three.js):
  1.  GapuraPasar90s         (festive 90s Pasar Sore archway, clay tile mini-roof, umbul poles, signboard)
  2.  LosPasarInpres         (classic open concrete/zinc Pasar Inpres pavilion, wooden tables, baskets, bulbs)
  3.  TendaTerpalBiru        (blue-orange striped tarpaulin stall, bamboo frame, fruit pyramids, kresek bags)
  4.  TendaTerpalMerah       (red-cream striped tarpaulin stall, tampah spice/chili trays, hanging scale)
  5.  GerobakEsCendol90s     (green wooden cendol/es lilin cart, glass jars, rainbow market parasol, sign)
  6.  GerobakSateKakiLima    (sate & martabak pushcart, glowing charcoal anglo, glass showcase, checkered cloth)
  7.  Becak90s               (iconic 3-wheeled teal & yellow Indonesian becak, folded canopy, spoked wheels)
  8.  SepedaOnthelKeranjang  (vintage black onthel bicycle with woven rattan market baskets & veggies)
  9.  KiosJajanan90s         (90s snack & cassette stall, toples kerupuk, rencengan snacks, silver boombox)
  10. PayungPasarTampah      (rainbow market parasol shading woven tampah baskets & plastic stools)
  11. WargaIbuBelanja        (stylized 90s market shopper Ibu in kebaya, batik sarong & market basket)
  12. WargaPedagangPasar     (stylized 90s market vendor Bapak with peci/caping & bamboo fan)
  13. PapanIklanPasar90s     (retro 90s hand-painted wooden/tin market billboard)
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
OUT_PATH = os.path.join(OUT_DIR, "pasar_90s_pack.glb")
os.makedirs(OUT_DIR, exist_ok=True)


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
# PROCEDURAL 1990s PASAR PBR TEXTURES
# =========================================================================
def tex_terpal_stripe(name, col_a, col_b, stripes=10, size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    band = (np.floor(x * stripes) % 2.0)
    weave = 0.94 + 0.06 * np.sin(x * size * 1.4) * np.sin(y * size * 1.4)
    grime = 1.0 - 0.14 * np.exp(-((y - 0.12) ** 2) * 16.0)
    arr = np.zeros((size, size, 3), dtype=np.float32)
    for c in range(3):
        arr[:, :, c] = (col_a[c] * (1.0 - band) + col_b[c] * band) * weave * grime
    return make_img(name, arr)


def tex_zinc_rust(size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    ridge = 0.5 + 0.5 * np.sin(x * 2.0 * math.pi * 14.0)
    rng = np.random.default_rng(199722)
    rust = np.clip((np.sin(x * 13.0 + y * 9.0) * 0.5 + 0.5) * 0.45 + rng.normal(0, 0.08, (size, size)) - 0.12, 0.0, 0.75)
    base = 0.42 + 0.24 * ridge
    r = base * (1.0 - rust) + 0.48 * rust
    g = base * (1.0 - rust) + 0.24 * rust
    b = (base + 0.04) * (1.0 - rust) + 0.12 * rust
    return make_img("PasarZincTex", np.stack([r, g, b], axis=-1))


def tex_clay_tiles(size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    r_idx = np.floor(y * 8.0)
    v = (y * 8.0) % 1.0
    u = (x * 8.0 + (r_idx % 2) * 0.5) % 1.0
    shade = 0.78 + 0.20 * np.sin(u * math.pi) - 0.22 * (v < 0.14)
    rng = np.random.default_rng(199733)
    var = rng.uniform(0.92, 1.06, (size, size))
    arr = np.stack([0.62 * shade * var, 0.25 * shade * var, 0.13 * shade * var], axis=-1)
    return make_img("PasarClayTex", arr)


def tex_woven_rattan(size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    ix = np.floor(x * 16.0)
    iy = np.floor(y * 16.0)
    checker = ((ix + iy) % 2.0)
    u = (x * 16.0) % 1.0
    v = (y * 16.0) % 1.0
    weave = 0.78 + 0.22 * np.where(checker > 0.5, np.sin(u * math.pi), np.sin(v * math.pi))
    arr = np.stack([0.72 * weave, 0.54 * weave, 0.30 * weave], axis=-1)
    return make_img("PasarRattanTex", arr)


def tex_batik_skirt(size=128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    pat = np.sin((x + y) * 24.0) * np.cos((x - y) * 24.0)
    dots = (pat > 0.35).astype(np.float32)
    r = 0.28 * (1.0 - dots) + 0.84 * dots
    g = 0.14 * (1.0 - dots) + 0.62 * dots
    b = 0.08 * (1.0 - dots) + 0.26 * dots
    return make_img("PasarBatikTex", np.stack([r, g, b], axis=-1))


def tex_signboard(name, title, subtitle, bg, border, title_col, sub_col=(0.99, 0.94, 0.76), w=384, h=128):
    img = np.zeros((h, w, 3), dtype=np.float32)
    img[:, :] = bg
    img[:7, :] = border
    img[-7:, :] = border
    img[:, :7] = border
    img[:, -7:] = border
    rng = np.random.default_rng(abs(hash(name)) % 100000)
    img = np.clip(img + rng.normal(0.0, 0.018, img.shape), 0.0, 1.0)
    draw_text(img, title, w * 0.5, 22, 4, title_col)
    if subtitle:
        draw_text(img, subtitle, w * 0.5, 76, 3, sub_col)
    return make_img(name, img)


# =========================================================================
# BMESH HELPERS
# =========================================================================
def add_box(bm, cx, cy, cz, sx, sy, sz, mat_idx=0, rot_euler=(0, 0, 0), bevel_w=0.0):
    m = Matrix.Translation((cx, cy, cz)) @ Euler(rot_euler, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = ret["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_idx
        f.smooth = False
    if bevel_w > 0.0:
        edges = list({e for f in faces for e in f.edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel_w, segments=1, affect="EDGES", clamp_overlap=True)


def add_cyl_between(bm, p0, p1, r0, r1=None, segs=8, mat_idx=0, smooth=True):
    if r1 is None:
        r1 = r0
    v0 = Vector(p0)
    v1 = Vector(p1)
    dv = v1 - v0
    length = dv.length
    if length < 1e-5:
        return
    mid = (v0 + v1) * 0.5
    q = Vector((0, 0, 1)).rotation_difference(dv.normalized())
    mat = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=mat
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
            f.smooth = smooth


def add_sphere(bm, cx, cy, cz, r, mat_idx=0, segs=8, rings=6, scale=(1, 1, 1)):
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    ret = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r, matrix=mat)
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
            f.smooth = True


def add_wheel(bm, cx, cy, cz, radius, thickness, axis="X", mat_tire=0, mat_rim=1, spokes=6):
    # Axis X means wheel rolls along Y (standard side wheel), axis Y means along X
    if axis == "X":
        p0 = (cx - thickness * 0.5, cy, cz)
        p1 = (cx + thickness * 0.5, cy, cz)
    else:
        p0 = (cx, cy - thickness * 0.5, cz)
        p1 = (cx, cy + thickness * 0.5, cz)
    add_cyl_between(bm, p0, p1, radius, radius, segs=14, mat_idx=mat_tire, smooth=True)
    if axis == "X":
        add_cyl_between(bm, (cx - thickness * 0.58, cy, cz), (cx + thickness * 0.58, cy, cz), radius * 0.68, radius * 0.68, segs=12, mat_idx=mat_rim, smooth=True)
        add_cyl_between(bm, (cx - thickness * 0.8, cy, cz), (cx + thickness * 0.8, cy, cz), radius * 0.16, radius * 0.16, segs=8, mat_idx=mat_tire, smooth=True)
    else:
        add_cyl_between(bm, (cx, cy - thickness * 0.58, cz), (cx, cy + thickness * 0.58, cz), radius * 0.68, radius * 0.68, segs=12, mat_idx=mat_rim, smooth=True)
        add_cyl_between(bm, (cx, cy - thickness * 0.8, cz), (cx, cy + thickness * 0.8, cz), radius * 0.16, radius * 0.16, segs=8, mat_idx=mat_tire, smooth=True)


def add_box_uvs(bm, scale=1.0):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)


def link_obj(name, bm, mats, parent=None, uv_scale=0.6):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    add_box_uvs(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name + "_Data")
    bm.to_mesh(mesh)
    bm.free()
    for m in mats:
        mesh.materials.append(m)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def make_empty(name):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.5
    bpy.context.scene.collection.objects.link(e)
    return e


def add_sign_mesh(name, parent, mat, cx, cy, cz, w, h, rot_z=0.0):
    bm = bmesh.new()
    hw, hh = w * 0.5, h * 0.5
    v0 = bm.verts.new((-hw, 0, -hh))
    v1 = bm.verts.new((hw, 0, -hh))
    v2 = bm.verts.new((hw, 0, hh))
    v3 = bm.verts.new((-hw, 0, hh))
    f = bm.faces.new((v0, v1, v2, v3))
    uv = bm.loops.layers.uv.verify()
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop, uv_c in zip(f.loops, uvs):
        loop[uv].uv = uv_c
    # Back face so visible from both sides
    v0b = bm.verts.new((hw, 0.02, -hh))
    v1b = bm.verts.new((-hw, 0.02, -hh))
    v2b = bm.verts.new((-hw, 0.02, hh))
    v3b = bm.verts.new((hw, 0.02, hh))
    fb = bm.faces.new((v0b, v1b, v2b, v3b))
    for loop, uv_c in zip(fb.loops, uvs):
        loop[uv].uv = uv_c
    mesh = bpy.data.meshes.new(name + "_Data")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (cx, cy, cz)
    obj.rotation_euler = (0.0, 0.0, rot_z)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    return obj


def add_market_parasol(bm, cx, cy, base_z, height, radius, mat_pole, panel_mats):
    add_cyl_between(bm, (cx, cy, base_z), (cx, cy, base_z + height), 0.026, 0.022, segs=8, mat_idx=mat_pole)
    n_panels = 8
    top_z = base_z + height + 0.14
    rim_z = base_z + height - 0.34
    for i in range(n_panels):
        a0 = (i / n_panels) * math.pi * 2.0
        a1 = ((i + 1) / n_panels) * math.pi * 2.0
        v_top = bm.verts.new((cx, cy, top_z))
        v_a = bm.verts.new((cx + math.cos(a0) * radius, cy + math.sin(a0) * radius, rim_z))
        v_b = bm.verts.new((cx + math.cos(a1) * radius, cy + math.sin(a1) * radius, rim_z))
        f = bm.faces.new((v_top, v_a, v_b))
        f.material_index = panel_mats[i % len(panel_mats)]
        f.smooth = False
        # Underside face so no backface holes looking up
        v_top2 = bm.verts.new((cx, cy, top_z - 0.02))
        v_a2 = bm.verts.new((cx + math.cos(a0) * radius, cy + math.sin(a0) * radius, rim_z - 0.02))
        v_b2 = bm.verts.new((cx + math.cos(a1) * radius, cy + math.sin(a1) * radius, rim_z - 0.02))
        f2 = bm.faces.new((v_top2, v_b2, v_a2))
        f2.material_index = panel_mats[i % len(panel_mats)]
        f2.smooth = False


def build_all():
    reset_scene()

    # Shared PBR Materials
    wood = make_mat("PasarWood", (0.44, 0.28, 0.16), roughness=0.82)
    wood_dark = make_mat("PasarWoodDark", (0.28, 0.17, 0.09), roughness=0.84)
    bamboo = make_mat("PasarBamboo", (0.72, 0.58, 0.32), roughness=0.72)
    rattan = make_mat("PasarRattan", (0.72, 0.54, 0.30), roughness=0.80, img=tex_woven_rattan())
    clay = make_mat("PasarClayRoof", (0.62, 0.25, 0.13), roughness=0.80, img=tex_clay_tiles())
    zinc = make_mat("PasarZincRoof", (0.50, 0.52, 0.54), roughness=0.56, metallic=0.45, img=tex_zinc_rust())
    concrete = make_mat("PasarConcrete", (0.64, 0.62, 0.57), roughness=0.92)
    cream = make_mat("PasarCream", (0.91, 0.86, 0.74), roughness=0.84)
    teal = make_mat("PasarTeal", (0.10, 0.48, 0.50), roughness=0.55, coat=0.3)
    green_cart = make_mat("PasarGreenCart", (0.11, 0.52, 0.28), roughness=0.50, coat=0.35)
    red_paint = make_mat("PasarRed", (0.78, 0.15, 0.14), roughness=0.52, coat=0.25)
    yellow_paint = make_mat("PasarYellow", (0.94, 0.72, 0.12), roughness=0.48, coat=0.25)
    blue_paint = make_mat("PasarBlue", (0.14, 0.36, 0.76), roughness=0.52, coat=0.25)
    orange_fruit = make_mat("PasarOrange", (0.94, 0.46, 0.08), roughness=0.42)
    green_veg = make_mat("PasarVeg", (0.20, 0.56, 0.18), roughness=0.68)
    melon = make_mat("PasarMelon", (0.12, 0.38, 0.14), roughness=0.36, coat=0.3)
    tire_black = make_mat("PasarTire", (0.10, 0.10, 0.11), roughness=0.84)
    metal_chrome = make_mat("PasarChrome", (0.80, 0.82, 0.86), roughness=0.25, metallic=0.85)
    glass = make_mat("PasarGlass", (0.85, 0.94, 0.98), roughness=0.10, alpha=0.38)
    bulb_glow = make_mat("PasarBulbGlow", (1.0, 0.88, 0.55), roughness=0.2, emission=(1.0, 0.78, 0.32), emission_strength=2.2)
    ember_glow = make_mat("PasarEmberGlow", (0.95, 0.22, 0.04), roughness=0.6, emission=(1.0, 0.32, 0.04), emission_strength=2.6)
    terpal_blue = make_mat("PasarTerpalBlue", (0.14, 0.38, 0.76), roughness=0.55, img=tex_terpal_stripe("TerpalBlueTex", (0.12, 0.34, 0.74), (0.92, 0.44, 0.10), stripes=10))
    terpal_red = make_mat("PasarTerpalRed", (0.78, 0.16, 0.16), roughness=0.55, img=tex_terpal_stripe("TerpalRedTex", (0.78, 0.16, 0.15), (0.96, 0.92, 0.82), stripes=10))
    cloth_check = make_mat("PasarClothCheck", (0.18, 0.42, 0.72), roughness=0.80, img=tex_terpal_stripe("ClothCheckTex", (0.16, 0.42, 0.74), (0.95, 0.95, 0.92), stripes=12))
    skin_warm = make_mat("PasarSkin", (0.74, 0.52, 0.36), roughness=0.72)
    hair_dark = make_mat("PasarHair", (0.09, 0.07, 0.06), roughness=0.78)
    batik = make_mat("PasarBatik", (0.45, 0.25, 0.12), roughness=0.82, img=tex_batik_skirt())
    kebaya_pink = make_mat("PasarKebaya", (0.86, 0.34, 0.46), roughness=0.74)
    shirt_blue = make_mat("PasarShirtBlue", (0.20, 0.50, 0.72), roughness=0.76)

    # ------------------------------------------------------------------
    # 1. GapuraPasar90s (Welcome archway to Pasar Sore RT 04, 5.4m wide)
    # ------------------------------------------------------------------
    root = make_empty("GapuraPasar90s")
    bm = bmesh.new()
    mats = [cream, red_paint, clay, wood_dark, bamboo, yellow_paint, bulb_glow]
    for sx in (-2.45, 2.45):
        # Plinth & main column
        add_box(bm, sx, 0, 0.15, 0.86, 0.86, 1.10, mat_idx=1, bevel_w=0.02)
        add_box(bm, sx, 0, 1.95, 0.62, 0.62, 2.60, mat_idx=0, bevel_w=0.02)
        add_box(bm, sx, 0, 3.30, 0.78, 0.78, 0.20, mat_idx=1, bevel_w=0.015)
        # Decorative red-white horizontal accent stripes
        add_box(bm, sx, 0, 1.25, 0.66, 0.66, 0.16, mat_idx=1)
        add_box(bm, sx, 0, 2.55, 0.66, 0.66, 0.16, mat_idx=5)
        # Flanking bamboo umbul-umbul poles
        px = sx + (0.68 if sx > 0 else -0.68)
        add_cyl_between(bm, (px, -0.1, -0.2), (px, -0.1, 4.4), 0.04, 0.026, segs=7, mat_idx=4)
        add_box(bm, px + (0.28 if sx > 0 else -0.28), -0.1, 3.45, 0.52, 0.03, 1.45, mat_idx=1)
        add_box(bm, px + (0.28 if sx > 0 else -0.28), -0.1, 2.15, 0.44, 0.03, 1.05, mat_idx=5)
    # Overhead arch beam & pitched clay mini-roof
    add_box(bm, 0, 0, 3.55, 5.65, 0.52, 0.54, mat_idx=0, bevel_w=0.02)
    add_box(bm, 0, 0, 3.85, 5.85, 0.64, 0.14, mat_idx=3)
    # Pitched double-slope tile roof cap
    add_box(bm, 0, -0.32, 4.24, 6.25, 0.88, 0.12, mat_idx=2, rot_euler=(0.42, 0, 0))
    add_box(bm, 0, 0.32, 4.24, 6.25, 0.88, 0.12, mat_idx=2, rot_euler=(-0.42, 0, 0))
    add_box(bm, 0, 0, 4.52, 6.32, 0.18, 0.18, mat_idx=2)
    # Warm incandescent gate lamps
    for lx in (-1.75, 0.0, 1.75):
        add_cyl_between(bm, (lx, -0.28, 3.28), (lx, -0.28, 3.04), 0.012, 0.012, segs=6, mat_idx=3)
        add_sphere(bm, lx, -0.28, 2.98, 0.09, mat_idx=6, segs=8, rings=6)
    link_obj("GapuraPasar90s_Mesh", bm, mats, parent=root, uv_scale=0.5)
    sign_gate = make_mat(
        "SignGapuraPasar",
        (0.68, 0.12, 0.12),
        roughness=0.50,
        img=tex_signboard("SignGapuraPasarTex", "PASAR SORE 1997", "KAMPUNG RT 04 - RW 02", (0.64, 0.10, 0.11), (0.98, 0.82, 0.25), (1.0, 0.96, 0.72)),
    )
    add_sign_mesh("GapuraPasar90s_Sign", root, sign_gate, 0, -0.28, 3.55, 4.35, 0.92)

    # ------------------------------------------------------------------
    # 2. LosPasarInpres (Open-sided 1990s market pavilion, 6.8m x 4.2m)
    # ------------------------------------------------------------------
    root = make_empty("LosPasarInpres")
    bm = bmesh.new()
    mats = [concrete, teal, zinc, wood, rattan, green_veg, orange_fruit, red_paint, bulb_glow]
    add_box(bm, 0, 0, -0.18, 7.0, 4.4, 0.76, mat_idx=0)
    # 6 teal columns
    for px in (-3.15, 0.0, 3.15):
        for py in (-1.85, 1.85):
            add_box(bm, px, py, 1.52, 0.22, 0.22, 2.68, mat_idx=1)
    # Gable truss & corrugated zinc roof
    add_box(bm, 0, -1.85, 2.86, 6.8, 0.16, 0.18, mat_idx=3)
    add_box(bm, 0, 1.85, 2.86, 6.8, 0.16, 0.18, mat_idx=3)
    add_box(bm, 0, -1.25, 3.38, 7.55, 2.65, 0.10, mat_idx=2, rot_euler=(0.30, 0, 0))
    add_box(bm, 0, 1.25, 3.38, 7.55, 2.65, 0.10, mat_idx=2, rot_euler=(-0.30, 0, 0))
    add_box(bm, 0, 0, 3.82, 7.60, 0.22, 0.14, mat_idx=2)
    # 2 long vendor wooden tables with colorful produce baskets
    for tx in (-1.65, 1.65):
        add_box(bm, tx, -0.35, 0.92, 2.65, 1.15, 0.08, mat_idx=3)
        for lx in (-1.15, 1.15):
            for ly in (-0.45, 0.45):
                add_box(bm, tx + lx, -0.35 + ly, 0.52, 0.10, 0.10, 0.76, mat_idx=3)
        # Baskets of veggies/fruits
        for bi, bx in enumerate((-0.85, 0.0, 0.85)):
            add_cyl_between(bm, (tx + bx, -0.35, 0.96), (tx + bx, -0.35, 1.14), 0.26, 0.34, segs=9, mat_idx=4)
            produce_mat = 5 if bi == 0 else (6 if bi == 1 else 7)
            for pi in range(4):
                ang = pi * 1.57
                add_sphere(bm, tx + bx + math.cos(ang) * 0.11, -0.35 + math.sin(ang) * 0.11, 1.16, 0.10, mat_idx=produce_mat, segs=6, rings=5)
            add_sphere(bm, tx + bx, -0.35, 1.24, 0.10, mat_idx=produce_mat, segs=6, rings=5)
    # 3 hanging market incandescent bulbs
    for lx in (-2.0, 0.0, 2.0):
        add_cyl_between(bm, (lx, -0.4, 3.45), (lx, -0.4, 2.48), 0.012, 0.012, segs=5, mat_idx=3)
        add_sphere(bm, lx, -0.4, 2.42, 0.09, mat_idx=8, segs=8, rings=6)
    link_obj("LosPasarInpres_Mesh", bm, mats, parent=root, uv_scale=0.45)
    sign_los = make_mat(
        "SignLosPasar",
        (0.08, 0.36, 0.38),
        roughness=0.55,
        img=tex_signboard("SignLosPasarTex", "LOS PASAR INPRES", "SAYUR - BUAH - REMPAH", (0.08, 0.36, 0.38), (0.98, 0.84, 0.30), (1.0, 0.98, 0.86)),
    )
    add_sign_mesh("LosPasarInpres_Sign", root, sign_los, 0, -2.02, 2.88, 3.45, 0.72)

    # ------------------------------------------------------------------
    # 3. TendaTerpalBiru (Blue-orange striped tarpaulin fruit stall)
    # ------------------------------------------------------------------
    root = make_empty("TendaTerpalBiru")
    bm = bmesh.new()
    mats = [bamboo, wood, terpal_blue, rattan, orange_fruit, melon, yellow_paint, red_paint, bulb_glow]
    for sx in (-1.45, 1.45):
        add_cyl_between(bm, (sx, -1.05, -0.25), (sx, -1.05, 2.38), 0.042, 0.036, segs=7, mat_idx=0)
        add_cyl_between(bm, (sx, 1.05, -0.25), (sx, 1.05, 2.02), 0.042, 0.036, segs=7, mat_idx=0)
    add_cyl_between(bm, (-1.55, -1.05, 2.38), (1.55, -1.05, 2.38), 0.036, 0.036, segs=7, mat_idx=0)
    add_cyl_between(bm, (-1.55, 1.05, 2.02), (1.55, 1.05, 2.02), 0.036, 0.036, segs=7, mat_idx=0)
    # Slanted blue-orange tarpaulin canopy
    add_box(bm, 0, 0, 2.24, 3.45, 2.65, 0.06, mat_idx=2, rot_euler=(-0.18, 0, 0))
    # Front drape skirt
    add_box(bm, 0, -1.26, 2.24, 3.45, 0.05, 0.36, mat_idx=2)
    # Display table & fruit pyramids (oranges, watermelons, bananas)
    add_box(bm, 0, -0.25, 0.80, 2.65, 1.10, 0.07, mat_idx=1)
    for lx in (-1.18, 1.18):
        for ly in (-0.42, 0.42):
            add_box(bm, lx, -0.25 + ly, 0.40, 0.08, 0.08, 0.80, mat_idx=1)
    # Fruit crates & pyramids
    add_box(bm, -0.78, -0.25, 0.94, 0.78, 0.72, 0.22, mat_idx=3)
    for ox in (-0.98, -0.78, -0.58):
        for oy in (-0.42, -0.12):
            add_sphere(bm, ox, oy, 1.10, 0.09, mat_idx=4, segs=6, rings=5)
    add_sphere(bm, -0.78, -0.27, 1.24, 0.09, mat_idx=4, segs=6, rings=5)
    # Watermelons center
    for wx, wy in ((0.0, -0.40), (0.24, -0.18), (-0.18, -0.14)):
        add_sphere(bm, wx, wy, 0.98, 0.16, mat_idx=5, segs=8, rings=6, scale=(1.1, 0.95, 0.92))
    # Yellow banana bunches right
    for bx in (0.72, 0.96):
        add_box(bm, bx, -0.25, 0.98, 0.24, 0.38, 0.18, mat_idx=6, rot_euler=(0.15, 0.2, 0.3))
    # Hanging colorful kresek plastic bags on front bar
    for ki, kx in enumerate((-0.85, -0.45, 0.55, 0.92)):
        add_box(bm, kx, -1.04, 1.98, 0.18, 0.08, 0.30, mat_idx=(7 if ki % 2 == 0 else 6))
    add_sphere(bm, 0.0, -0.55, 2.08, 0.085, mat_idx=8, segs=8, rings=6)
    link_obj("TendaTerpalBiru_Mesh", bm, mats, parent=root, uv_scale=0.6)

    # ------------------------------------------------------------------
    # 4. TendaTerpalMerah (Red-cream striped chili/rempah/kerupuk stall)
    # ------------------------------------------------------------------
    root = make_empty("TendaTerpalMerah")
    bm = bmesh.new()
    mats = [bamboo, wood, terpal_red, rattan, red_paint, green_veg, yellow_paint, metal_chrome, bulb_glow]
    for sx in (-1.45, 1.45):
        add_cyl_between(bm, (sx, -1.05, -0.25), (sx, -1.05, 2.38), 0.042, 0.036, segs=7, mat_idx=0)
        add_cyl_between(bm, (sx, 1.05, -0.25), (sx, 1.05, 2.02), 0.042, 0.036, segs=7, mat_idx=0)
    add_box(bm, 0, 0, 2.24, 3.45, 2.65, 0.06, mat_idx=2, rot_euler=(-0.18, 0, 0))
    add_box(bm, 0, -1.26, 2.24, 3.45, 0.05, 0.34, mat_idx=2)
    add_box(bm, 0, -0.22, 0.80, 2.60, 1.08, 0.07, mat_idx=1)
    for lx in (-1.15, 1.15):
        for ly in (-0.42, 0.42):
            add_box(bm, lx, -0.22 + ly, 0.40, 0.08, 0.08, 0.80, mat_idx=1)
    # 3 wide woven tampah trays with chili, greens & turmeric/kerupuk
    for tx, m_idx in ((-0.82, 4), (0.0, 5), (0.82, 6)):
        add_cyl_between(bm, (tx, -0.22, 0.84), (tx, -0.22, 0.92), 0.34, 0.38, segs=10, mat_idx=3)
        add_sphere(bm, tx, -0.22, 0.96, 0.25, mat_idx=m_idx, segs=8, rings=5, scale=(1.1, 1.0, 0.55))
    # Hanging vintage brass/metal spring scale (timbangan gantung)
    add_cyl_between(bm, (0.95, -0.95, 2.22), (0.95, -0.95, 1.72), 0.012, 0.012, segs=6, mat_idx=7)
    add_cyl_between(bm, (0.95, -0.95, 1.62), (0.95, -0.95, 1.72), 0.14, 0.14, segs=10, mat_idx=7)
    add_cyl_between(bm, (0.95, -0.95, 1.38), (0.95, -0.95, 1.44), 0.18, 0.14, segs=10, mat_idx=7)
    add_sphere(bm, -0.2, -0.55, 2.08, 0.085, mat_idx=8, segs=8, rings=6)
    link_obj("TendaTerpalMerah_Mesh", bm, mats, parent=root, uv_scale=0.6)

    # ------------------------------------------------------------------
    # 5. GerobakEsCendol90s (Emerald green 90s cendol & es lilin cart!)
    # ------------------------------------------------------------------
    root = make_empty("GerobakEsCendol90s")
    bm = bmesh.new()
    mats = [green_cart, wood, tire_black, metal_chrome, glass, green_veg, red_paint, yellow_paint, blue_paint, cream]
    # Cart body & push handles
    add_box(bm, 0, 0, 0.90, 1.56, 0.82, 0.72, mat_idx=0, bevel_w=0.015)
    add_box(bm, 0, 0, 1.28, 1.62, 0.88, 0.06, mat_idx=1)
    # Push handles on +X
    for hy in (-0.32, 0.32):
        add_cyl_between(bm, (0.76, hy, 1.04), (1.32, hy, 1.08), 0.025, 0.024, segs=6, mat_idx=1)
    # 2 big spoked wheels + 1 front support leg
    add_wheel(bm, 0.0, -0.48, 0.36, 0.36, 0.07, axis="Y", mat_tire=2, mat_rim=3)
    add_wheel(bm, 0.0, 0.48, 0.36, 0.36, 0.07, axis="Y", mat_tire=2, mat_rim=3)
    add_box(bm, -0.62, -0.32, 0.28, 0.06, 0.06, 0.56, mat_idx=1)
    add_box(bm, -0.62, 0.32, 0.28, 0.06, 0.06, 0.56, mat_idx=1)
    # 3 big glass drink jars (cendol green, sirup merah, santan/kelapa) + ice thermos
    for jx, fill_m in ((-0.46, 5), (-0.08, 6), (0.30, 9)):
        add_cyl_between(bm, (jx, -0.10, 1.32), (jx, -0.10, 1.66), 0.14, 0.14, segs=10, mat_idx=4)
        add_cyl_between(bm, (jx, -0.10, 1.34), (jx, -0.10, 1.56), 0.115, 0.115, segs=10, mat_idx=fill_m)
        add_cyl_between(bm, (jx, -0.10, 1.66), (jx, -0.10, 1.71), 0.148, 0.148, segs=10, mat_idx=6)
    # Colorful red-yellow-blue market parasol right in center of cart
    add_market_parasol(bm, 0.12, 0.15, 1.28, 1.48, 1.25, mat_pole=3, panel_mats=[6, 7, 8, 9])
    link_obj("GerobakEsCendol90s_Mesh", bm, mats, parent=root, uv_scale=0.8)
    sign_cendol = make_mat(
        "SignEsCendol",
        (0.08, 0.42, 0.20),
        roughness=0.50,
        img=tex_signboard("SignEsCendolTex", "ES CENDOL 90AN", "ES LILIN - GULA AREN", (0.08, 0.40, 0.20), (0.98, 0.85, 0.28), (1.0, 0.96, 0.72)),
    )
    add_sign_mesh("GerobakEsCendol90s_Sign", root, sign_cendol, 0, -0.43, 0.92, 1.38, 0.50)

    # ------------------------------------------------------------------
    # 6. GerobakSateKakiLima (Classic sate pushcart w/ glowing anglo!)
    # ------------------------------------------------------------------
    root = make_empty("GerobakSateKakiLima")
    bm = bmesh.new()
    mats = [wood_dark, wood, cloth_check, glass, tire_black, metal_chrome, ember_glow, bulb_glow]
    add_box(bm, 0, 0, 0.88, 1.72, 0.84, 0.68, mat_idx=0, bevel_w=0.015)
    # Striped cloth skirt hanging below
    add_box(bm, 0, -0.43, 0.50, 1.68, 0.03, 0.62, mat_idx=2)
    # Upper glass display cabinet + wooden roof frame
    add_box(bm, -0.28, 0, 1.54, 0.98, 0.72, 0.64, mat_idx=3)
    for sx in (-0.82, 0.82):
        for sy in (-0.38, 0.38):
            add_box(bm, sx, sy, 1.66, 0.06, 0.06, 0.90, mat_idx=1)
    add_box(bm, 0, 0, 2.15, 1.98, 1.06, 0.09, mat_idx=0, rot_euler=(0.08, 0, 0))
    # Glowing charcoal brazier (anglo sate) on +X side!
    add_box(bm, 0.50, 0, 1.32, 0.56, 0.34, 0.20, mat_idx=4)
    add_box(bm, 0.50, 0, 1.44, 0.48, 0.26, 0.06, mat_idx=6)
    # Smoke chimney pipe
    add_cyl_between(bm, (0.58, 0.14, 1.50), (0.58, 0.14, 2.55), 0.065, 0.055, segs=8, mat_idx=5)
    add_wheel(bm, -0.15, -0.48, 0.36, 0.36, 0.07, axis="Y", mat_tire=4, mat_rim=5)
    add_wheel(bm, -0.15, 0.48, 0.36, 0.36, 0.07, axis="Y", mat_tire=4, mat_rim=5)
    add_box(bm, 0.68, -0.32, 0.28, 0.06, 0.06, 0.56, mat_idx=1)
    add_box(bm, 0.68, 0.32, 0.28, 0.06, 0.06, 0.56, mat_idx=1)
    add_sphere(bm, -0.15, -0.15, 2.02, 0.08, mat_idx=7, segs=8, rings=6)
    link_obj("GerobakSateKakiLima_Mesh", bm, mats, parent=root, uv_scale=0.8)
    sign_sate = make_mat(
        "SignSate90s",
        (0.76, 0.14, 0.12),
        roughness=0.52,
        img=tex_signboard("SignSate90sTex", "SATE AYAM MADURA", "LONTONG - GULAI", (0.74, 0.14, 0.12), (0.98, 0.90, 0.32), (1.0, 0.96, 0.80)),
    )
    add_sign_mesh("GerobakSateKakiLima_Sign", root, sign_sate, -0.25, -0.38, 1.88, 1.24, 0.34)

    # ------------------------------------------------------------------
    # 7. Becak90s (Iconic 1990s 3-wheeled Indonesian Becak!)
    # ------------------------------------------------------------------
    root = make_empty("Becak90s")
    bm = bmesh.new()
    mats = [teal, yellow_paint, red_paint, tire_black, metal_chrome, cream]
    # 2 front wheels (-Y front!) + 1 rear drive wheel (+Y back)
    add_wheel(bm, -0.58, -0.45, 0.34, 0.34, 0.06, axis="X", mat_tire=3, mat_rim=4)
    add_wheel(bm, 0.58, -0.45, 0.34, 0.34, 0.06, axis="X", mat_tire=3, mat_rim=4)
    add_wheel(bm, 0.0, 0.82, 0.34, 0.34, 0.06, axis="X", mat_tire=3, mat_rim=4)
    # Passenger carriage body (teal outer, yellow trim, red cushioned seat)
    add_box(bm, 0, -0.42, 0.46, 0.98, 0.86, 0.12, mat_idx=0)
    add_box(bm, -0.48, -0.42, 0.72, 0.08, 0.86, 0.52, mat_idx=0, bevel_w=0.01)
    add_box(bm, 0.48, -0.42, 0.72, 0.08, 0.86, 0.52, mat_idx=0, bevel_w=0.01)
    add_box(bm, 0, -0.02, 0.84, 1.00, 0.10, 0.76, mat_idx=0)
    # Footboard front lip
    add_box(bm, 0, -0.84, 0.42, 0.94, 0.24, 0.08, mat_idx=1)
    # Red cushioned passenger bench + backrest
    add_box(bm, 0, -0.32, 0.62, 0.86, 0.52, 0.16, mat_idx=2, bevel_w=0.02)
    add_box(bm, 0, -0.09, 0.94, 0.86, 0.12, 0.50, mat_idx=2, bevel_w=0.02)
    # Half-open canvas hood canopy (cream canvas + chrome ribs)
    add_box(bm, 0, -0.22, 1.56, 1.02, 0.88, 0.06, mat_idx=5, rot_euler=(0.18, 0, 0))
    add_box(bm, 0, 0.14, 1.24, 1.00, 0.06, 0.62, mat_idx=5, rot_euler=(-0.16, 0, 0))
    for sx in (-0.49, 0.49):
        add_cyl_between(bm, (sx, -0.10, 0.92), (sx, -0.58, 1.50), 0.015, 0.015, segs=6, mat_idx=4)
    # Rear bicycle frame, driver saddle & handlebars
    add_cyl_between(bm, (0, 0.02, 0.52), (0, 0.82, 0.34), 0.024, 0.022, segs=6, mat_idx=1)
    add_cyl_between(bm, (0, 0.38, 0.52), (0, 0.52, 1.12), 0.022, 0.020, segs=6, mat_idx=4)
    add_box(bm, 0, 0.54, 1.16, 0.24, 0.30, 0.08, mat_idx=3)
    add_cyl_between(bm, (0, 0.08, 0.88), (0, 0.14, 1.26), 0.020, 0.020, segs=6, mat_idx=4)
    add_cyl_between(bm, (-0.34, 0.18, 1.26), (0.34, 0.18, 1.26), 0.018, 0.018, segs=6, mat_idx=4)
    link_obj("Becak90s_Mesh", bm, mats, parent=root, uv_scale=0.9)

    # ------------------------------------------------------------------
    # 8. SepedaOnthelKeranjang (Vintage black bicycle + rattan market baskets)
    # ------------------------------------------------------------------
    root = make_empty("SepedaOnthelKeranjang")
    bm = bmesh.new()
    mats = [tire_black, metal_chrome, rattan, green_veg, orange_fruit, yellow_paint, wood_dark]
    add_wheel(bm, 0, -0.56, 0.34, 0.34, 0.05, axis="X", mat_tire=0, mat_rim=1)
    add_wheel(bm, 0, 0.56, 0.34, 0.34, 0.05, axis="X", mat_tire=0, mat_rim=1)
    # Classic diamond frame
    add_cyl_between(bm, (0, -0.56, 0.34), (0, -0.40, 0.94), 0.018, 0.018, segs=6, mat_idx=0)
    add_cyl_between(bm, (0, -0.40, 0.88), (0, 0.24, 0.88), 0.018, 0.018, segs=6, mat_idx=0)
    add_cyl_between(bm, (0, -0.44, 0.72), (0, 0.10, 0.38), 0.018, 0.018, segs=6, mat_idx=0)
    add_cyl_between(bm, (0, 0.10, 0.38), (0, 0.24, 0.94), 0.018, 0.018, segs=6, mat_idx=0)
    add_cyl_between(bm, (0, 0.10, 0.38), (0, 0.56, 0.34), 0.016, 0.016, segs=6, mat_idx=0)
    add_cyl_between(bm, (0, 0.24, 0.84), (0, 0.56, 0.34), 0.016, 0.016, segs=6, mat_idx=0)
    # Handlebars & leather saddle
    add_cyl_between(bm, (-0.30, -0.34, 1.02), (0.30, -0.34, 1.02), 0.016, 0.016, segs=6, mat_idx=1)
    add_box(bm, 0, 0.24, 0.98, 0.18, 0.26, 0.07, mat_idx=6)
    # Double side rattan market baskets (keranjang obrok!) over rear wheel
    for sx in (-0.32, 0.32):
        add_box(bm, sx, 0.54, 0.66, 0.36, 0.56, 0.44, mat_idx=2, bevel_w=0.02)
        add_sphere(bm, sx, 0.46, 0.92, 0.14, mat_idx=3, segs=6, rings=5)
        add_sphere(bm, sx, 0.64, 0.92, 0.12, mat_idx=(4 if sx < 0 else 5), segs=6, rings=5)
    link_obj("SepedaOnthelKeranjang_Mesh", bm, mats, parent=root, uv_scale=1.0)

    # ------------------------------------------------------------------
    # 9. KiosJajanan90s (Nostalgic 90s snack, kerupuk & cassette kiosk)
    # ------------------------------------------------------------------
    root = make_empty("KiosJajanan90s")
    bm = bmesh.new()
    mats = [wood, wood_dark, zinc, glass, red_paint, yellow_paint, blue_paint, metal_chrome, bulb_glow]
    add_box(bm, 0, 0, -0.15, 2.8, 2.1, 0.55, mat_idx=1)
    # Back & side wood walls + front counter
    add_box(bm, 0, 0.88, 1.28, 2.65, 0.10, 2.25, mat_idx=0)
    for sx in (-1.30, 1.30):
        add_box(bm, sx, 0, 1.28, 0.10, 1.85, 2.25, mat_idx=0)
    add_box(bm, 0, -0.78, 0.54, 2.55, 0.56, 0.86, mat_idx=1)
    add_box(bm, 0, -0.78, 0.99, 2.66, 0.64, 0.06, mat_idx=0)
    # Corrugated zinc slanted roof
    add_box(bm, 0, -0.05, 2.52, 3.15, 2.55, 0.09, mat_idx=2, rot_euler=(-0.16, 0, 0))
    # 4 glass toples kerupuk/jajanan on counter!
    for ji, jx in enumerate((-0.88, -0.44, 0.02, 0.46)):
        add_cyl_between(bm, (jx, -0.80, 1.02), (jx, -0.80, 1.32), 0.11, 0.11, segs=9, mat_idx=3)
        add_cyl_between(bm, (jx, -0.80, 1.32), (jx, -0.80, 1.37), 0.118, 0.118, segs=9, mat_idx=(4 + (ji % 3)))
    # Vintage 90s silver boombox tape deck on right counter!
    add_box(bm, 0.94, -0.76, 1.14, 0.44, 0.16, 0.24, mat_idx=7, bevel_w=0.01)
    add_cyl_between(bm, (0.82, -0.84, 1.14), (0.82, -0.86, 1.14), 0.07, 0.07, segs=8, mat_idx=1)
    add_cyl_between(bm, (1.06, -0.84, 1.14), (1.06, -0.86, 1.14), 0.07, 0.07, segs=8, mat_idx=1)
    # Colorful hanging rencengan snack strips across upper eaves
    for ri in range(6):
        rx = -0.95 + ri * 0.38
        m_i = 4 + (ri % 3)
        for pk in range(3):
            add_box(bm, rx, -0.96, 2.18 - pk * 0.20, 0.16, 0.04, 0.15, mat_idx=m_i)
    add_sphere(bm, 0.0, -0.48, 2.26, 0.085, mat_idx=8, segs=8, rings=6)
    link_obj("KiosJajanan90s_Mesh", bm, mats, parent=root, uv_scale=0.6)
    sign_kios = make_mat(
        "SignKiosJajanan",
        (0.14, 0.24, 0.62),
        roughness=0.52,
        img=tex_signboard("SignKiosJajananTex", "KIOS JAJANAN 90AN", "KERUPUK - PERMEN - KASET", (0.14, 0.24, 0.62), (0.98, 0.82, 0.24), (1.0, 0.96, 0.72)),
    )
    add_sign_mesh("KiosJajanan90s_Sign", root, sign_kios, 0, -1.24, 2.66, 2.45, 0.56)

    # ------------------------------------------------------------------
    # 10. PayungPasarTampah (Rainbow parasol + low tampah baskets + stools)
    # ------------------------------------------------------------------
    root = make_empty("PayungPasarTampah")
    bm = bmesh.new()
    mats = [bamboo, red_paint, yellow_paint, blue_paint, green_cart, rattan, orange_fruit, green_veg]
    add_market_parasol(bm, 0, 0, 0.0, 2.25, 1.55, mat_pole=0, panel_mats=[1, 2, 3, 4])
    # 3 woven tampah trays on ground
    for tx, ty, fm in ((-0.52, -0.42, 6), (0.38, -0.48, 7), (-0.08, 0.42, 1)):
        add_cyl_between(bm, (tx, ty, 0.02), (tx, ty, 0.12), 0.34, 0.40, segs=10, mat_idx=5)
        add_sphere(bm, tx, ty, 0.16, 0.24, mat_idx=fm, segs=7, rings=5, scale=(1.1, 1.0, 0.52))
    # 2 iconic 90s plastic baso stools (red & blue)
    for sx, sy, sm in ((0.88, 0.18, 1), (-0.88, 0.24, 3)):
        add_cyl_between(bm, (sx, sy, 0.0), (sx, sy, 0.42), 0.18, 0.15, segs=8, mat_idx=sm)
    link_obj("PayungPasarTampah_Mesh", bm, mats, parent=root, uv_scale=0.8)

    # ------------------------------------------------------------------
    # 11. WargaIbuBelanja (Stylized 1990s shopper Ibu with batik & basket)
    # ------------------------------------------------------------------
    root = make_empty("WargaIbuBelanja")
    bm = bmesh.new()
    mats = [batik, kebaya_pink, skin_warm, hair_dark, rattan, green_veg]
    # Batik long skirt
    add_cyl_between(bm, (0, 0, 0.02), (0, 0, 0.86), 0.21, 0.15, segs=10, mat_idx=0)
    # Kebaya torso
    add_cyl_between(bm, (0, 0, 0.84), (0, 0, 1.32), 0.15, 0.13, segs=10, mat_idx=1)
    # Arms
    add_cyl_between(bm, (-0.17, 0, 1.24), (-0.24, -0.10, 0.86), 0.045, 0.036, segs=6, mat_idx=1)
    add_cyl_between(bm, (0.17, 0, 1.24), (0.24, -0.06, 0.90), 0.045, 0.036, segs=6, mat_idx=1)
    # Head & traditional hair bun (sanggul)
    add_sphere(bm, 0, 0, 1.46, 0.125, mat_idx=2, segs=9, rings=7)
    add_sphere(bm, 0, 0.03, 1.50, 0.125, mat_idx=3, segs=8, rings=6)
    add_sphere(bm, 0, 0.13, 1.46, 0.075, mat_idx=3, segs=7, rings=5)
    # Woven market basket in left hand
    add_cyl_between(bm, (-0.28, -0.12, 0.56), (-0.28, -0.12, 0.82), 0.11, 0.15, segs=8, mat_idx=4)
    add_sphere(bm, -0.28, -0.12, 0.84, 0.10, mat_idx=5, segs=6, rings=5)
    link_obj("WargaIbuBelanja_Mesh", bm, mats, parent=root, uv_scale=1.2)

    # ------------------------------------------------------------------
    # 12. WargaPedagangPasar (Stylized 1990s vendor Bapak with peci & fan)
    # ------------------------------------------------------------------
    root = make_empty("WargaPedagangPasar")
    bm = bmesh.new()
    mats = [tire_black, shirt_blue, skin_warm, hair_dark, rattan, cream]
    # Legs / trousers
    add_cyl_between(bm, (-0.09, 0, 0.0), (-0.09, 0, 0.84), 0.072, 0.082, segs=8, mat_idx=0)
    add_cyl_between(bm, (0.09, 0, 0.0), (0.09, 0, 0.84), 0.072, 0.082, segs=8, mat_idx=0)
    # Torso shirt + towel over shoulder (handuk kecil khas pedagang!)
    add_box(bm, 0, 0, 1.12, 0.34, 0.22, 0.54, mat_idx=1, bevel_w=0.03)
    add_box(bm, 0.14, 0, 1.24, 0.10, 0.26, 0.32, mat_idx=5)
    # Arms
    add_cyl_between(bm, (-0.20, 0, 1.32), (-0.25, -0.12, 0.94), 0.048, 0.038, segs=6, mat_idx=2)
    add_cyl_between(bm, (0.20, 0, 1.32), (0.26, -0.14, 1.00), 0.048, 0.038, segs=6, mat_idx=2)
    # Woven bamboo fan (kipas bambu sate) in hand
    add_box(bm, 0.30, -0.22, 1.00, 0.22, 0.02, 0.24, mat_idx=4, rot_euler=(0.2, 0.3, 0.5))
    # Head & black Indonesian peci cap
    add_sphere(bm, 0, 0, 1.54, 0.128, mat_idx=2, segs=9, rings=7)
    add_box(bm, 0, 0, 1.65, 0.21, 0.24, 0.12, mat_idx=3, bevel_w=0.02)
    link_obj("WargaPedagangPasar_Mesh", bm, mats, parent=root, uv_scale=1.2)

    # ------------------------------------------------------------------
    # 13. PapanIklanPasar90s (Retro 1990s hand-painted roadside market billboard)
    # ------------------------------------------------------------------
    root = make_empty("PapanIklanPasar90s")
    bm = bmesh.new()
    mats = [wood_dark, zinc]
    for sx in (-1.28, 1.28):
        add_box(bm, sx, 0, 1.25, 0.12, 0.12, 2.95, mat_idx=0)
    add_box(bm, 0, 0, 2.02, 2.95, 0.10, 1.35, mat_idx=0)
    add_box(bm, 0, -0.05, 2.74, 3.12, 0.38, 0.07, mat_idx=1, rot_euler=(0.18, 0, 0))
    link_obj("PapanIklanPasar90s_Mesh", bm, mats, parent=root, uv_scale=0.8)
    sign_iklan = make_mat(
        "SignIklan90s",
        (0.95, 0.72, 0.16),
        roughness=0.50,
        img=tex_signboard("SignIklan90sTex", "ES LILIN & LIMUN", "PASAR SORE RT 04", (0.94, 0.70, 0.14), (0.76, 0.14, 0.12), (0.52, 0.08, 0.06), (0.12, 0.28, 0.58)),
    )
    add_sign_mesh("PapanIklanPasar90s_Sign", root, sign_iklan, 0, -0.06, 2.02, 2.82, 1.22)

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
    print(f"[pasar_glbs] Exported {OUT_PATH} ({size_kb:.1f} KB / {size_kb / 1024:.2f} MB)")


def verify_round_trip():
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=OUT_PATH)
    expected = [
        "GapuraPasar90s",
        "LosPasarInpres",
        "TendaTerpalBiru",
        "TendaTerpalMerah",
        "GerobakEsCendol90s",
        "GerobakSateKakiLima",
        "Becak90s",
        "SepedaOnthelKeranjang",
        "KiosJajanan90s",
        "PayungPasarTampah",
        "WargaIbuBelanja",
        "WargaPedagangPasar",
        "PapanIklanPasar90s",
    ]
    print("\n=== PASAR 90s BLENDER ROUND-TRIP VERIFICATION ===")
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
        print(f"  {name:<22} meshes={len(meshes):2d} tris={tris:5d} dims=({dims.x:.2f}, {dims.y:.2f}, {dims.z:.2f})m uv={has_uv} mat={has_mat}")
    size_mb = os.path.getsize(OUT_PATH) / (1024 * 1024)
    print(f"TOTAL_TRIS={total_tris}  SIZE={size_mb:.2f} MB")
    assert size_mb < 2.2, f"GLB exceeds 2.2 MB limit: {size_mb:.2f} MB"
    print("PASAR 90s ROUND-TRIP AUDIT PASSED!\n")


if __name__ == "__main__":
    build_all()
    verify_round_trip()
