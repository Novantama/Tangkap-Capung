"""
Blender 5.3 script: Generates ultra-detailed anatomical 3D hero models packed with
high-resolution procedural PNG textures (albedo, alpha venation, faceted eye normals,
spiky jackfruit rind bump, curled lotus petals, Indonesian Joglo/Limasan kampung house):
  1. public/models/dragonfly.glb       (multi-part Odonata rig meshes: BodyThoraxAbdomen, CompoundEyes, SpinyLegs, ForeWingL/R, HindWingL/R)
  2. public/models/kampung_hero_kit.glb (JackfruitCluster, SapWound, LotusPad, LotusBlossom, CattailReed, JogloHouse)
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
TEX_CACHE = os.path.join(PROJECT_ROOT, "raw_assets", "generated_tex")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TEX_CACHE, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_bsdf_input(bsdf, names, value):
    for name in names:
        if name in bsdf.inputs:
            bsdf.inputs[name].default_value = value
            return


def make_image_from_array(name, arr, colorspace="sRGB"):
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
    """Creates a crisp high-res RGBA dragonfly wing venation texture with costal spar, nodus, hexagonal cells & pterostigma."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size - 1)
    # x = spanwise (0 base -> 1 tip), y = chordwise (0 trailing -> 1 leading edge)
    alpha = np.zeros((size, size), dtype=np.float32)
    rgb = np.ones((size, size, 3), dtype=np.float32) * np.array([0.88, 0.94, 0.98], dtype=np.float32)

    # Wing silhouette mask (organic tapered Odonata wing)
    lead = 0.90 - 0.14 * np.power(np.clip(x - 0.65, 0.0, 1.0) / 0.35, 2.0) - 0.08 * np.power(1.0 - x, 2.5)
    trail = 0.18 + 0.30 * np.power(x, 1.6) + 0.24 * np.power(1.0 - x, 3.0)
    tip_cut = 1.0 - np.clip((x - 0.94) / 0.06, 0.0, 1.0)
    inside = (y <= lead) & (y >= trail) & (x <= 0.995)

    # Faint translucent membrane inside wing
    alpha[inside] = 0.20 + 0.16 * (1.0 - x[inside]) * 0.6
    # Subtle amber tint near wing base (basal spot)
    basal = np.exp(-((x / 0.18) ** 2))
    rgb[:, :, 0] += basal * 0.12
    rgb[:, :, 1] += basal * 0.05
    rgb[:, :, 2] -= basal * 0.15

    # Hexagonal / Voronoi-like cross-vein cellular network
    f1 = np.abs(np.sin((x * 26.0 + y * 5.0) * math.pi))
    f2 = np.abs(np.sin((y * 16.0 - x * 6.0) * math.pi))
    f3 = np.abs(np.sin((x * 18.0 - y * 14.0 + 0.35) * math.pi))
    vein_grid = np.minimum(np.minimum(f1, f2), f3)
    cross_veins = np.clip(1.0 - vein_grid / 0.14, 0.0, 1.0) * inside

    # Primary longitudinal spars
    spar_y = np.stack([
        lead - 0.012,
        lead - 0.095,
        0.64 - 0.05 * x,
        0.48 + 0.04 * x,
        0.34 + 0.14 * x,
    ], axis=0)
    long_vein = np.zeros_like(alpha)
    for i, sy in enumerate(spar_y):
        thickness = 0.022 if i == 0 else (0.014 if i == 1 else 0.009)
        long_vein = np.maximum(long_vein, np.clip(1.0 - np.abs(y - sy) / thickness, 0.0, 1.0))
    long_vein *= inside

    # Trailing rim outline
    rim = np.clip(1.0 - np.abs(y - trail) / 0.016, 0.0, 1.0) * inside

    # Nodus notch dark joint near mid-leading edge
    nodus = np.exp(-(((x - 0.46) / 0.022) ** 2 + ((y - (lead - 0.04)) / 0.035) ** 2))

    # Pterostigma opaque dark-amber rectangle near wing tip
    ptero = ((x > 0.77) & (x < 0.885) & (y > lead - 0.098) & (y < lead - 0.015)).astype(np.float32) * inside

    vein_total = np.clip(np.maximum(np.maximum(long_vein, rim), cross_veins * 0.72) + nodus * 0.9, 0.0, 1.0)
    dark_vein = np.array([0.08, 0.11, 0.13], dtype=np.float32)
    amber_ptero = np.array([0.42, 0.20, 0.06], dtype=np.float32)

    rgb = rgb * (1.0 - vein_total[:, :, None]) + dark_vein[None, None, :] * vein_total[:, :, None]
    rgb = rgb * (1.0 - ptero[:, :, None]) + amber_ptero[None, None, :] * ptero[:, :, None]

    alpha = np.clip(np.maximum(alpha, vein_total * 0.96), 0.0, 1.0)
    alpha = np.maximum(alpha, ptero * 0.95)
    alpha *= np.where(inside, tip_cut, 0.0)

    rgba = np.concatenate([np.clip(rgb, 0.0, 1.0), alpha[:, :, None]], axis=2)
    return make_image_from_array("DragonflyWingVenation", rgba, "sRGB")


def make_compound_eye_normal(size=256):
    """Generates ommatidia hexagonal micro-facet normal map for dragonfly compound eyes."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    freq = 36.0
    u = x * freq
    v = y * freq
    h = np.sin(u * 2 * math.pi) * np.sin(v * 2 * math.pi) + np.sin((u + v * 0.5) * 2 * math.pi) * 0.6
    dy, dx = np.gradient(h)
    nx = np.clip(-dx * 1.4, -1.0, 1.0) * 0.5 + 0.5
    ny = np.clip(-dy * 1.4, -1.0, 1.0) * 0.5 + 0.5
    nz = np.full_like(nx, 0.92)
    rgb = np.stack([nx, ny, nz], axis=2)
    return make_image_from_array("CompoundEyeNormal", rgb, "Non-Color")


def make_jackfruit_rind_textures(size=512):
    """Generates spiky hexagonal jackfruit rind albedo + bump normal map."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size)
    fu = x * 18.0
    fv = y * 14.0
    # Hexagonal bumps
    row_shift = np.floor(fv) % 2 * 0.5
    du = ((fu + row_shift) % 1.0) - 0.5
    dv = (fv % 1.0) - 0.5
    dist = np.sqrt(du * du + dv * dv)
    spike = np.clip(1.0 - dist / 0.48, 0.0, 1.0) ** 1.4
    dy, dx = np.gradient(spike)
    nrm = np.stack([
        np.clip(-dx * 3.8, -1, 1) * 0.5 + 0.5,
        np.clip(-dy * 3.8, -1, 1) * 0.5 + 0.5,
        np.full_like(spike, 0.85),
    ], axis=2)

    base = np.array([0.46, 0.50, 0.14], dtype=np.float32)
    dark = np.array([0.24, 0.28, 0.08], dtype=np.float32)
    tip = np.array([0.55, 0.48, 0.16], dtype=np.float32)
    alb = dark[None, None, :] * (1.0 - spike[:, :, None]) + base[None, None, :] * spike[:, :, None]
    alb += (tip - base)[None, None, :] * np.clip((spike - 0.72) / 0.28, 0.0, 1.0)[:, :, None]
    return (
        make_image_from_array("JackfruitDiff", alb, "sRGB"),
        make_image_from_array("JackfruitNorm", nrm, "Non-Color"),
    )


def build_wing_mesh(name, length, root_chord, mid_chord, is_left=True, is_fore=True):
    """Builds a corrugated, cambered 3D wing mesh pivoted cleanly at the thorax socket (0,0,0)."""
    bm = bmesh.new()
    segs_x = 12
    segs_y = 4
    uv_layer = bm.loops.layers.uv.new("UVMap")
    side = -1.0 if is_left else 1.0

    verts = []
    for ix in range(segs_x + 1):
        u = ix / segs_x
        x = u * length * side
        # Slight sweep back on hindwing, forward bias on forewing
        sweep = (0.015 if is_fore else -0.025) * u - 0.02 * (u ** 2)
        chord = root_chord * (1.0 - u) + mid_chord * math.sin(u * math.pi * 0.92) * 0.95
        if u > 0.75:
            chord *= math.cos(((u - 0.75) / 0.25) * math.pi * 0.44)
        row = []
        for iy in range(segs_y + 1):
            v = iy / segs_y  # 0 trailing -> 1 leading
            y = sweep + (v - 0.82) * max(chord, 0.018)
            # Authentic Odonata pleated corrugation along chord for realistic sunlight glint!
            pleat = math.sin(v * math.pi * 3.0) * 0.008 * (1.0 - 0.45 * u)
            camber = math.sin(v * math.pi) * 0.006 * math.sin(u * math.pi)
            z = pleat + camber
            row.append(bm.verts.new((x, y, z)))
        verts.append(row)

    for ix in range(segs_x):
        for iy in range(segs_y):
            v00 = verts[ix][iy]
            v10 = verts[ix + 1][iy]
            v11 = verts[ix + 1][iy + 1]
            v01 = verts[ix][iy + 1]
            f = bm.faces.new((v00, v10, v11, v01) if not is_left else (v00, v01, v11, v10))
            f.smooth = True
            for loop in f.loops:
                vx, vy, _ = loop.vert.co
                uu = abs(vx) / max(length, 1e-4)
                # Map y smoothly onto [0.05, 0.95] matching wing venation texture
                vv = 0.5 + (vy - (-0.01)) / max(mid_chord * 1.45, 0.1)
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
    eye_nrm = make_compound_eye_normal(256)

    # Materials
    body_mat = bpy.data.materials.new("DragonflyBody")
    body_mat.use_nodes = True
    bsdf = body_mat.node_tree.nodes["Principled BSDF"]
    set_bsdf_input(bsdf, ["Base Color"], (0.95, 0.95, 0.95, 1.0))
    set_bsdf_input(bsdf, ["Metallic"], 0.55)
    set_bsdf_input(bsdf, ["Roughness"], 0.22)
    set_bsdf_input(bsdf, ["Coat Weight", "Clearcoat"], 1.0)
    set_bsdf_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.06)

    eye_mat = bpy.data.materials.new("DragonflyEyes")
    eye_mat.use_nodes = True
    nt = eye_mat.node_tree
    ebsdf = nt.nodes["Principled BSDF"]
    set_bsdf_input(ebsdf, ["Base Color"], (0.14, 0.10, 0.10, 1.0))
    set_bsdf_input(ebsdf, ["Metallic"], 0.25)
    set_bsdf_input(ebsdf, ["Roughness"], 0.14)
    set_bsdf_input(ebsdf, ["Coat Weight", "Clearcoat"], 1.0)
    tex_en = nt.nodes.new("ShaderNodeTexImage")
    tex_en.image = eye_nrm
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.7
    nt.links.new(tex_en.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], ebsdf.inputs["Normal"])

    wing_mat = bpy.data.materials.new("DragonflyWings")
    wing_mat.use_nodes = True
    wnt = wing_mat.node_tree
    wbsdf = wnt.nodes["Principled BSDF"]
    wtex = wnt.nodes.new("ShaderNodeTexImage")
    wtex.image = wing_img
    wnt.links.new(wtex.outputs["Color"], wbsdf.inputs["Base Color"])
    wnt.links.new(wtex.outputs["Alpha"], wbsdf.inputs["Alpha"])
    set_bsdf_input(wbsdf, ["Roughness"], 0.12)
    set_bsdf_input(wbsdf, ["Metallic"], 0.15)
    set_bsdf_input(wbsdf, ["Coat Weight", "Clearcoat"], 1.0)
    if hasattr(wing_mat, "blend_method"):
        wing_mat.blend_method = "BLEND"

    leg_mat = bpy.data.materials.new("DragonflyLegs")
    leg_mat.use_nodes = True
    lbsdf = leg_mat.node_tree.nodes["Principled BSDF"]
    set_bsdf_input(lbsdf, ["Base Color"], (0.06, 0.06, 0.07, 1.0))
    set_bsdf_input(lbsdf, ["Roughness"], 0.42)
    set_bsdf_input(lbsdf, ["Metallic"], 0.35)

    # 1. Sculpted Head + Muscular Thorax + 10-segment Tapered Abdomen + Claspers (+Y forward in Blender -> -Z/+Z in Three.js)
    bm = bmesh.new()
    profile = [
        # (y_forward, rx, rz, z_offset)
        (0.140, 0.022, 0.020, 0.008),  # head front
        (0.118, 0.036, 0.032, 0.010),  # head mid
        (0.098, 0.020, 0.018, 0.006),  # neck
        (0.078, 0.052, 0.058, 0.018),  # syn-thorax front
        (0.042, 0.062, 0.068, 0.020),  # thorax crest (wing mount)
        (-0.008, 0.054, 0.054, 0.010), # thorax rear
        (-0.042, 0.032, 0.028, 0.004), # abdomen S1
        (-0.068, 0.024, 0.022, 0.002), # waist S2
        (-0.110, 0.027, 0.024, 0.002), # S3
        (-0.155, 0.021, 0.019, 0.002), # ridge
        (-0.205, 0.024, 0.022, 0.001), # S4
        (-0.255, 0.019, 0.017, 0.001),
        (-0.305, 0.022, 0.020, 0.000), # S5-S6
        (-0.355, 0.017, 0.016, 0.000),
        (-0.405, 0.019, 0.018, -0.001),# S7-S8 slight club
        (-0.455, 0.014, 0.013, -0.002),# S9
        (-0.495, 0.010, 0.009, -0.003),# S10
        (-0.520, 0.003, 0.003, -0.004),# tip
    ]
    rings = []
    segs = 14
    for y, rx, rz, zo in profile:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            x = math.cos(a) * rx
            z = math.sin(a) * rz + zo
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[r_i][s], rings[r_i][sn], rings[r_i + 1][sn], rings[r_i + 1][s]))
            f.smooth = True
    # Cap front & back
    bm.faces.new(rings[0][::-1]).smooth = True
    bm.faces.new(rings[-1]).smooth = True

    # Two delicate cerci / tail claspers
    for side in (-1.0, 1.0):
        mat_cl = Matrix.Translation((side * 0.009, -0.530, -0.004)) @ Euler((0.15, 0, side * -0.25)).to_matrix().to_4x4()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.0045, radius2=0.001, depth=0.048, matrix=mat_cl @ Euler((math.pi / 2, 0, 0)).to_matrix().to_4x4())

    body_mesh = bpy.data.meshes.new("BodyThoraxAbdomen")
    bm.to_mesh(body_mesh)
    bm.free()
    body_obj = bpy.data.objects.new("BodyThoraxAbdomen", body_mesh)
    body_obj.data.materials.append(body_mat)
    bpy.context.collection.objects.link(body_obj)

    # 2. Wrap-around faceted Compound Eyes
    ebm = bmesh.new()
    for side in (-1.0, 1.0):
        mat_e = Matrix.Translation((side * 0.032, 0.125, 0.017)) @ Matrix.Diagonal((0.032, 0.036, 0.036, 1.0))
        bmesh.ops.create_uvsphere(ebm, u_segments=14, v_segments=10, radius=1.0, matrix=mat_e)
    for f in ebm.faces:
        f.smooth = True
    eye_mesh = bpy.data.meshes.new("CompoundEyes")
    ebm.to_mesh(eye_mesh)
    ebm.free()
    eye_obj = bpy.data.objects.new("CompoundEyes", eye_mesh)
    eye_obj.data.materials.append(eye_mat)
    bpy.context.collection.objects.link(eye_obj)

    # 3. Six jointed Spiny Perching Legs tucked beneath the thorax
    lbm = bmesh.new()
    for side in (-1.0, 1.0):
        for idx, y_off in enumerate((0.068, 0.040, 0.012)):
            p0 = Vector((side * 0.032, y_off, -0.018))
            p1 = Vector((side * 0.068, y_off + 0.016 - idx * 0.015, -0.052))
            p2 = Vector((side * 0.088, y_off + 0.045 - idx * 0.032, -0.105))
            for a, b, rad in ((p0, p1, 0.0055), (p1, p2, 0.0038)):
                mid = (a + b) * 0.5
                vec = b - a
                rot = vec.to_track_quat("Z", "Y").to_matrix().to_4x4()
                bmesh.ops.create_cone(lbm, cap_ends=True, segments=6, radius1=rad, radius2=rad * 0.72, depth=vec.length, matrix=Matrix.Translation(mid) @ rot)
    leg_mesh = bpy.data.meshes.new("SpinyLegs")
    lbm.to_mesh(leg_mesh)
    lbm.free()
    leg_obj = bpy.data.objects.new("SpinyLegs", leg_mesh)
    leg_obj.data.materials.append(leg_mat)
    bpy.context.collection.objects.link(leg_obj)

    # 4. Four independent articulated wings (origin cleanly at thorax joint!)
    fw_l = build_wing_mesh("ForeWingL", 0.34, 0.048, 0.088, is_left=True, is_fore=True)
    fw_l.location = (-0.038, 0.052, 0.048)
    fw_r = build_wing_mesh("ForeWingR", 0.34, 0.048, 0.088, is_left=False, is_fore=True)
    fw_r.location = (0.038, 0.052, 0.048)
    hw_l = build_wing_mesh("HindWingL", 0.32, 0.064, 0.118, is_left=True, is_fore=False)
    hw_l.location = (-0.038, 0.015, 0.042)
    hw_r = build_wing_mesh("HindWingR", 0.32, 0.064, 0.118, is_left=False, is_fore=False)
    hw_r.location = (0.038, 0.015, 0.042)

    for w in (fw_l, fw_r, hw_l, hw_r):
        w.data.materials.append(wing_mat)

    out_path = os.path.join(OUT_DIR, "dragonfly.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_apply=False,
    )
    print(f"[hero] Exported {out_path} ({os.path.getsize(out_path)/1024:.1f} KB)")


def add_box_uv(bm):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x * 0.5, co.y * 0.5)
            elif ax >= ay:
                loop[uv_layer].uv = (co.y * 0.5, co.z * 0.5)
            else:
                loop[uv_layer].uv = (co.x * 0.5, co.z * 0.5)


def build_kampung_hero_kit_glb():
    reset_scene()
    jf_diff, jf_norm = make_jackfruit_rind_textures(512)

    # Materials
    jf_mat = bpy.data.materials.new("JackfruitRind")
    jf_mat.use_nodes = True
    nt = jf_mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    td = nt.nodes.new("ShaderNodeTexImage"); td.image = jf_diff
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = jf_norm
    nm = nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 1.6
    nt.links.new(td.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    set_bsdf_input(bsdf, ["Roughness"], 0.72)

    sap_mat = bpy.data.materials.new("AmberSapWound")
    sap_mat.use_nodes = True
    sbsdf = sap_mat.node_tree.nodes["Principled BSDF"]
    set_bsdf_input(sbsdf, ["Base Color"], (0.96, 0.62, 0.08, 1.0))
    set_bsdf_input(sbsdf, ["Roughness"], 0.05)
    set_bsdf_input(sbsdf, ["Coat Weight", "Clearcoat"], 1.0)
    set_bsdf_input(sbsdf, ["Emission Color", "Emission"], (1.0, 0.62, 0.10, 1.0))
    set_bsdf_input(sbsdf, ["Emission Strength"], 2.2)

    petal_mat = bpy.data.materials.new("LotusPetal")
    petal_mat.use_nodes = True
    pbsdf = petal_mat.node_tree.nodes["Principled BSDF"]
    set_bsdf_input(pbsdf, ["Base Color"], (0.95, 0.48, 0.72, 1.0))
    set_bsdf_input(pbsdf, ["Roughness"], 0.36)
    set_bsdf_input(pbsdf, ["Sheen Weight", "Sheen"], 0.6)

    pod_mat = bpy.data.materials.new("LotusSeedPod")
    pod_mat.use_nodes = True
    set_bsdf_input(pod_mat.node_tree.nodes["Principled BSDF"], ["Base Color"], (0.92, 0.72, 0.14, 1.0))
    set_bsdf_input(pod_mat.node_tree.nodes["Principled BSDF"], ["Roughness"], 0.55)

    pad_mat = bpy.data.materials.new("LotusPadMat")
    pad_mat.use_nodes = True
    set_bsdf_input(pad_mat.node_tree.nodes["Principled BSDF"], ["Base Color"], (0.16, 0.38, 0.14, 1.0))
    set_bsdf_input(pad_mat.node_tree.nodes["Principled BSDF"], ["Roughness"], 0.38)
    set_bsdf_input(pad_mat.node_tree.nodes["Principled BSDF"], ["Coat Weight", "Clearcoat"], 0.35)

    reed_mat = bpy.data.materials.new("CattailStalk")
    reed_mat.use_nodes = True
    set_bsdf_input(reed_mat.node_tree.nodes["Principled BSDF"], ["Base Color"], (0.20, 0.36, 0.13, 1.0))
    set_bsdf_input(reed_mat.node_tree.nodes["Principled BSDF"], ["Roughness"], 0.68)

    cattail_mat = bpy.data.materials.new("CattailHead")
    cattail_mat.use_nodes = True
    set_bsdf_input(cattail_mat.node_tree.nodes["Principled BSDF"], ["Base Color"], (0.26, 0.13, 0.06, 1.0))
    set_bsdf_input(cattail_mat.node_tree.nodes["Principled BSDF"], ["Roughness"], 0.95)
    set_bsdf_input(cattail_mat.node_tree.nodes["Principled BSDF"], ["Sheen Weight", "Sheen"], 0.5)

    timber_mat = bpy.data.materials.new("JogloTimber")
    timber_mat.use_nodes = True
    set_bsdf_input(timber_mat.node_tree.nodes["Principled BSDF"], ["Base Color"], (0.22, 0.13, 0.07, 1.0))
    set_bsdf_input(timber_mat.node_tree.nodes["Principled BSDF"], ["Roughness"], 0.84)

    gedek_mat = bpy.data.materials.new("GedekBambooWall")
    gedek_mat.use_nodes = True
    set_bsdf_input(gedek_mat.node_tree.nodes["Principled BSDF"], ["Base Color"], (0.58, 0.44, 0.25, 1.0))
    set_bsdf_input(gedek_mat.node_tree.nodes["Principled BSDF"], ["Roughness"], 0.88)

    roof_mat = bpy.data.materials.new("GentengTerracotta")
    roof_mat.use_nodes = True
    set_bsdf_input(roof_mat.node_tree.nodes["Principled BSDF"], ["Base Color"], (0.48, 0.19, 0.11, 1.0))
    set_bsdf_input(roof_mat.node_tree.nodes["Principled BSDF"], ["Roughness"], 0.78)

    win_mat = bpy.data.materials.new("KampungWindowGlow")
    win_mat.use_nodes = True
    wbs = win_mat.node_tree.nodes["Principled BSDF"]
    set_bsdf_input(wbs, ["Base Color"], (0.98, 0.76, 0.38, 1.0))
    set_bsdf_input(wbs, ["Emission Color", "Emission"], (1.0, 0.70, 0.28, 1.0))
    set_bsdf_input(wbs, ["Emission Strength"], 2.4)
    set_bsdf_input(wbs, ["Roughness"], 0.2)

    # 1. Jackfruit (Buah Nangka) organic oblong fruit with stem
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=16, radius=0.22)
    for v in bm.verts:
        t = v.co.z / 0.22
        bulge = 1.0 + 0.14 * math.sin(t * 2.1) - 0.16 * (t ** 2)
        v.co.x *= bulge * 0.92 + 0.014 * math.sin(v.co.z * 32.0 + math.atan2(v.co.y, v.co.x) * 8.0)
        v.co.y *= bulge * 0.92
        v.co.z *= 1.55
    for f in bm.faces:
        f.smooth = True
    add_box_uv(bm)
    jf_mesh = bpy.data.meshes.new("Jackfruit")
    bm.to_mesh(jf_mesh)
    bm.free()
    jf_obj = bpy.data.objects.new("Jackfruit", jf_mesh)
    jf_obj.data.materials.append(jf_mat)
    bpy.context.collection.objects.link(jf_obj)

    # 2. Glowing Amber Sap Wound tear cluster
    bm = bmesh.new()
    for off, rad, sy in [((0, 0, 0), 0.11, 1.5), ((0.08, -0.02, -0.14), 0.06, 2.2), ((-0.07, 0.01, -0.11), 0.045, 1.8)]:
        mat = Matrix.Translation(off) @ Matrix.Diagonal((rad, rad * 0.45, rad * sy, 1.0))
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=10, radius=1.0, matrix=mat)
    for f in bm.faces:
        f.smooth = True
    sw_mesh = bpy.data.meshes.new("SapWound")
    bm.to_mesh(sw_mesh)
    bm.free()
    sw_obj = bpy.data.objects.new("SapWound", sw_mesh)
    sw_obj.data.materials.append(sap_mat)
    bpy.context.collection.objects.link(sw_obj)

    # 3. Curled 3D Lotus Pad with authentic V-notch & radial undulation
    bm = bmesh.new()
    rings = 5
    segs = 28
    v_notch = 0.24  # radians half-gap
    center_v = bm.verts.new((0, 0, -0.02))
    ring_verts = []
    for ri in range(1, rings + 1):
        rr = ri / rings
        row = []
        for si in range(segs + 1):
            a = v_notch + (si / segs) * (math.tau - v_notch * 2.0)
            rad = 0.56 * rr * (1.0 + 0.03 * math.sin(a * 9.0))
            curl = (rr ** 3) * 0.055 + 0.012 * math.sin(a * 7.0) * rr
            row.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * rad, curl)))
        ring_verts.append(row)
    for si in range(segs):
        f = bm.faces.new((center_v, ring_verts[0][si], ring_verts[0][si + 1]))
        f.smooth = True
    for ri in range(rings - 1):
        for si in range(segs):
            f = bm.faces.new((ring_verts[ri][si], ring_verts[ri + 1][si], ring_verts[ri + 1][si + 1], ring_verts[ri][si + 1]))
            f.smooth = True
    lp_mesh = bpy.data.meshes.new("LotusPad")
    bm.to_mesh(lp_mesh)
    bm.free()
    lp_obj = bpy.data.objects.new("LotusPad", lp_mesh)
    lp_obj.data.materials.append(pad_mat)
    bpy.context.collection.objects.link(lp_obj)

    # 4. Multi-petal 3D Lotus Blossom (outer + inner curved petals + yellow seed pod)
    pbm = bmesh.new()
    for ring_idx, (count, tilt, scale_len, scale_w) in enumerate([(9, 1.05, 0.24, 0.078), (7, 0.62, 0.19, 0.064), (5, 0.30, 0.14, 0.048)]):
        for i in range(count):
            a = (i / count) * math.tau + ring_idx * 0.38
            mat_p = (
                Euler((0, 0, a)).to_matrix().to_4x4()
                @ Euler((tilt, 0, 0)).to_matrix().to_4x4()
                @ Matrix.Translation((0, scale_len * 0.55, 0.02 + ring_idx * 0.015))
                @ Matrix.Diagonal((scale_w, scale_len * 0.6, 0.022, 1.0))
            )
            ret = bmesh.ops.create_uvsphere(pbm, u_segments=8, v_segments=6, radius=1.0, matrix=mat_p)
            for v in ret["verts"]:
                # Cup petal slightly upward
                v.co.z += (v.co.x ** 2 + v.co.y ** 2) * 0.18
    for f in pbm.faces:
        f.smooth = True
        f.material_index = 0
    pod_ret = bmesh.ops.create_cone(pbm, cap_ends=True, segments=10, radius1=0.045, radius2=0.068, depth=0.075, matrix=Matrix.Translation((0, 0, 0.055)))
    for v in pod_ret["verts"]:
        for f in v.link_faces:
            f.material_index = 1
            f.smooth = True
    lb_mesh = bpy.data.meshes.new("LotusBlossom")
    pbm.to_mesh(lb_mesh)
    pbm.free()
    lb_obj = bpy.data.objects.new("LotusBlossom", lb_mesh)
    lb_obj.data.materials.append(petal_mat)
    lb_obj.data.materials.append(pod_mat)
    bpy.context.collection.objects.link(lb_obj)

    # 5. Cattail Reed (Typha)
    rbm = bmesh.new()
    bmesh.ops.create_cone(rbm, cap_ends=True, segments=6, radius1=0.018, radius2=0.008, depth=1.85, matrix=Matrix.Translation((0, 0, 0.925)))
    for f in rbm.faces:
        f.material_index = 0
        f.smooth = True
    head_ret = bmesh.ops.create_cone(rbm, cap_ends=True, segments=10, radius1=0.046, radius2=0.042, depth=0.34, matrix=Matrix.Translation((0, 0, 1.56)))
    for v in head_ret["verts"]:
        for f in v.link_faces:
            f.material_index = 1
            f.smooth = True
    cr_mesh = bpy.data.meshes.new("CattailReed")
    rbm.to_mesh(cr_mesh)
    rbm.free()
    cr_obj = bpy.data.objects.new("CattailReed", cr_mesh)
    cr_obj.data.materials.append(reed_mat)
    cr_obj.data.materials.append(cattail_mat)
    bpy.context.collection.objects.link(cr_obj)

    # 6. Authentic Indonesian Kampung Limasan/Joglo House (terracotta roof, veranda posts, woven gedek walls, glowing windows)
    hbm = bmesh.new()
    def add_box(cx, cy, cz, sx, sy, sz, mat_idx):
        ret = bmesh.ops.create_cube(hbm, size=1.0, matrix=Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0)))
        for v in ret["verts"]:
            for f in v.link_faces:
                f.material_index = mat_idx

    # Stone foundation plinth
    add_box(0, 0, 0.25, 9.6, 7.2, 0.50, 0)
    # Gedek bamboo walls
    add_box(0, 0.4, 2.05, 7.8, 5.2, 3.1, 1)
    # Timber veranda posts
    for px in (-4.2, -1.6, 1.6, 4.2):
        add_box(px, -2.9, 1.85, 0.24, 0.24, 2.75, 0)
    # Glowing evening windows + doorway
    for wx in (-2.4, 2.4):
        add_box(wx, -2.23, 2.05, 1.25, 0.08, 1.05, 3)
        add_box(wx, -2.26, 2.05, 0.10, 0.10, 1.12, 0)
        add_box(wx, -2.26, 2.05, 1.32, 0.10, 0.10, 0)
    add_box(0, -2.23, 1.72, 1.15, 0.08, 2.05, 0)
    add_box(0, -2.26, 2.15, 0.9, 0.08, 0.48, 3)  # transom light

    # Lower Limasan flared roof skirt
    v_bot = [
        hbm.verts.new((-5.6, -4.4, 3.15)),
        hbm.verts.new((5.6, -4.4, 3.15)),
        hbm.verts.new((5.6, 4.4, 3.15)),
        hbm.verts.new((-5.6, 4.4, 3.15)),
    ]
    v_mid = [
        hbm.verts.new((-3.2, -2.2, 4.65)),
        hbm.verts.new((3.2, -2.2, 4.65)),
        hbm.verts.new((3.2, 2.2, 4.65)),
        hbm.verts.new((-3.2, 2.2, 4.65)),
    ]
    v_top = [
        hbm.verts.new((-1.8, 0.0, 6.45)),
        hbm.verts.new((1.8, 0.0, 6.45)),
    ]
    for i in range(4):
        ni = (i + 1) % 4
        f = hbm.faces.new((v_bot[i], v_bot[ni], v_mid[ni], v_mid[i]))
        f.material_index = 2
    # Joglo steep crown peak
    for face_vs in [
        (v_mid[0], v_mid[1], v_top[1], v_top[0]),
        (v_mid[2], v_mid[3], v_top[0], v_top[1]),
        (v_mid[1], v_mid[2], v_top[1]),
        (v_mid[3], v_mid[0], v_top[0]),
    ]:
        f = hbm.faces.new(face_vs)
        f.material_index = 2

    # Dark fascia eaves beam
    add_box(0, 0, 3.22, 10.6, 8.2, 0.14, 0)

    j_mesh = bpy.data.meshes.new("JogloHouse")
    hbm.to_mesh(j_mesh)
    hbm.free()
    j_obj = bpy.data.objects.new("JogloHouse", j_mesh)
    j_obj.data.materials.append(timber_mat)
    j_obj.data.materials.append(gedek_mat)
    j_obj.data.materials.append(roof_mat)
    j_obj.data.materials.append(win_mat)
    bpy.context.collection.objects.link(j_obj)

    out_path = os.path.join(OUT_DIR, "kampung_hero_kit.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"[hero] Exported {out_path} ({os.path.getsize(out_path)/1024:.1f} KB)")


def main():
    build_dragonfly_glb()
    build_kampung_hero_kit_glb()


if __name__ == "__main__":
    main()
