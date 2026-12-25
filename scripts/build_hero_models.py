"""
Blender 5.3 script: Builds 100% REAL-WORLD METER-SCALE (1 unit = 1m) Hero GLBs:
  1. public/models/dragonfly.glb       (16cm wingspan, 13cm body, HEAD POINTS -Y Blender -> +Z Three.js!)
  2. public/models/pohon_nangka.glb    (7.6m authentic Indonesian Jackfruit Tree with open lower trunk,
                                        buttress roots, 5 connected spiky Jackfruits & V-cut glowing amber sap!)
  3. public/models/kampung_90s_kit.glb (1:1 nostalgia 1990s Indonesian kampung props, all bottom pivot Z=0):
       - WoodenPier90s, PosRonda90s, LincakBambu, ToplesTutupMerah, SepedaBMX90s,
         SandalJepitSwallow, TiangListrik90s, LayanganPutus, LotusPad, LotusBlossom,
         CattailReed, JogloHouse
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
ASSETS_DIR = os.path.join(PROJECT_ROOT, "public", "assets")
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_bsdf(bsdf, names, value):
    for n in names:
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = value
            return


def make_mat(name, color, roughness=0.75, metallic=0.0, coat=0.0, sheen=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    set_bsdf(bsdf, ["Base Color"], (*color, 1.0))
    set_bsdf(bsdf, ["Roughness"], roughness)
    set_bsdf(bsdf, ["Metallic"], metallic)
    if coat > 0:
        set_bsdf(bsdf, ["Coat Weight", "Clearcoat"], coat)
    if sheen > 0:
        set_bsdf(bsdf, ["Sheen Weight", "Sheen"], sheen)
    if emission is not None:
        set_bsdf(bsdf, ["Emission Color", "Emission"], (*emission, 1.0))
        set_bsdf(bsdf, ["Emission Strength"], emission_strength)
    if alpha < 1.0:
        set_bsdf(bsdf, ["Alpha"], alpha)
        if hasattr(m, "blend_method"):
            m.blend_method = "BLEND"
    return m


def make_img_from_array(name, arr, colorspace="sRGB"):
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


def make_wing_venation_texture(size=512):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size - 1)
    alpha = np.zeros((size, size), dtype=np.float32)
    rgb = np.ones((size, size, 3), dtype=np.float32) * np.array([0.90, 0.95, 1.0], dtype=np.float32)
    lead = 0.90 - 0.14 * np.power(np.clip(x - 0.65, 0.0, 1.0) / 0.35, 2.0) - 0.08 * np.power(1.0 - x, 2.5)
    trail = 0.18 + 0.30 * np.power(x, 1.6) + 0.24 * np.power(1.0 - x, 3.0)
    tip_cut = 1.0 - np.clip((x - 0.94) / 0.06, 0.0, 1.0)
    inside = (y <= lead) & (y >= trail) & (x <= 0.995)
    alpha[inside] = 0.28 + 0.16 * (1.0 - x[inside]) * 0.6
    f1 = np.abs(np.sin((x * 26.0 + y * 5.0) * math.pi))
    f2 = np.abs(np.sin((y * 16.0 - x * 6.0) * math.pi))
    f3 = np.abs(np.sin((x * 18.0 - y * 14.0 + 0.35) * math.pi))
    cross_veins = np.clip(1.0 - np.minimum(np.minimum(f1, f2), f3) / 0.15, 0.0, 1.0) * inside
    long_vein = np.zeros_like(alpha)
    for i, sy in enumerate([lead - 0.012, lead - 0.095, 0.64 - 0.05 * x, 0.48 + 0.04 * x]):
        th = 0.024 if i == 0 else 0.012
        long_vein = np.maximum(long_vein, np.clip(1.0 - np.abs(y - sy) / th, 0.0, 1.0))
    long_vein *= inside
    rim = np.clip(1.0 - np.abs(y - trail) / 0.018, 0.0, 1.0) * inside
    ptero = ((x > 0.77) & (x < 0.89) & (y > lead - 0.10) & (y < lead - 0.015)).astype(np.float32) * inside
    vein = np.clip(np.maximum(np.maximum(long_vein, rim), cross_veins * 0.78), 0.0, 1.0)
    rgb = rgb * (1.0 - vein[:, :, None]) + np.array([0.08, 0.11, 0.13])[None, None, :] * vein[:, :, None]
    rgb = rgb * (1.0 - ptero[:, :, None]) + np.array([0.46, 0.21, 0.05])[None, None, :] * ptero[:, :, None]
    alpha = np.clip(np.maximum(np.maximum(alpha, vein * 0.96), ptero * 0.96), 0.0, 1.0)
    alpha *= np.where(inside, tip_cut, 0.0)
    return make_img_from_array("DragonflyWingVenation", np.concatenate([rgb, alpha[:, :, None]], axis=2), "sRGB")


def make_jackfruit_rind_textures(size=512):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    fu, fv = x * 18.0, y * 14.0
    du = ((fu + (np.floor(fv) % 2) * 0.5) % 1.0) - 0.5
    dv = (fv % 1.0) - 0.5
    spike = np.clip(1.0 - np.sqrt(du * du + dv * dv) / 0.48, 0.0, 1.0) ** 1.4
    dy, dx = np.gradient(spike)
    nrm = np.stack([np.clip(-dx * 3.8, -1, 1) * 0.5 + 0.5, np.clip(-dy * 3.8, -1, 1) * 0.5 + 0.5, np.full_like(spike, 0.85)], axis=2)
    alb = np.array([0.24, 0.30, 0.08])[None, None, :] * (1 - spike[:, :, None]) + np.array([0.52, 0.56, 0.16])[None, None, :] * spike[:, :, None]
    return make_img_from_array("JackfruitDiff", alb, "sRGB"), make_img_from_array("JackfruitNorm", nrm, "Non-Color")


def add_box(bm, cx, cy, cz, sx, sy, sz, mat_idx=0, rot=None):
    mat = Matrix.Translation((cx, cy, cz))
    if rot is not None:
        mat = mat @ rot.to_matrix().to_4x4()
    mat = mat @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
    return ret["verts"]


def add_cyl(bm, a, b, r1, r2=None, segs=8, mat_idx=0):
    if r2 is None:
        r2 = r1
    va, vb = Vector(a), Vector(b)
    vec = vb - va
    if vec.length < 1e-5:
        return
    rot = vec.to_track_quat("Z", "Y").to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(
        bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=vec.length,
        matrix=Matrix.Translation((va + vb) * 0.5) @ rot,
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
            f.smooth = True


def add_box_uv(bm, scale=0.5):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                loop[uv_layer].uv = (co.x * scale, co.z * scale)


def link_mesh(name, bm, mats):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    for m in mats:
        obj.data.materials.append(m)
    bpy.context.collection.objects.link(obj)
    return obj


# ============================================================
# 1. DRAGONFLY.GLB — EXACT 16cm wingspan, HEAD AT -Y Blender -> +Z Three.js!
# ============================================================
def build_wing_mesh(name, length, root_chord, mid_chord, is_left=True, is_fore=True):
    bm = bmesh.new()
    segs_x, segs_y = 10, 4
    uv_layer = bm.loops.layers.uv.new("UVMap")
    side = -1.0 if is_left else 1.0
    verts = []
    for ix in range(segs_x + 1):
        u = ix / segs_x
        x = u * length * side
        # Sweep slightly backward (+Y in Blender since head faces -Y!)
        sweep = (-0.004 if is_fore else 0.006) * u + 0.005 * (u ** 2)
        chord = root_chord * (1.0 - u) + mid_chord * math.sin(u * math.pi * 0.92) * 0.95
        if u > 0.75:
            chord *= math.cos(((u - 0.75) / 0.25) * math.pi * 0.44)
        row = []
        for iy in range(segs_y + 1):
            v = iy / segs_y  # 0 trailing (+Y) -> 1 leading (-Y)
            y = sweep - (v - 0.78) * max(chord, 0.004)
            z = math.sin(v * math.pi * 3.0) * 0.0018 * (1.0 - 0.4 * u)
            row.append(bm.verts.new((x, y, z)))
        verts.append(row)
    for ix in range(segs_x):
        for iy in range(segs_y):
            v00, v10, v11, v01 = verts[ix][iy], verts[ix + 1][iy], verts[ix + 1][iy + 1], verts[ix][iy + 1]
            f = bm.faces.new((v00, v10, v11, v01) if not is_left else (v00, v01, v11, v10))
            f.smooth = True
            for loop in f.loops:
                vx, vy, _ = loop.vert.co
                uu = abs(vx) / max(length, 1e-4)
                vv = 0.5 + (-vy) / max(mid_chord * 1.45, 0.02)
                loop[uv_layer].uv = (min(max(uu, 0.0), 1.0), min(max(vv, 0.0), 1.0))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def build_dragonfly_glb():
    reset_scene()
    wing_img = make_wing_venation_texture(512)
    body_mat = make_mat("DragonflyBody", (0.95, 0.95, 0.95), roughness=0.22, metallic=0.58, coat=1.0)
    eye_mat = make_mat("DragonflyEyes", (0.12, 0.08, 0.09), roughness=0.14, metallic=0.35, coat=1.0)
    leg_mat = make_mat("DragonflyLegs", (0.06, 0.06, 0.07), roughness=0.42, metallic=0.3)

    wing_mat = bpy.data.materials.new("DragonflyWings")
    wing_mat.use_nodes = True
    wnt = wing_mat.node_tree
    wbsdf = wnt.nodes["Principled BSDF"]
    wtex = wnt.nodes.new("ShaderNodeTexImage")
    wtex.image = wing_img
    wnt.links.new(wtex.outputs["Color"], wbsdf.inputs["Base Color"])
    wnt.links.new(wtex.outputs["Alpha"], wbsdf.inputs["Alpha"])
    set_bsdf(wbsdf, ["Roughness"], 0.12)
    set_bsdf(wbsdf, ["Coat Weight", "Clearcoat"], 1.0)
    if hasattr(wing_mat, "blend_method"):
        wing_mat.blend_method = "BLEND"

    # Scale ~0.22x so body length = ~0.145m (14.5cm) and wingspan = ~0.165m (16.5cm)
    # HEAD IS AT -Y IN BLENDER => +Z FORWARD IN THREE.JS (matches atan2(dx, dz)!)
    S = 0.22
    profile = [
        (-0.140 * S, 0.022 * S, 0.020 * S, 0.008 * S),
        (-0.118 * S, 0.036 * S, 0.032 * S, 0.010 * S),
        (-0.098 * S, 0.020 * S, 0.018 * S, 0.006 * S),
        (-0.078 * S, 0.052 * S, 0.058 * S, 0.018 * S),
        (-0.042 * S, 0.062 * S, 0.068 * S, 0.020 * S),
        (0.008 * S, 0.054 * S, 0.054 * S, 0.010 * S),
        (0.042 * S, 0.032 * S, 0.028 * S, 0.004 * S),
        (0.080 * S, 0.024 * S, 0.022 * S, 0.002 * S),
        (0.140 * S, 0.027 * S, 0.024 * S, 0.002 * S),
        (0.220 * S, 0.023 * S, 0.021 * S, 0.001 * S),
        (0.320 * S, 0.022 * S, 0.020 * S, 0.000 * S),
        (0.415 * S, 0.019 * S, 0.017 * S, -0.001 * S),
        (0.495 * S, 0.011 * S, 0.010 * S, -0.002 * S),
        (0.525 * S, 0.004 * S, 0.004 * S, -0.003 * S),
    ]
    bm = bmesh.new()
    segs = 12
    rings = []
    for y, rx, rz, zo in profile:
        rings.append([bm.verts.new((math.cos(s / segs * math.tau) * rx, y, math.sin(s / segs * math.tau) * rz + zo)) for s in range(segs)])
    for r in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[r][s], rings[r + 1][s], rings[r + 1][sn], rings[r][sn]))
            f.smooth = True
    bm.faces.new(rings[0]).smooth = True
    bm.faces.new(rings[-1][::-1]).smooth = True
    link_mesh("BodyThoraxAbdomen", bm, [body_mat])

    ebm = bmesh.new()
    for side in (-1.0, 1.0):
        bmesh.ops.create_uvsphere(
            ebm, u_segments=12, v_segments=8, radius=1.0,
            matrix=Matrix.Translation((side * 0.032 * S, -0.125 * S, 0.017 * S)) @ Matrix.Diagonal((0.032 * S, 0.036 * S, 0.036 * S, 1.0)),
        )
    for f in ebm.faces:
        f.smooth = True
    link_mesh("CompoundEyes", ebm, [eye_mat])

    lbm = bmesh.new()
    for side in (-1.0, 1.0):
        for idx, yo in enumerate((-0.068 * S, -0.040 * S, -0.012 * S)):
            p0 = (side * 0.032 * S, yo, -0.018 * S)
            p1 = (side * 0.068 * S, yo - (0.016 - idx * 0.015) * S, -0.052 * S)
            p2 = (side * 0.088 * S, yo - (0.045 - idx * 0.032) * S, -0.105 * S)
            add_cyl(lbm, p0, p1, 0.0055 * S, 0.0038 * S, 6, 0)
            add_cyl(lbm, p1, p2, 0.0038 * S, 0.002 * S, 6, 0)
    link_mesh("SpinyLegs", lbm, [leg_mat])

    # Wings: ~0.075m each => total wingspan ~0.167m (16.7 cm!)
    fw_l = build_wing_mesh("ForeWingL", 0.075, 0.012, 0.022, True, True)
    fw_l.location = (-0.008, -0.011, 0.010)
    fw_r = build_wing_mesh("ForeWingR", 0.075, 0.012, 0.022, False, True)
    fw_r.location = (0.008, -0.011, 0.010)
    hw_l = build_wing_mesh("HindWingL", 0.070, 0.015, 0.028, True, False)
    hw_l.location = (-0.008, -0.003, 0.009)
    hw_r = build_wing_mesh("HindWingR", 0.070, 0.015, 0.028, False, False)
    hw_r.location = (0.008, -0.003, 0.009)
    for w in (fw_l, fw_r, hw_l, hw_r):
        w.data.materials.append(wing_mat)

    out_path = os.path.join(OUT_DIR, "dragonfly.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True, export_texcoords=True, export_normals=True, export_materials="EXPORT")
    print(f"[hero] Exported {out_path} ({os.path.getsize(out_path)/1024:.1f} KB)")


# ============================================================
# 2. POHON_NANGKA.GLB — Organic Sculpted Indonesian Jackfruit Tree
#    (Unified fluted trunk + sinuous buttress roots, curved spline boughs & twigs,
#     8 asymmetric lobed jackfruits on curved peduncles, and lush arched leaf sprays)
# ============================================================
def _bez3(p0, p1, p2, t):
    u = 1.0 - t
    return p0 * (u * u) + p1 * (2.0 * u * t) + p2 * (t * t)


def _bez3_tan(p0, p1, p2, t):
    v = (p1 - p0) * (2.0 * (1.0 - t)) + (p2 - p1) * (2.0 * t)
    if v.length < 1e-6:
        return Vector((0.0, 0.0, 1.0))
    return v.normalized()


def _loft_curved_tube(bm, uv_layer, col_layer, p0, p1, p2, r_start, r_end, rings=10, segs=12, v_offset=2.0, collar_flare=0.28):
    """Lofts an organic tapering curved branch/stem with clean wrap-free cylindrical UVs and AO vertex colors."""
    p0v, p1v, p2v = Vector(p0), Vector(p1), Vector(p2)
    ref_up = Vector((0.0, 0.0, 1.0))
    grid = []
    cum_len = 0.0
    prev_c = p0v
    for ir in range(rings + 1):
        t = ir / float(rings)
        c = _bez3(p0v, p1v, p2v, t)
        if ir > 0:
            cum_len += (c - prev_c).length
        prev_c = c
        tan = _bez3_tan(p0v, p1v, p2v, t)
        up = ref_up if abs(tan.dot(ref_up)) < 0.92 else Vector((1.0, 0.0, 0.0))
        side = tan.cross(up).normalized()
        binorm = side.cross(tan).normalized()

        # Natural basal collar flare where branch merges into parent
        flare = 1.0 + collar_flare * ((1.0 - t) ** 4.0)
        base_r = (r_start * (1.0 - t) + r_end * t) * flare
        v_coord = v_offset + cum_len * 0.65

        row = []
        for s in range(segs + 1):
            u_norm = s / float(segs)
            ang = u_norm * math.tau
            gnarl = 1.0 + 0.07 * math.sin(ang * 3.0 + t * 9.0) + 0.04 * math.cos(ang * 5.0 - t * 6.0)
            r = max(0.008, base_r * gnarl)
            n_dir = side * math.cos(ang) + binorm * math.sin(ang)
            v = bm.verts.new(c + n_dir * r)
            # Subtle underside AO vs sunlit top side
            ao = 0.72 + 0.24 * max(0.0, n_dir.z * 0.5 + 0.5)
            row.append((v, u_norm * 1.25, v_coord, ao))
        grid.append(row)

    for ir in range(rings):
        for s in range(segs):
            v00, u00, w00, a00 = grid[ir][s]
            v10, u10, w10, a10 = grid[ir][s + 1]
            v11, u11, w11, a11 = grid[ir + 1][s + 1]
            v01, u01, w01, a01 = grid[ir + 1][s]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = True
            for loop, uv, ao in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01)), (a00, a10, a11, a01)):
                loop[uv_layer].uv = uv
                loop[col_layer] = (ao, ao * 0.98, ao * 0.92, 1.0)


def _make_artocarpus_branchlet_tex(size=512):
    """Synthesizes a crisp 512x512 Indonesian Jackfruit leaf-spray RGBA texture with bled RGB."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / float(size - 1)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    rng_t = np.random.default_rng(199704)

    # Dark woody forked twig skeleton radiating from bottom center
    twigs = [
        ((0.50, 0.02), (0.50, 0.86), 0.011),
        ((0.50, 0.24), (0.20, 0.56), 0.007),
        ((0.50, 0.28), (0.80, 0.58), 0.007),
        ((0.50, 0.52), (0.24, 0.82), 0.006),
        ((0.50, 0.50), (0.76, 0.80), 0.006),
    ]
    twig_col = np.array([0.22, 0.16, 0.10], dtype=np.float32)
    for (ax, ay), (bx, by), rad in twigs:
        abx, aby = bx - ax, by - ay
        len_sq = abx * abx + aby * aby + 1e-8
        t = np.clip(((xx - ax) * abx + (yy - ay) * aby) / len_sq, 0.0, 1.0)
        dx = xx - (ax + abx * t)
        dy = yy - (ay + aby * t)
        dist = np.sqrt(dx * dx + dy * dy)
        r_t = rad * (1.0 - 0.45 * t)
        m = np.clip((r_t - dist) / 0.004 + 0.5, 0.0, 1.0)
        rgb = rgb * (1.0 - m[:, :, None]) + twig_col[None, None, :] * m[:, :, None]
        alpha = np.maximum(alpha, m)

    # 26 glossy obovate-elliptical Artocarpus heterophyllus leaves in natural rosettes
    leaf_defs = []
    # Lower/back darker emerald layer
    for i in range(13):
        cx = float(rng_t.uniform(0.16, 0.84))
        cy = float(rng_t.uniform(0.16, 0.78))
        ang = math.atan2(cy - 0.08, cx - 0.5) + float(rng_t.uniform(-0.55, 0.55))
        leaf_defs.append((cx, cy, ang, float(rng_t.uniform(0.14, 0.21)), float(rng_t.uniform(0.068, 0.098)), 0.72 + float(rng_t.uniform(0.0, 0.2))))
    # Upper/sunlit vibrant green layer
    for i in range(13):
        cx = float(rng_t.uniform(0.18, 0.82))
        cy = float(rng_t.uniform(0.24, 0.84))
        ang = math.atan2(cy - 0.12, cx - 0.5) + float(rng_t.uniform(-0.6, 0.6))
        leaf_defs.append((cx, cy, ang, float(rng_t.uniform(0.13, 0.195)), float(rng_t.uniform(0.062, 0.090)), 0.94 + float(rng_t.uniform(0.0, 0.26))))

    for cx, cy, ang, lx, ly, shade in leaf_defs:
        dx, dy = xx - cx, yy - cy
        ca, sa = math.cos(ang), math.sin(ang)
        u = dx * ca + dy * sa
        v = -dx * sa + dy * ca
        # Obovate shape: slightly broader toward tip (+u) with gentle pointed apex
        un = u / lx
        width_mod = np.clip(1.0 + 0.22 * un - 0.35 * (un ** 4), 0.25, 1.25)
        dist = un * un + (v / (ly * width_mod)) ** 2
        inside = dist <= 1.0
        edge = np.clip((1.0 - dist) * 14.0, 0.0, 1.0)
        if not np.any(edge > 0.01):
            continue

        # Base rich tropical green gradient (darker base -> warmer sunlit apex)
        t_tip = np.clip((un + 1.0) * 0.5, 0.0, 1.0)
        base_r = (0.09 + 0.09 * t_tip) * shade
        base_g = (0.24 + 0.15 * t_tip) * shade
        base_b = (0.05 + 0.04 * t_tip) * shade

        # Central midrib + 6 pairs of curved pinnate lateral veins
        midrib = np.exp(-((v / (ly * 0.085)) ** 2)) * np.clip(1.0 - np.abs(un) * 0.85, 0.0, 1.0)
        vein_phase = np.abs(np.sin((un * 6.2 - np.abs(v / ly) * 2.1) * math.pi))
        lat_veins = np.clip(1.0 - vein_phase / 0.16, 0.0, 1.0) * np.clip(1.0 - dist, 0.0, 1.0) * 0.35
        vein = np.clip(midrib * 0.72 + lat_veins, 0.0, 1.0)

        # Wax highlight along upper blade
        gloss = np.exp(-(((v - ly * 0.22) / (ly * 0.42)) ** 2)) * (0.08 + 0.06 * t_tip)
        leaf_r = np.clip(base_r + vein * 0.20 + gloss * 0.55, 0.0, 1.0)
        leaf_g = np.clip(base_g + vein * 0.25 + gloss * 0.70, 0.0, 1.0)
        leaf_b = np.clip(base_b + vein * 0.06 + gloss * 0.28, 0.0, 1.0)

        leaf_col = np.stack([leaf_r, leaf_g, leaf_b], axis=2)
        blend = (edge > 0.08).astype(np.float32) * edge
        # Slightly darken underlying leaf around overlap for crisp depth separation
        rgb = rgb * (1.0 - blend[:, :, None] * 0.92) + leaf_col * (blend[:, :, None] * 0.92)
        alpha = np.maximum(alpha, edge)

    # Bleed foreground green RGB outward into transparent pixels (zero black/white fringe!)
    valid = alpha > 0.65
    out_rgb = rgb.copy()
    for _ in range(5):
        unknown = ~valid
        if not np.any(unknown):
            break
        acc = np.zeros_like(out_rgb)
        cnt = np.zeros((size, size), dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                sy0, sy1 = max(0, -dy), size - max(0, dy)
                sx0, sx1 = max(0, -dx), size - max(0, dx)
                ty0, ty1 = max(0, dy), size - max(0, -dy)
                tx0, tx1 = max(0, dx), size - max(0, -dx)
                m = valid[sy0:sy1, sx0:sx1].astype(np.float32)
                acc[ty0:ty1, tx0:tx1, :] += out_rgb[sy0:sy1, sx0:sx1, :] * m[:, :, None]
                cnt[ty0:ty1, tx0:tx1] += m
        fill = unknown & (cnt > 0)
        if not np.any(fill):
            break
        out_rgb[fill] = acc[fill] / cnt[fill, None]
        valid[fill] = True

    return make_img_from_array("JackfruitFoliageCards", np.concatenate([np.clip(out_rgb, 0.0, 1.0), np.clip(alpha, 0.0, 1.0)[:, :, None]], axis=2), "sRGB")


def build_pohon_nangka_glb():
    reset_scene()

    # Bark PBR using repo's real jackfruit-bark.jpg
    bark_mat = bpy.data.materials.new("JackfruitBark")
    bark_mat.use_nodes = True
    bnt = bark_mat.node_tree
    bbsdf = bnt.nodes["Principled BSDF"]
    bark_path = os.path.join(ASSETS_DIR, "jackfruit-bark.jpg")
    if os.path.exists(bark_path):
        bimg = bpy.data.images.load(bark_path)
        bimg.colorspace_settings.name = "sRGB"
        bimg.pack()
        btex = bnt.nodes.new("ShaderNodeTexImage")
        btex.image = bimg
        bnt.links.new(btex.outputs["Color"], bbsdf.inputs["Base Color"])
    else:
        set_bsdf(bbsdf, ["Base Color"], (0.28, 0.20, 0.13, 1.0))
    set_bsdf(bbsdf, ["Roughness"], 0.88)

    # Spiky Jackfruit rind texture (prefer photorealistic Nano Banana seamless skin!)
    nb_jf_path = os.path.join(ASSETS_DIR, "jackfruit-skin-nb.png")
    jf_mat = bpy.data.materials.new("JackfruitRind")
    jf_mat.use_nodes = True
    jnt = jf_mat.node_tree
    jbsdf = jnt.nodes["Principled BSDF"]
    if os.path.exists(nb_jf_path):
        jimg = bpy.data.images.load(nb_jf_path)
        jimg.colorspace_settings.name = "sRGB"
        jimg.pack()
        td = jnt.nodes.new("ShaderNodeTexImage"); td.image = jimg
        jnt.links.new(td.outputs["Color"], jbsdf.inputs["Base Color"])
        bump = jnt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.62
        bump.inputs["Distance"].default_value = 0.024
        jnt.links.new(td.outputs["Color"], bump.inputs["Height"])
        jnt.links.new(bump.outputs["Normal"], jbsdf.inputs["Normal"])
        set_bsdf(jbsdf, ["Roughness"], 0.62)
    else:
        jf_diff, jf_norm = make_jackfruit_rind_textures(512)
        td = jnt.nodes.new("ShaderNodeTexImage"); td.image = jf_diff
        tn = jnt.nodes.new("ShaderNodeTexImage"); tn.image = jf_norm
        nm = jnt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 1.6
        jnt.links.new(td.outputs["Color"], jbsdf.inputs["Base Color"])
        jnt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        jnt.links.new(nm.outputs["Normal"], jbsdf.inputs["Normal"])
        set_bsdf(jbsdf, ["Roughness"], 0.66)

    sap_mat = make_mat("AmberSapWound", (0.98, 0.72, 0.18), roughness=0.06, coat=1.0, emission=(1.0, 0.68, 0.14), emission_strength=2.1)
    cut_wood_mat = make_mat("FreshCutBark", (0.62, 0.42, 0.21), roughness=0.82)

    # 8 cauliflorous jackfruits (defined early so subtle trunk burls can align with stems)
    fruit_specs = [
        # (anchor_xyz, center_xyz, rad, len_scale, ripeness)
        ((0.38, -0.06, 1.82), (0.62, -0.12, 1.38), 0.225, 1.52, 0.90),  # Large ripe nangka tua
        ((-0.37, -0.16, 2.08), (-0.60, -0.25, 1.62), 0.235, 1.56, 1.00), # Large ripe nangka tua
        ((0.14, -0.38, 2.38), (0.24, -0.62, 1.96), 0.185, 1.46, 0.55),   # Plump mid-trunk nangka
        ((-0.22, 0.35, 2.22), (-0.38, 0.58, 1.82), 0.180, 1.45, 0.45),   # Mid-trunk nangka
        ((0.34, 0.27, 1.56), (0.55, 0.43, 1.22), 0.165, 1.38, 0.35),     # Lower-east nangka
        ((0.76, 0.28, 3.18), (0.88, 0.34, 2.74), 0.175, 1.48, 0.65),     # Upper-limb nangka
        ((-0.72, 0.40, 3.15), (-0.80, 0.45, 2.86), 0.115, 1.34, 0.15),   # Young gori/pentil west limb
        ((-0.08, -0.40, 1.66), (-0.14, -0.56, 1.42), 0.120, 1.32, 0.20), # Young gori/pentil mid-trunk
    ]

    # A. Unified Sculpted Fluted Trunk + 6 Sinuous Buttress Roots (akar banir menyatu)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    col_layer = bm.loops.layers.color.new("Col")

    rad_segs = 36
    h_segs = 30
    z_min, z_max = -0.16, 3.42
    buttresses = [
        (0.18, 0.66, 1.45, 0.22),
        (1.12, 0.52, 1.70, -0.18),
        (2.05, 0.72, 1.35, 0.26),
        (3.18, 0.48, 1.80, -0.15),
        (4.22, 0.64, 1.48, 0.20),
        (5.28, 0.56, 1.62, -0.22),
    ]
    burl_targets = [
        (math.atan2(a[1], a[0]), a[2])
        for a, _, _, _, _ in fruit_specs
        if a[2] < 2.9
    ]

    trunk_grid = []
    for iz in range(h_segs + 1):
        tz = iz / float(h_segs)
        z = z_min + tz * (z_max - z_min)
        cx = 0.11 * math.sin(z * 0.82) + 0.03 * math.cos(z * 1.9)
        cy = -0.07 * math.sin(z * 0.68) + 0.025 * math.sin(z * 2.1)
        base_r = 0.44 - 0.042 * max(0.0, z) + 0.08 * math.exp(-max(0.0, z + 0.16) * 2.2)

        row = []
        for s in range(rad_segs + 1):
            u_norm = s / float(rad_segs)
            ang = u_norm * math.tau
            flute_raw = 0.0
            for a0, amp, decay, twist in buttresses:
                w = max(0.0, math.cos(ang - (a0 + twist * z)))
                flute_raw += amp * math.exp(-max(0.0, z + 0.14) * decay) * (w ** 3.8)
            gnarl = 0.018 * math.sin(ang * 8.0 + z * 3.4) + 0.010 * math.cos(ang * 15.0 - z * 5.8)
            burl = 0.0
            for bang, bz in burl_targets:
                dang = math.atan2(math.sin(ang - bang), math.cos(ang - bang))
                burl += 0.042 * math.exp(-(((z - bz) ** 2) / 0.03 + (dang ** 2) / 0.18))

            r = base_r + flute_raw + gnarl + burl
            vx = cx + math.cos(ang) * r
            vy = cy + math.sin(ang) * r
            v = bm.verts.new((vx, vy, z))

            # Crevice & mossy ground AO baked into vertex colors
            flute_ao = 0.56 + 0.44 * min(1.0, flute_raw / 0.30) if z < 1.35 else 0.88 + 0.12 * min(1.0, math.sin(ang * 8.0 + z * 3.4) * 0.5 + 0.5)
            ground_ao = 0.52 + 0.48 * min(1.0, max(0.0, (z + 0.16) / 0.58))
            ao = max(0.42, min(1.0, flute_ao * ground_ao))
            moss = max(0.0, 1.0 - max(0.0, z + 0.05) / 0.46)
            cr = ao * (1.0 - 0.22 * moss)
            cg = ao * (1.0 + 0.04 * moss)
            cb = ao * (1.0 - 0.28 * moss)
            row.append((v, u_norm * 2.0, (z + 0.16) * 0.58, (min(1.0, cr), min(1.0, cg), min(1.0, cb), 1.0)))
        trunk_grid.append(row)

    for iz in range(h_segs):
        for s in range(rad_segs):
            v00, u00, w00, c00 = trunk_grid[iz][s]
            v10, u10, w10, c10 = trunk_grid[iz][s + 1]
            v11, u11, w11, c11 = trunk_grid[iz + 1][s + 1]
            v01, u01, w01, c01 = trunk_grid[iz + 1][s]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = True
            for loop, uv, col in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01)), (c00, c10, c11, c01)):
                loop[uv_layer].uv = uv
                loop[col_layer] = col

    # B. Multi-Order Curved Spline Limbs (7 primary + 16 secondary + 24 fine outer twigs)
    primary_specs = [
        ((0.06, -0.02, 2.72), (1.15, 0.35, 3.85), (2.72, 0.92, 4.72), 0.205, 0.082),
        ((0.02, 0.04, 2.86), (-1.12, 0.62, 3.98), (-2.68, 1.48, 4.88), 0.195, 0.078),
        ((0.03, -0.06, 2.94), (0.85, -1.25, 4.02), (1.72, -2.55, 5.05), 0.188, 0.076),
        ((-0.02, -0.04, 3.04), (-0.78, -1.18, 4.18), (-1.85, -2.38, 5.22), 0.185, 0.074),
        ((0.05, 0.05, 3.20), (0.32, 1.15, 4.65), (0.68, 2.48, 5.75), 0.172, 0.068),
        ((0.02, 0.02, 3.32), (-0.38, 0.42, 4.85), (-0.88, 0.95, 6.28), 0.168, 0.066),
        ((0.04, -0.01, 3.36), (0.45, -0.25, 5.05), (0.52, -0.58, 6.38), 0.162, 0.062),
    ]
    canopy_anchors = []
    rng_br = np.random.default_rng(199722)
    for pi, (p0, p1, p2, r0, r1) in enumerate(primary_specs):
        _loft_curved_tube(bm, uv_layer, col_layer, p0, p1, p2, r0, r1, rings=10, segs=12, v_offset=2.1)
        p0v, p1v, p2v = Vector(p0), Vector(p1), Vector(p2)
        canopy_anchors.append(p2v.copy())

        # 2-3 secondary curved branches per primary limb (16 total)
        sec_ts = [0.46, 0.72, 0.58] if pi < 2 else [0.48, 0.76]
        for si, st in enumerate(sec_ts):
            origin = _bez3(p0v, p1v, p2v, st)
            tan = _bez3_tan(p0v, p1v, p2v, st)
            side_sign = -1.0 if (si % 2 == 0) else 1.0
            perp = Vector((-tan.y * side_sign, tan.x * side_sign, 0.0))
            if perp.length < 1e-4:
                perp = Vector((side_sign, 0.0, 0.0))
            perp.normalize()
            sec_len = float(rng_br.uniform(1.15, 1.75))
            mid = origin + (tan * 0.45 + perp * 0.65 + Vector((0.0, 0.0, 0.55))).normalized() * (sec_len * 0.55)
            end = origin + (tan * 0.50 + perp * 0.85 + Vector((0.0, 0.0, float(rng_br.uniform(0.35, 0.92))))).normalized() * sec_len
            _loft_curved_tube(bm, uv_layer, col_layer, origin, mid, end, r0 * 0.54, 0.038, rings=7, segs=8, v_offset=3.4, collar_flare=0.22)
            canopy_anchors.append(end.copy())
            canopy_anchors.append(_bez3(origin, mid, end, 0.62))

    # 24 fine tapering outer twigs (r = 0.046 -> 0.014m)
    twig_bases = canopy_anchors[:24]
    for ti, tb in enumerate(twig_bases):
        ang = float(rng_br.uniform(0.0, math.tau))
        radial = Vector((tb.x, tb.y, 0.0))
        if radial.length > 0.2:
            radial.normalize()
        else:
            radial = Vector((math.cos(ang), math.sin(ang), 0.0))
        tw_dir = (radial * 0.72 + Vector((math.cos(ang) * 0.45, math.sin(ang) * 0.45, float(rng_br.uniform(0.32, 0.85))))).normalized()
        tw_len = float(rng_br.uniform(0.65, 1.15))
        t_mid = tb + tw_dir * (tw_len * 0.52) + Vector((0.0, 0.0, 0.14))
        t_end = tb + tw_dir * tw_len
        _loft_curved_tube(bm, uv_layer, col_layer, tb, t_mid, t_end, 0.044, 0.014, rings=5, segs=6, v_offset=4.8, collar_flare=0.14)
        canopy_anchors.append(t_end.copy())

    link_mesh("NangkaTrunk", bm, [bark_mat])

    # C. 8 Lifelike Asymmetric Lobed Indonesian Jackfruits + Curved Woody Peduncles
    fbm = bmesh.new()
    f_uv = fbm.loops.layers.uv.new("UVMap")
    f_col = fbm.loops.layers.color.new("Col")

    sbm = bmesh.new()
    s_uv = sbm.loops.layers.uv.new("UVMap")
    s_col = sbm.loops.layers.color.new("Col")

    for idx, (anchor, center, rad, len_scale, ripeness) in enumerate(fruit_specs):
        av = Vector(anchor)
        cv = Vector(center)
        out_vec = Vector((cv.x, cv.y, 0.0))
        out_dir = out_vec.normalized() if out_vec.length > 1e-4 else Vector((1.0, 0.0, 0.0))
        top_pt = Vector((cv.x, cv.y, cv.z + rad * len_scale * 0.82))
        mid_stem = av.lerp(top_pt, 0.52) + Vector((out_dir.x * 0.06, out_dir.y * 0.06, 0.08))
        _loft_curved_tube(sbm, s_uv, s_col, av, mid_stem, top_pt, 0.030, 0.020, rings=6, segs=8, v_offset=0.5, collar_flare=0.35)
        # Flared woody collar cap nested in fruit top dimple
        _loft_curved_tube(
            sbm, s_uv, s_col,
            top_pt + Vector((0.0, 0.0, 0.035)),
            top_pt + Vector((0.0, 0.0, 0.008)),
            top_pt - Vector((0.0, 0.0, 0.025)),
            0.024, 0.056, rings=3, segs=10, v_offset=1.0, collar_flare=0.0,
        )

        u_segs, v_segs = 36, 26
        f_grid = []
        # Ripeness palette: young gori olive-green -> mature nangka tua golden-ochre
        base_r = 0.78 * (1.0 - ripeness) + 1.00 * ripeness
        base_g = 0.88 * (1.0 - ripeness) + 0.90 * ripeness
        base_b = 0.48 * (1.0 - ripeness) + 0.56 * ripeness

        for iv in range(v_segs + 1):
            tv = iv / float(v_segs)
            phi = tv * math.pi  # 0=top stem dimple, pi=bottom apex
            nz = math.cos(phi)
            sin_p = math.sin(phi)
            bend = 0.036 * (1.0 - nz * nz)
            dimple = -0.048 * max(0.0, (nz - 0.82) / 0.18) ** 2.0 if nz > 0.82 else 0.0
            pear = 1.0 + 0.14 * math.sin((nz - 0.35) * 2.2) - 0.12 * max(0.0, nz)

            row = []
            for iu in range(u_segs + 1):
                tu = iu / float(u_segs)
                ang = tu * math.tau
                lobe = 1.0 + 0.085 * math.sin(ang * 3.0 + idx * 1.7) + 0.055 * math.cos(ang * 2.0 - nz * 2.6 + idx)
                tubercle = 0.009 * max(0.0, math.sin(nz * 34.0 + ang * 14.0) * math.cos(nz * 28.0 - ang * 11.0))
                rr = max(0.006, rad * sin_p * pear * lobe * 0.92 + tubercle)
                px = cv.x + out_dir.x * bend + math.cos(ang) * rr
                py = cv.y + out_dir.y * bend + math.sin(ang) * rr
                pz = cv.z + nz * rad * len_scale + dimple
                v = fbm.verts.new((px, py, pz))

                # Vertex color AO: dark olive-brown in stem hollow & lobe creases
                crease = max(0.0, min(1.0, (lobe - 0.88) / 0.24))
                hollow = 1.0 - max(0.0, (nz - 0.80) / 0.20) * 0.55
                ao_mix = (0.52 + 0.48 * crease) * hollow
                cr = 0.42 * (1.0 - ao_mix) + base_r * ao_mix
                cg = 0.40 * (1.0 - ao_mix) + base_g * ao_mix
                cb = 0.24 * (1.0 - ao_mix) + base_b * ao_mix
                row.append((v, tu * 2.4, tv * 2.2, (min(1.0, cr), min(1.0, cg), min(1.0, cb), 1.0)))
            f_grid.append(row)

        for iv in range(v_segs):
            for iu in range(u_segs):
                v00, u00, w00, c00 = f_grid[iv][iu]
                v10, u10, w10, c10 = f_grid[iv][iu + 1]
                v11, u11, w11, c11 = f_grid[iv + 1][iu + 1]
                v01, u01, w01, c01 = f_grid[iv + 1][iu]
                f = fbm.faces.new((v00, v01, v11, v10))
                f.smooth = True
                for loop, uv, col in zip(f.loops, ((u00, w00), (u01, w01), (u11, w11), (u10, w10)), (c00, c01, c11, c10)):
                    loop[f_uv].uv = uv
                    loop[f_col] = col

    link_mesh("BuahNangka", fbm, [jf_mat])
    link_mesh("NangkaStems", sbm, [bark_mat])

    # D. Lush Volumetric Multi-Layered 3D Leaf Bough Clusters (165 curved 3x2 shells!)
    foliage_img = _make_artocarpus_branchlet_tex(512)
    foliage_mat = bpy.data.materials.new("JackfruitFoliageCards")
    foliage_mat.use_nodes = True
    fnt = foliage_mat.node_tree
    fbsdf = fnt.nodes["Principled BSDF"]
    ftex = fnt.nodes.new("ShaderNodeTexImage")
    ftex.image = foliage_img
    fnt.links.new(ftex.outputs["Color"], fbsdf.inputs["Base Color"])
    fnt.links.new(ftex.outputs["Alpha"], fbsdf.inputs["Alpha"])
    set_bsdf(fbsdf, ["Roughness"], 0.48)
    if hasattr(foliage_mat, "blend_method"):
        foliage_mat.blend_method = "CLIP"
    if hasattr(foliage_mat, "alpha_threshold"):
        foliage_mat.alpha_threshold = 0.40

    lbm = bmesh.new()
    l_uv = lbm.loops.layers.uv.new("UVMap")
    l_col = lbm.loops.layers.color.new("Col")
    crown_center = Vector((0.0, 0.0, 4.6))
    rng_lf = np.random.default_rng(199755)
    target_shells = 165
    per_anchor = max(2, target_shells // max(1, len(canopy_anchors)))
    shell_count = 0

    for cc in canopy_anchors:
        for _ in range(per_anchor):
            if shell_count >= target_shells:
                break
            off = Vector((
                float(rng_lf.uniform(-0.78, 0.78)),
                float(rng_lf.uniform(-0.78, 0.78)),
                float(rng_lf.uniform(-0.28, 0.62)),
            ))
            pos = cc + off
            if pos.z < 2.75:
                pos.z = 2.75 + float(rng_lf.uniform(0.05, 0.45))
            w = float(rng_lf.uniform(1.05, 1.58))
            h = float(rng_lf.uniform(1.05, 1.58))
            out_dir = (pos - crown_center)
            out_dist = out_dir.length
            base_yaw = math.atan2(out_dir.y, out_dir.x) if out_dist > 0.2 else float(rng_lf.uniform(0.0, math.tau))
            rot = Euler((
                float(rng_lf.uniform(-0.62, 0.35)),
                float(rng_lf.uniform(-0.48, 0.48)),
                base_yaw + float(rng_lf.uniform(-0.85, 0.85)),
            )).to_matrix()

            # 3x2 curved arched shell (droops lengthwise & cups crosswise!)
            s_grid = []
            for iy in range(3):
                tv = iy / 2.0
                ly = (tv - 0.5) * h
                arch_z = -0.22 * h * (tv * tv) + 0.14 * h * tv
                row = []
                for ix in range(4):
                    tu = ix / 3.0
                    lx = (tu - 0.5) * w
                    cup_z = -0.14 * w * ((tu - 0.5) * 2.0) ** 2
                    local_pt = Vector((lx, ly, arch_z + cup_z))
                    world_pt = pos + rot @ local_pt
                    v = lbm.verts.new(world_pt)
                    # Canopy AO: darker inner core (0.48) -> sunlit outer crown (1.04)
                    ao_t = max(0.0, min(1.0, (out_dist - 0.8) / 2.4))
                    z_t = max(0.0, min(1.0, (world_pt.z - 3.0) / 3.6))
                    ao = 0.48 + 0.38 * ao_t + 0.18 * z_t
                    cr = min(1.04, ao * (0.94 + 0.10 * z_t))
                    cg = min(1.04, ao * (0.98 + 0.06 * z_t))
                    cb = min(1.04, ao * 0.88)
                    row.append((v, tu, tv, (cr, cg, cb, 1.0)))
                s_grid.append(row)

            for iy in range(2):
                for ix in range(3):
                    v00, u00, w00, c00 = s_grid[iy][ix]
                    v10, u10, w10, c10 = s_grid[iy][ix + 1]
                    v11, u11, w11, c11 = s_grid[iy + 1][ix + 1]
                    v01, u01, w01, c01 = s_grid[iy + 1][ix]
                    f = lbm.faces.new((v00, v10, v11, v01))
                    f.smooth = True
                    for loop, uv, col in zip(f.loops, ((u00, w00), (u10, w10), (u11, w11), (u01, w01)), (c00, c10, c11, c01)):
                        loop[l_uv].uv = uv
                        loop[l_col] = col
            shell_count += 1

    canopy_obj = link_mesh("NangkaCanopy", lbm, [foliage_mat])
    # Set smooth outward crown normals so sunlight wraps naturally over the entire canopy!
    canopy_mesh = canopy_obj.data
    custom_normals = []
    for v in canopy_mesh.vertices:
        n = (v.co - crown_center)
        custom_normals.append(n.normalized() if n.length > 1e-4 else Vector((0.0, 0.0, 1.0)))
    try:
        canopy_mesh.normals_split_custom_set_from_vertices(custom_normals)
    except Exception:
        pass

    # E. V-cut Sap Wound facing +X/-Y (towards spawn path in Three.js +X/+Z!)
    wbm = bmesh.new()
    add_box(wbm, 0.42, -0.22, 1.08, 0.08, 0.22, 0.16, 0, Euler((0.0, 0.25, -0.5)))
    add_box(wbm, 0.45, -0.24, 1.05, 0.04, 0.16, 0.12, 1, Euler((0.0, 0.0, -0.5)))
    add_cyl(wbm, (0.47, -0.24, 1.06), (0.48, -0.25, 0.84), 0.028, 0.012, 8, 1)
    add_cyl(wbm, (0.46, -0.28, 1.04), (0.47, -0.30, 0.90), 0.018, 0.008, 7, 1)
    link_mesh("SapWound", wbm, [cut_wood_mat, sap_mat])

    out_path = os.path.join(OUT_DIR, "pohon_nangka.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True, export_texcoords=True, export_normals=True, export_materials="EXPORT")
    print(f"[hero] Exported {out_path} ({os.path.getsize(out_path)/1024:.1f} KB, shells={shell_count}, anchors={len(canopy_anchors)})")


# ============================================================
# 3. KAMPUNG_90S_KIT.GLB — 1:1 Real-World Meter Nostalgia 1990s Indonesian Kampung Props!
# ============================================================
def build_kampung_90s_kit_glb():
    reset_scene()

    wood_dark = make_mat("WoodDark", (0.20, 0.12, 0.07), roughness=0.88)
    wood_plank = make_mat("WoodPlank", (0.38, 0.24, 0.13), roughness=0.84)
    bamboo = make_mat("Bamboo90s", (0.60, 0.46, 0.23), roughness=0.76)
    terracotta = make_mat("Genteng90s", (0.44, 0.17, 0.09), roughness=0.82)
    gedek = make_mat("Gedek90s", (0.50, 0.38, 0.22), roughness=0.90)
    plaster_cream = make_mat("TembokKapur90s", (0.76, 0.69, 0.56), roughness=0.92)
    stone_base = make_mat("BatuKali90s", (0.24, 0.23, 0.21), roughness=0.94)
    win_glow = make_mat("KampungWindowGlow", (0.98, 0.78, 0.36), roughness=0.22, emission=(1.0, 0.70, 0.26), emission_strength=2.2)

    # Wire bamboo-fence.jpg onto Gedek90s if available for crisp woven detail
    bamboo_img_path = os.path.join(ASSETS_DIR, "bamboo-fence.jpg")
    if os.path.exists(bamboo_img_path):
        gnt = gedek.node_tree
        gbsdf = gnt.nodes["Principled BSDF"]
        gimg = bpy.data.images.load(bamboo_img_path)
        gimg.colorspace_settings.name = "sRGB"
        gimg.pack()
        gtex = gnt.nodes.new("ShaderNodeTexImage")
        gtex.image = gimg
        gnt.links.new(gtex.outputs["Color"], gbsdf.inputs["Base Color"])
        gbump = gnt.nodes.new("ShaderNodeBump")
        gbump.inputs["Strength"].default_value = 0.35
        gbump.inputs["Distance"].default_value = 0.02
        gnt.links.new(gtex.outputs["Color"], gbump.inputs["Height"])
        gnt.links.new(gbump.outputs["Normal"], gbsdf.inputs["Normal"])
    bulb_glow = make_mat("Bohlam90s", (1.0, 0.88, 0.54), roughness=0.1, emission=(1.0, 0.80, 0.32), emission_strength=4.0)
    chalkboard = make_mat("PapanKapur", (0.08, 0.14, 0.10), roughness=0.92)
    glass_jar = make_mat("ToplesGlass", (0.85, 0.94, 0.96), roughness=0.10, coat=1.0, alpha=0.34)
    lid_red = make_mat("TutupMerah", (0.80, 0.11, 0.11), roughness=0.42, coat=0.4)
    bmx_blue = make_mat("BMXBlue", (0.07, 0.32, 0.78), roughness=0.28, metallic=0.65, coat=0.8)
    bmx_yellow = make_mat("BMXYellow", (0.96, 0.76, 0.08), roughness=0.35, metallic=0.25)
    tire_black = make_mat("TireBlack", (0.06, 0.06, 0.07), roughness=0.92)
    chrome = make_mat("Chrome", (0.86, 0.88, 0.90), roughness=0.18, metallic=0.95)
    swallow_white = make_mat("SwallowWhite", (0.93, 0.93, 0.90), roughness=0.82)
    swallow_blue = make_mat("SwallowBlue", (0.10, 0.36, 0.78), roughness=0.72)
    pole_steel = make_mat("TiangListrik", (0.28, 0.30, 0.32), roughness=0.62, metallic=0.7)
    kite_red = make_mat("LayanganRed", (0.88, 0.16, 0.16), roughness=0.68)
    kite_yellow = make_mat("LayanganYellow", (0.96, 0.82, 0.16), roughness=0.68)
    pad_mat = make_mat("LotusPadMat", (0.15, 0.38, 0.13), roughness=0.38, coat=0.3)
    petal_mat = make_mat("LotusPetal", (0.95, 0.48, 0.72), roughness=0.36, sheen=0.5)
    pod_mat = make_mat("LotusSeedPod", (0.92, 0.74, 0.14), roughness=0.55)
    reed_mat = make_mat("CattailStalk", (0.20, 0.36, 0.12), roughness=0.68)
    head_mat = make_mat("CattailHead", (0.25, 0.12, 0.06), roughness=0.95, sheen=0.45)

    # 1. WoodenPier90s — surface planks top at EXACT Z = 0.0 local, extending X=-0.68..0.68 (width 1.36m), Y=-1.9..1.9 (len 3.8m)
    bm = bmesh.new()
    for i in range(18):
        py = -1.80 + i * 0.212
        add_box(bm, 0.0, py, -0.025, 1.34, 0.185, 0.05, 0)
    # Side stringers beneath planks
    for sx in (-0.52, 0.52):
        add_box(bm, sx, 0.0, -0.09, 0.10, 3.82, 0.09, 1)
    # 6 vertical bamboo/timber pilings reaching down to Z = -1.15m into pond bed
    for px in (-0.56, 0.56):
        for py in (-1.55, 0.0, 1.55):
            add_cyl(bm, (px, py, -1.15), (px, py, 0.48 if py > 1.2 else 0.04), 0.065, 0.058, 8, 1)
    # Simple low mooring rope crossbars at pond tip
    add_cyl(bm, (-0.56, 1.55, 0.42), (0.56, 1.55, 0.42), 0.018, 0.018, 6, 2)
    link_mesh("WoodenPier90s", bm, [wood_plank, wood_dark, bamboo])

    # 2. PosRonda90s — 2.5m x 2.5m x 3.15m Siskamling Guard Post RT 04!
    bm = bmesh.new()
    # Floor platform (Z = 0.0..0.48)
    for px in (-1.08, 1.08):
        for py in (-1.08, 1.08):
            add_cyl(bm, (px, py, 0.0), (px, py, 2.38), 0.085, 0.08, 8, 0)
    add_box(bm, 0.0, 0.0, 0.44, 2.35, 2.35, 0.09, 1)
    # Raised bamboo seating rim on back & left/right sides
    add_box(bm, 0.0, 0.85, 0.55, 2.25, 0.58, 0.06, 2)
    add_box(bm, 0.0, 1.12, 1.08, 2.28, 0.06, 1.02, 3)  # rear bamboo gedek wall
    # Blackboard jadwal ronda inside
    add_box(bm, -0.35, 1.06, 1.38, 0.92, 0.04, 0.62, 4)
    # Hanging bamboo Kentongan on front-right post!
    add_cyl(bm, (0.92, -1.16, 1.55), (0.92, -1.16, 1.05), 0.065, 0.065, 10, 2)
    add_cyl(bm, (0.92, -1.16, 1.78), (0.92, -1.16, 1.55), 0.009, 0.009, 6, 0)
    # Terracotta hipped roof (Z = 2.30..3.18)
    vb = [bm.verts.new((-1.55, -1.55, 2.26)), bm.verts.new((1.55, -1.55, 2.26)), bm.verts.new((1.55, 1.55, 2.26)), bm.verts.new((-1.55, 1.55, 2.26))]
    vt = [bm.verts.new((-0.65, 0.0, 3.16)), bm.verts.new((0.65, 0.0, 3.16))]
    for fc in [(vb[0], vb[1], vt[1], vt[0]), (vb[2], vb[3], vt[0], vt[1]), (vb[1], vb[2], vt[1]), (vb[3], vb[0], vt[0])]:
        bm.faces.new(fc).material_index = 5
    # Hanging 5-watt yellow tungsten bulb in center
    add_cyl(bm, (0, 0, 2.28), (0, 0, 1.92), 0.008, 0.008, 6, 0)
    ret = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=8, radius=0.075, matrix=Matrix.Translation((0, 0, 1.88)))
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = 6
    link_mesh("PosRonda90s", bm, [wood_dark, wood_plank, bamboo, gedek, chalkboard, terracotta, bulb_glow])

    # 3. LincakBambu — 1.55m x 0.65m x 0.46m bamboo bench
    bm = bmesh.new()
    for lx in (-0.65, 0.65):
        for ly in (-0.25, 0.25):
            add_cyl(bm, (lx, ly, 0.0), (lx, ly, 0.44), 0.036, 0.034, 8, 0)
    for lx in (-0.65, 0.65):
        add_cyl(bm, (lx, -0.27, 0.20), (lx, 0.27, 0.20), 0.025, 0.025, 6, 0)
    for si in range(7):
        sy = -0.26 + si * 0.087
        add_cyl(bm, (-0.77, sy, 0.45), (0.77, sy, 0.45), 0.028, 0.028, 7, 0)
    link_mesh("LincakBambu", bm, [bamboo])

    # 4. ToplesTutupMerah — classic 90s clear plastic snack jar w/ red screw cap (17cm wide x 24cm tall)
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 0.0), (0, 0, 0.19), 0.082, 0.082, 16, 0)
    add_cyl(bm, (0, 0, 0.19), (0, 0, 0.238), 0.072, 0.072, 16, 1)
    link_mesh("ToplesTutupMerah", bm, [glass_jar, lid_red])

    # 5. SepedaBMX90s — classic 90s kid's BMX bicycle (1.32m long x 0.82m tall, grounded Z=0)
    bm = bmesh.new()
    def add_wheel(wx, wy, wz, rad):
        segs = 20
        for s in range(segs):
            a0 = (s / segs) * math.tau
            a1 = ((s + 1) / segs) * math.tau
            p0 = (wx + math.cos(a0) * rad, wy, wz + math.sin(a0) * rad)
            p1 = (wx + math.cos(a1) * rad, wy, wz + math.sin(a1) * rad)
            add_cyl(bm, p0, p1, 0.032, 0.032, 6, 2)
        for s in range(8):
            a = (s / 8) * math.tau
            add_cyl(bm, (wx, wy, wz), (wx + math.cos(a) * rad, wy, wz + math.sin(a) * rad), 0.006, 0.006, 4, 3)

    add_wheel(-0.42, 0.0, 0.24, 0.22)
    add_wheel(0.42, 0.0, 0.24, 0.22)
    # BMX Frame triangles
    add_cyl(bm, (-0.42, 0.0, 0.24), (-0.06, 0.0, 0.26), 0.018, 0.018, 6, 0)
    add_cyl(bm, (-0.42, 0.0, 0.24), (-0.16, 0.0, 0.56), 0.018, 0.018, 6, 0)
    add_cyl(bm, (-0.06, 0.0, 0.26), (-0.18, 0.0, 0.62), 0.020, 0.020, 6, 0)
    add_cyl(bm, (-0.06, 0.0, 0.26), (0.30, 0.0, 0.56), 0.022, 0.022, 6, 0)
    add_cyl(bm, (-0.16, 0.0, 0.56), (0.30, 0.0, 0.56), 0.020, 0.020, 6, 0)
    add_cyl(bm, (0.42, 0.0, 0.24), (0.28, 0.0, 0.72), 0.018, 0.018, 6, 0)
    # High BMX crossbar handlebars + seat
    add_cyl(bm, (0.28, -0.26, 0.80), (0.28, 0.26, 0.80), 0.016, 0.016, 6, 3)
    add_cyl(bm, (0.28, -0.26, 0.80), (0.28, -0.20, 0.80), 0.022, 0.022, 6, 1)
    add_cyl(bm, (0.28, 0.26, 0.80), (0.28, 0.20, 0.80), 0.022, 0.022, 6, 1)
    add_box(bm, -0.19, 0.0, 0.64, 0.20, 0.11, 0.055, 2)
    # Slight leaning kickstand angle
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Euler((0.14, 0, 0)).to_matrix(), verts=bm.verts)
    link_mesh("SepedaBMX90s", bm, [bmx_blue, bmx_yellow, tire_black, chrome])

    # 6. SandalJepitSwallow — pair of white rubber flip-flops with classic blue straps (23cm!)
    bm = bmesh.new()
    for sx, yaw in [(-0.08, 0.18), (0.09, -0.24)]:
        sole_ret = bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((sx, 0.0, 0.009)) @ Euler((0, 0, yaw)).to_matrix().to_4x4() @ Matrix.Diagonal((0.095, 0.23, 0.018, 1.0)))
        for v in sole_ret["verts"]:
            for f in v.link_faces:
                f.material_index = 0
        # Y-strap
        rot = Euler((0, 0, yaw)).to_matrix()
        p_tip = Vector((sx, 0.0, 0.018)) + rot @ Vector((0, 0.068, 0.005))
        p_l = Vector((sx, 0.0, 0.018)) + rot @ Vector((-0.036, -0.02, 0.005))
        p_r = Vector((sx, 0.0, 0.018)) + rot @ Vector((0.036, -0.02, 0.005))
        p_top = Vector((sx, 0.0, 0.018)) + rot @ Vector((0, 0.028, 0.038))
        add_cyl(bm, p_tip, p_top, 0.008, 0.008, 6, 1)
        add_cyl(bm, p_l, p_top, 0.008, 0.008, 6, 1)
        add_cyl(bm, p_r, p_top, 0.008, 0.008, 6, 1)
    link_mesh("SandalJepitSwallow", bm, [swallow_white, swallow_blue])

    # 7. TiangListrik90s — 7.2m utility pole with crossarms
    bm = bmesh.new()
    add_cyl(bm, (0, 0, 0), (0, 0, 7.2), 0.11, 0.07, 10, 0)
    add_box(bm, 0, 0, 6.65, 1.65, 0.09, 0.09, 0)
    add_box(bm, 0, 0, 6.15, 1.35, 0.08, 0.08, 0)
    for ix in (-0.65, 0.0, 0.65):
        add_cyl(bm, (ix, 0, 6.68), (ix, 0, 6.84), 0.035, 0.022, 6, 1)
    link_mesh("TiangListrik90s", bm, [pole_steel, chrome])

    # 8. LayanganPutus — classic diamond Indonesian kite (0.48m tall) + tail ribbon
    bm = bmesh.new()
    v_top = bm.verts.new((0, 0, 0.28))
    v_bot = bm.verts.new((0, 0, -0.22))
    v_mid = bm.verts.new((0, 0.02, 0.06))
    v_l = bm.verts.new((-0.24, 0, 0.06))
    v_r = bm.verts.new((0.24, 0, 0.06))
    bm.faces.new((v_top, v_l, v_mid)).material_index = 0
    bm.faces.new((v_top, v_mid, v_r)).material_index = 0
    bm.faces.new((v_l, v_bot, v_mid)).material_index = 1
    bm.faces.new((v_mid, v_bot, v_r)).material_index = 1
    add_cyl(bm, (0, 0.025, 0.28), (0, 0.025, -0.22), 0.006, 0.006, 5, 2)
    add_cyl(bm, (-0.24, 0.025, 0.06), (0.24, 0.025, 0.06), 0.006, 0.006, 5, 2)
    add_cyl(bm, (0, 0, -0.22), (0.14, 0.04, -0.68), 0.012, 0.005, 4, 1)
    link_mesh("LayanganPutus", bm, [kite_red, kite_yellow, bamboo])

    # 9. LotusPad — REALISTIC 42cm diameter curled lily pad!
    bm = bmesh.new()
    rings, segs, vn = 4, 24, 0.25
    cv = bm.verts.new((0, 0, 0.0))
    rvs = []
    for ri in range(1, rings + 1):
        rr = ri / rings
        rvs.append([bm.verts.new((math.cos(vn + s / segs * (math.tau - 2 * vn)) * 0.21 * rr, math.sin(vn + s / segs * (math.tau - 2 * vn)) * 0.21 * rr, (rr ** 3) * 0.024)) for s in range(segs + 1)])
    for s in range(segs):
        bm.faces.new((cv, rvs[0][s], rvs[0][s + 1])).smooth = True
    for ri in range(rings - 1):
        for s in range(segs):
            bm.faces.new((rvs[ri][s], rvs[ri + 1][s], rvs[ri + 1][s + 1], rvs[ri][s + 1])).smooth = True
    link_mesh("LotusPad", bm, [pad_mat])

    # 10. LotusBlossom — REALISTIC 18cm lotus flower
    pbm = bmesh.new()
    for ring_i, (cnt, tilt, plen, pw) in enumerate([(8, 1.0, 0.10, 0.032), (6, 0.58, 0.08, 0.026)]):
        for i in range(cnt):
            a = (i / cnt) * math.tau + ring_i * 0.4
            mp = Euler((0, 0, a)).to_matrix().to_4x4() @ Euler((tilt, 0, 0)).to_matrix().to_4x4() @ Matrix.Translation((0, plen * 0.5, 0.02)) @ Matrix.Diagonal((pw, plen * 0.6, 0.01, 1.0))
            ret = bmesh.ops.create_uvsphere(pbm, u_segments=7, v_segments=5, radius=1.0, matrix=mp)
            for v in ret["verts"]:
                for f in v.link_faces:
                    f.material_index = 0; f.smooth = True
    ret = bmesh.ops.create_cone(pbm, cap_ends=True, segments=8, radius1=0.02, radius2=0.03, depth=0.032, matrix=Matrix.Translation((0, 0, 0.03)))
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = 1; f.smooth = True
    link_mesh("LotusBlossom", pbm, [petal_mat, pod_mat])

    # 11. CattailReed — 1.45m tall
    rbm = bmesh.new()
    add_cyl(rbm, (0, 0, 0), (0, 0, 1.45), 0.014, 0.006, 6, 0)
    add_cyl(rbm, (0, 0, 1.12), (0, 0, 1.34), 0.032, 0.028, 8, 1)
    link_mesh("CattailReed", rbm, [reed_mat, head_mat])

    # 12. JogloHouse — 10.5m x 8.2m x 6.2m authentic 1990s Javanese Kampung house (stone plinth, lime wall, woven gedek, porch pillars, fascia & 2-tier terracotta roof!)
    hbm = bmesh.new()
    # Deep stone foundation plinth (mat 5 = stone_base)
    add_box(hbm, 0, 0, -0.75, 9.8, 7.6, 2.5, 5)
    # Aged cream lime-plastered lower wall (mat 4 = plaster_cream)
    add_box(hbm, 0, 0.35, 1.05, 7.9, 5.4, 1.25, 4)
    # Upper woven bamboo gedek wall (mat 1 = gedek)
    add_box(hbm, 0, 0.35, 2.55, 7.82, 5.32, 1.85, 1)
    # Wooden corner beams & horizontal mid-rail (mat 0 = wood_dark)
    for cx in (-3.95, 3.95):
        for cy in (-2.30, 3.00):
            add_box(hbm, cx, cy, 1.98, 0.22, 0.22, 3.1, 0)
    add_box(hbm, 0, -2.30, 1.65, 8.1, 0.16, 0.12, 0)
    # Front porch (serambi) columns & railing
    for px in (-4.1, -1.5, 1.5, 4.1):
        add_box(hbm, px, -3.1, 1.82, 0.20, 0.20, 2.75, 0)
    add_box(hbm, -2.8, -3.1, 0.98, 2.4, 0.10, 0.10, 0)
    add_box(hbm, 2.8, -3.1, 0.98, 2.4, 0.10, 0.10, 0)
    # Recessed wooden door & shuttered krepyak windows with warm evening glass
    add_box(hbm, 0, -2.36, 1.58, 1.18, 0.12, 2.15, 0)
    for wx in (-2.35, 2.35):
        add_box(hbm, wx, -2.33, 2.02, 1.38, 0.10, 1.16, 0)
        add_box(hbm, wx, -2.38, 2.02, 1.12, 0.06, 0.92, 3)
        # Window mullion crossbars
        add_box(hbm, wx, -2.42, 2.02, 0.06, 0.04, 0.96, 0)
        add_box(hbm, wx, -2.42, 2.02, 1.16, 0.04, 0.06, 0)
    # Roof wooden fascia trim (lisplang)
    add_box(hbm, 0, -4.3, 3.05, 11.4, 0.14, 0.18, 0)
    add_box(hbm, 0, 4.3, 3.05, 11.4, 0.14, 0.18, 0)
    # Two-tier Limasan/Joglo terracotta tile roof (mat 2 = terracotta)
    vb = [hbm.verts.new((-5.8, -4.4, 3.05)), hbm.verts.new((5.8, -4.4, 3.05)), hbm.verts.new((5.8, 4.4, 3.05)), hbm.verts.new((-5.8, 4.4, 3.05))]
    vm = [hbm.verts.new((-3.2, -2.15, 4.55)), hbm.verts.new((3.2, -2.15, 4.55)), hbm.verts.new((3.2, 2.15, 4.55)), hbm.verts.new((-3.2, 2.15, 4.55))]
    vt = [hbm.verts.new((-1.75, 0.0, 6.2)), hbm.verts.new((1.75, 0.0, 6.2))]
    for i in range(4):
        ni = (i + 1) % 4
        hbm.faces.new((vb[i], vb[ni], vm[ni], vm[i])).material_index = 2
    for fc in [(vm[0], vm[1], vt[1], vt[0]), (vm[2], vm[3], vt[0], vt[1]), (vm[1], vm[2], vt[1]), (vm[3], vm[0], vt[0])]:
        hbm.faces.new(fc).material_index = 2
    add_box_uv(hbm, scale=0.45)
    link_mesh("JogloHouse", hbm, [wood_dark, gedek, terracotta, win_glow, plaster_cream, stone_base])

    out_path = os.path.join(OUT_DIR, "kampung_90s_kit.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_yup=True, export_texcoords=True, export_normals=True, export_materials="EXPORT")
    print(f"[hero] Exported {out_path} ({os.path.getsize(out_path)/1024:.1f} KB)")


def main():
    if "--only-nangka" in sys.argv:
        build_pohon_nangka_glb()
        return
    build_dragonfly_glb()
    build_pohon_nangka_glb()
    build_kampung_90s_kit_glb()


if __name__ == "__main__":
    main()
