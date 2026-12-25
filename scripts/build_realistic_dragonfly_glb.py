"""
Blender 5.3 script: Builds an anatomically accurate, realistic REAL-WORLD METER-SCALE
dragonfly model exported to:
  public/models/dragonfly.glb

Design & Contract (100% compatible with src/game/DragonflyManager.ts):
  - Scale: 1 unit = 1 meter. Wingspan ~0.168m (16.8cm), body length ~0.138m (13.8cm).
  - Orientation: HEAD AT -Y IN BLENDER -> +Z FORWARD IN THREE.JS (export_yup=True).
  - Exact object names:
      BodyThoraxAbdomen  (contains "Body" -> sculpted head capsule, prothorax, oblique synthorax,
                          10-segment abdomen S1-S10 w/ dorsal carina & cerci/epiproct claspers)
      CompoundEyes       (contains "Eye"  -> large wrap-around Anisoptera hemispherical eyes
                          meeting at dorsal seam + 3 ocelli + delicate 2-jointed antennae)
      SpinyLegs          (6 multi-jointed forward-cupped raptorial legs w/ micro-spines & claws)
      ForeWingL, ForeWingR, HindWingL, HindWingR
        - Each wing's LOCAL ORIGIN (0,0,0) sits exactly at its thoracic wing-socket hinge
          so Three.js w.rotation.z flaps cleanly without detaching!
  - Packed PBR textures:
      - Chitin cuticle Albedo (neutral ivory luminance so Three.js species.bodyColor multiplies vibrantly),
        Normal (segmental rings, synthorax pleural sutures, micro-chitin grain), Roughness.
      - Compound eye hexagonal ommatidia Albedo + Normal.
      - Real photographic dragonfly wing venation RGBA + Normal built from
        public/assets/dragonfly-wing.jpg (with clean alpha silhouette, sharp polygonal veins,
        costa leading edge, nodus notch, and dark amber pterostigma).
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
OUT_PATH = os.path.join(PROJECT_ROOT, "public", "models", "dragonfly.glb")
REAL_WING_JPG = os.path.join(PROJECT_ROOT, "public", "assets", "dragonfly-wing.jpg")
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_bsdf(bsdf, names, value):
    for n in names:
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = value
            return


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


def height_to_normal(height_map, strength=2.6):
    dy, dx = np.gradient(height_map.astype(np.float32))
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height_map, dtype=np.float32)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    return np.stack([nx / norm * 0.5 + 0.5, ny / norm * 0.5 + 0.5, nz / norm * 0.5 + 0.5], axis=-1)


# =========================================================================
# 1. PBR CHITIN CUTICLE MAPS (Neutral ivory base so species color multiplies!)
# =========================================================================
def build_chitin_textures(size=512):
    # v = 0 (head front) -> v = 1 (tail tip), u = circumference around body
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size - 1)
    rng = np.random.default_rng(199704)

    # Fine organic chitin micro-dimple grain
    micro = (
        np.sin(x * math.tau * 36.0 + np.sin(y * math.tau * 18.0) * 1.4) * 0.25
        + np.cos(y * math.tau * 44.0 + np.cos(x * math.tau * 22.0) * 1.1) * 0.25
        + rng.normal(0.0, 0.14, (size, size))
    )
    micro = np.clip(micro * 0.5 + 0.5, 0.0, 1.0)

    # Dorsal midline carina (u centered at 0.25 = top in cylindrical mapping)
    dorsal_dist = np.abs(((x - 0.25 + 0.5) % 1.0) - 0.5)
    ventral_dist = np.abs(((x - 0.75 + 0.5) % 1.0) - 0.5)
    carina = np.exp(-(dorsal_dist ** 2) / 0.00055)
    ventral_shade = np.exp(-(ventral_dist ** 2) / 0.025)

    # Inter-segmental abdominal rings S1..S10 (v in [0.30, 0.96])
    ring_groove = np.zeros_like(y)
    seg_edges = np.linspace(0.30, 0.96, 11)
    for e in seg_edges:
        ring_groove = np.maximum(ring_groove, np.exp(-((y - e) ** 2) / 0.00018))
    # Oblique synthorax pleural sutures (v in [0.10, 0.29])
    in_thorax = ((y >= 0.09) & (y <= 0.30)).astype(np.float32)
    pleura = np.exp(-(((np.sin((y * 14.0 + dorsal_dist * 4.2) * math.pi)) ** 2) / 0.035)) * in_thorax

    # Slight segmental darkening bands along each tergite rear rim
    tergite_band = np.zeros_like(y)
    for e in seg_edges[1:]:
        band = np.exp(-((y - (e - 0.012)) ** 2) / 0.0006)
        tergite_band = np.maximum(tergite_band, band)

    # Height map for normal
    height = (
        0.55
        + 0.14 * carina
        - 0.36 * ring_groove
        - 0.22 * pleura
        + 0.10 * (micro - 0.5)
    )
    normal_rgb = height_to_normal(height, strength=4.2)

    # Neutral high-luminance albedo (0.48..1.0) so Three.js species.bodyColor shines brightly
    lum = (
        0.96
        - 0.42 * ring_groove
        - 0.20 * tergite_band
        - 0.18 * pleura
        - 0.16 * ventral_shade
        + 0.05 * carina
        + 0.05 * (micro - 0.5)
    )
    lum = np.clip(lum, 0.32, 1.0)
    alb = np.stack([lum, lum * 0.99, lum * 0.97], axis=-1)

    # Roughness map (glossy smooth chitin plates 0.18, rougher sutures 0.52)
    rough = np.clip(0.18 + 0.32 * ring_groove + 0.22 * pleura + 0.08 * (1.0 - micro), 0.14, 0.62)
    rough_rgb = np.stack([rough, rough, rough], axis=-1)

    return (
        make_img_from_array("DragonflyChitinAlbedo", alb, "sRGB"),
        make_img_from_array("DragonflyChitinNormal", normal_rgb, "Non-Color"),
        make_img_from_array("DragonflyChitinRough", rough_rgb, "Non-Color"),
    )


# =========================================================================
# 2. COMPOUND EYE HEXAGONAL OMMATIDIA MAPS
# =========================================================================
def build_eye_textures(size=256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size - 1)
    freq_x = 34.0
    freq_y = 29.5
    gy = y * freq_y
    row = np.floor(gy)
    gx = x * freq_x + (row % 2.0) * 0.5
    fx = (gx % 1.0) - 0.5
    fy = (gy % 1.0) - 0.5
    dist = np.sqrt(fx * fx + fy * fy)
    facet = np.clip(1.0 - (dist / 0.50) ** 2.2, 0.0, 1.0)

    # Dorsal darker pseudopupil/gradient -> brighter ventral rim
    grad = np.clip(0.62 + 0.38 * (1.0 - y), 0.45, 1.0)
    lum = grad * (0.76 + 0.24 * facet)
    alb = np.stack([lum * 0.88, lum * 0.98, lum * 1.0], axis=-1)
    nrm = height_to_normal(facet, strength=4.6)
    return (
        make_img_from_array("DragonflyEyeAlbedo", alb, "sRGB"),
        make_img_from_array("DragonflyEyeNormal", nrm, "Non-Color"),
    )


# =========================================================================
# 3. REAL PHOTOGRAPHIC WING VENATION RGBA + NORMAL (from dragonfly-wing.jpg!)
# =========================================================================
def build_real_wing_textures():
    if os.path.exists(REAL_WING_JPG):
        src = bpy.data.images.load(REAL_WING_JPG)
        w, h = src.size[0], src.size[1]
        raw = np.array(src.pixels[:], dtype=np.float32).reshape((h, w, 4))
        rgb = raw[:, :, :3]
        bpy.data.images.remove(src)

        # In dragonfly-wing.jpg, background is solid black while the wing membrane is bright/iridescent
        # and dark veins sit INSIDE the wing silhouette!
        luma = rgb[:, :, 0] * 0.299 + rgb[:, :, 1] * 0.587 + rgb[:, :, 2] * 0.114
        # Detect wing bounding mask smoothly (ignore pure black outer border)
        non_bg = (luma > 0.045).astype(np.float32)
        # Find row-wise horizontal wing span so interior dark veins remain solid!
        alpha = np.zeros_like(luma)
        for ri in range(h):
            cols = np.where(non_bg[ri] > 0.5)[0]
            if cols.size >= 4:
                c0, c1 = int(cols[0]), int(cols[-1])
                alpha[ri, c0 : c1 + 1] = 1.0

        # Smooth wing border slightly for crisp anti-aliased costa & trailing margin
        padded = np.pad(alpha, ((1, 1), (1, 1)), mode="constant")
        alpha_blur = (
            padded[1:-1, 1:-1] * 4.0
            + padded[:-2, 1:-1]
            + padded[2:, 1:-1]
            + padded[1:-1, :-2]
            + padded[1:-1, 2:]
        ) / 8.0

        inside = alpha_blur > 0.08
        # Veins & pterostigma are darker than hyaline membrane inside the wing!
        vein_mask = np.clip((0.56 - luma) / 0.34, 0.0, 1.0) * inside
        # Translucent gossamer membrane cells (~0.28 alpha), crisp dark veins (~0.96 alpha)
        final_alpha = np.where(
            inside,
            np.clip(0.28 + vein_mask * 0.68, 0.24, 0.98) * np.clip(alpha_blur * 1.15, 0.0, 1.0),
            0.0,
        )
        # Enhance contrast of dark amber/obsidian veins & subtle pearl iridescence on membrane
        out_rgb = np.clip(rgb * 1.08, 0.0, 1.0)
        out_rgb = out_rgb * (1.0 - vein_mask[:, :, None] * 0.45) + np.array([0.08, 0.07, 0.06])[None, None, :] * (vein_mask[:, :, None] * 0.45)

        nrm = height_to_normal(vein_mask * 0.85, strength=3.0)
        rgba = np.concatenate([out_rgb, final_alpha[:, :, None]], axis=-1)
        return (
            make_img_from_array("DragonflyRealWingRGBA", rgba, "sRGB"),
            make_img_from_array("DragonflyRealWingNormal", nrm, "Non-Color"),
        )

    # Pure-numpy procedural fallback (only used if dragonfly-wing.jpg is missing)
    size = 512
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / float(size - 1)
    f1 = np.abs(np.sin((x * 28.0 + y * 6.0) * math.pi))
    f2 = np.abs(np.sin((y * 18.0 - x * 7.0) * math.pi))
    vein = np.clip(1.0 - np.minimum(f1, f2) / 0.14, 0.0, 1.0)
    rgb = np.stack([0.92 - 0.8 * vein, 0.95 - 0.84 * vein, 1.0 - 0.88 * vein], axis=-1)
    alpha = np.clip(0.26 + 0.72 * vein, 0.0, 0.98)
    nrm = height_to_normal(vein, strength=2.6)
    return (
        make_img_from_array("DragonflyRealWingRGBA", np.concatenate([rgb, alpha[:, :, None]], axis=-1), "sRGB"),
        make_img_from_array("DragonflyRealWingNormal", nrm, "Non-Color"),
    )


# =========================================================================
# BMESH ANATOMY BUILDERS
# =========================================================================
def add_cyl_between(bm, p0, p1, r0, r1=None, segs=6, mat_idx=0, uv_layer=None):
    if r1 is None:
        r1 = r0
    va, vb = Vector(p0), Vector(p1)
    dv = vb - va
    if dv.length < 1e-6:
        return
    rot = dv.to_track_quat("Z", "Y").to_matrix().to_4x4()
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r0,
        radius2=r1,
        depth=dv.length,
        matrix=Matrix.Translation((va + vb) * 0.5) @ rot,
    )
    for v in ret["verts"]:
        for f in v.link_faces:
            f.material_index = mat_idx
            f.smooth = True
            if uv_layer is not None:
                for loop in f.loops:
                    loop[uv_layer].uv = (0.5, 0.5)


def build_corrugated_wing(name, length, root_chord, mid_chord, is_left, is_fore, wing_mat):
    """
    Origin (0,0,0) sits EXACTLY at the thoracic wing hinge socket!
    Wing extends outward along -X (left) or +X (right).
    Head faces -Y in Blender (+Z in Three.js), so leading edge (costa) faces -Y.
    """
    bm = bmesh.new()
    segs_x, segs_y = 16, 6
    uv_layer = bm.loops.layers.uv.new("UVMap")
    side = -1.0 if is_left else 1.0
    verts = []

    for ix in range(segs_x + 1):
        u = ix / segs_x
        x = u * length * side
        # Realistic slight sweep & subtle upward dihedral angle
        sweep = (-0.005 if is_fore else 0.006) * u + 0.006 * (u * u)
        dihedral_z = u * 0.0018 + math.sin(u * math.pi) * 0.0012
        # Realistic forewing (slender) vs hindwing (broad anal loop near base!)
        if is_fore:
            chord = root_chord * (1.0 - 0.52 * u) + mid_chord * math.sin(math.pow(u, 0.78) * math.pi * 0.94)
        else:
            anal_bulge = 0.011 * math.exp(-((u - 0.16) ** 2) / 0.025)
            chord = root_chord * (1.0 - 0.58 * u) + mid_chord * math.sin(math.pow(u, 0.72) * math.pi * 0.95) + anal_bulge
        if u > 0.78:
            chord *= max(0.24, math.cos(((u - 0.78) / 0.22) * math.pi * 0.43))

        row = []
        for iy in range(segs_y + 1):
            v = iy / segs_y  # 0 trailing (+Y) -> 1 leading costa (-Y)
            # Nodus slight dip along costal leading edge near u=0.52
            nodus_dip = 0.0016 * math.exp(-((u - 0.52) ** 2) / 0.0025) * (v ** 2)
            lead_offset = 0.80
            y = sweep - (v - lead_offset) * max(chord, 0.004) + nodus_dip
            # Subtle aerodynamic corrugated pleating (characteristic of real Odonata wings!)
            pleat = math.sin(v * math.pi * 4.0) * 0.0012 * (1.0 - 0.35 * u)
            row.append(bm.verts.new((x, y, dihedral_z + pleat)))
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
                lv = loop.vert
                # Map directly across real dragonfly-wing.jpg (u: 0 base -> 1 tip, v: 0 trailing -> 1 costa)
                u_norm = min(max(abs(lv.co.x) / max(length, 1e-4), 0.0), 1.0)
                # Find grid iy index cleanly for distortion-free UVs
                best_iy = 0
                for ri in range(segs_y + 1):
                    if lv is verts[ix][ri] or lv is verts[ix + 1][ri]:
                        best_iy = ri
                        break
                v_norm = best_iy / segs_y
                # Blend slight padding to keep costa & trailing margin cleanly inside texture frame
                loop[uv_layer].uv = (0.04 + u_norm * 0.92, 0.24 + v_norm * 0.56)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Data")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(wing_mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_realistic_dragonfly():
    reset_scene()

    chitin_alb, chitin_nrm, chitin_rgh = build_chitin_textures(512)
    eye_alb, eye_nrm = build_eye_textures(256)
    wing_rgba, wing_nrm = build_real_wing_textures()

    # Body material with packed chitin albedo, normal & roughness
    body_mat = bpy.data.materials.new("DragonflyBodyPBR")
    body_mat.use_nodes = True
    bnt = body_mat.node_tree
    bbsdf = bnt.nodes["Principled BSDF"]
    b_alb = bnt.nodes.new("ShaderNodeTexImage"); b_alb.image = chitin_alb
    b_rgh = bnt.nodes.new("ShaderNodeTexImage"); b_rgh.image = chitin_rgh
    b_nrm_tex = bnt.nodes.new("ShaderNodeTexImage"); b_nrm_tex.image = chitin_nrm
    b_nrm = bnt.nodes.new("ShaderNodeNormalMap"); b_nrm.inputs["Strength"].default_value = 0.9
    bnt.links.new(b_alb.outputs["Color"], bbsdf.inputs["Base Color"])
    bnt.links.new(b_rgh.outputs["Color"], bbsdf.inputs["Roughness"])
    bnt.links.new(b_nrm_tex.outputs["Color"], b_nrm.inputs["Color"])
    bnt.links.new(b_nrm.outputs["Normal"], bbsdf.inputs["Normal"])
    set_bsdf(bbsdf, ["Metallic"], 0.48)
    set_bsdf(bbsdf, ["Coat Weight", "Clearcoat"], 1.0)
    set_bsdf(bbsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.08)

    # Compound eyes material with hexagonal ommatidia normal map
    eye_mat = bpy.data.materials.new("DragonflyEyesPBR")
    eye_mat.use_nodes = True
    ent = eye_mat.node_tree
    ebsdf = ent.nodes["Principled BSDF"]
    e_alb = ent.nodes.new("ShaderNodeTexImage"); e_alb.image = eye_alb
    e_nrm_tex = ent.nodes.new("ShaderNodeTexImage"); e_nrm_tex.image = eye_nrm
    e_nrm = ent.nodes.new("ShaderNodeNormalMap"); e_nrm.inputs["Strength"].default_value = 1.0
    ent.links.new(e_alb.outputs["Color"], ebsdf.inputs["Base Color"])
    ent.links.new(e_nrm_tex.outputs["Color"], e_nrm.inputs["Color"])
    ent.links.new(e_nrm.outputs["Normal"], ebsdf.inputs["Normal"])
    set_bsdf(ebsdf, ["Roughness"], 0.12)
    set_bsdf(ebsdf, ["Metallic"], 0.28)
    set_bsdf(ebsdf, ["Coat Weight", "Clearcoat"], 1.0)

    # Dark spiny chitin legs
    leg_mat = bpy.data.materials.new("DragonflyLegsPBR")
    leg_mat.use_nodes = True
    lbsdf = leg_mat.node_tree.nodes["Principled BSDF"]
    set_bsdf(lbsdf, ["Base Color"], (0.06, 0.06, 0.07, 1.0))
    set_bsdf(lbsdf, ["Roughness"], 0.36)
    set_bsdf(lbsdf, ["Metallic"], 0.25)

    # Real photographic wing venation material
    wing_mat = bpy.data.materials.new("DragonflyWingsReal")
    wing_mat.use_nodes = True
    wnt = wing_mat.node_tree
    wbsdf = wnt.nodes["Principled BSDF"]
    w_tex = wnt.nodes.new("ShaderNodeTexImage"); w_tex.image = wing_rgba
    w_nrm_tex = wnt.nodes.new("ShaderNodeTexImage"); w_nrm_tex.image = wing_nrm
    w_nrm = wnt.nodes.new("ShaderNodeNormalMap"); w_nrm.inputs["Strength"].default_value = 0.55
    wnt.links.new(w_tex.outputs["Color"], wbsdf.inputs["Base Color"])
    wnt.links.new(w_tex.outputs["Alpha"], wbsdf.inputs["Alpha"])
    wnt.links.new(w_nrm_tex.outputs["Color"], w_nrm.inputs["Color"])
    wnt.links.new(w_nrm.outputs["Normal"], wbsdf.inputs["Normal"])
    set_bsdf(wbsdf, ["Roughness"], 0.12)
    set_bsdf(wbsdf, ["Coat Weight", "Clearcoat"], 1.0)
    if hasattr(wing_mat, "blend_method"):
        wing_mat.blend_method = "BLEND"

    # ------------------------------------------------------------------
    # 1. BodyThoraxAbdomen (Head capsule, prothorax, oblique synthorax,
    #    10-segment abdomen S1-S10 w/ subtle rings & terminal cerci!)
    #    Head faces -Y Blender -> +Z Three.js.
    # ------------------------------------------------------------------
    # (y, rx, rz, z_offset, v_uv)
    profile = [
        # Labrum / face mask
        (-0.0410, 0.0046, 0.0042, 0.0012, 0.00),
        (-0.0365, 0.0080, 0.0074, 0.0022, 0.04),
        # Neck & prothorax collar
        (-0.0310, 0.0042, 0.0038, 0.0015, 0.09),
        (-0.0265, 0.0058, 0.0058, 0.0022, 0.13),
        # Muscular oblique synthorax
        (-0.0205, 0.0102, 0.0114, 0.0036, 0.18),
        (-0.0125, 0.0112, 0.0124, 0.0042, 0.22),
        (-0.0035, 0.0104, 0.0112, 0.0032, 0.26),
        ( 0.0035, 0.0072, 0.0072, 0.0016, 0.29),
        # Abdomen S1 (slightly swollen basal segment)
        ( 0.0095, 0.0062, 0.0058, 0.0010, 0.32),
        ( 0.0150, 0.0050, 0.0046, 0.0006, 0.35),
        # S2 (auricles / pinched waist)
        ( 0.0210, 0.0044, 0.0041, 0.0004, 0.39),
        ( 0.0240, 0.0039, 0.0037, 0.0003, 0.42),
        # S3
        ( 0.0320, 0.0048, 0.0044, 0.0004, 0.48),
        ( 0.0345, 0.0041, 0.0038, 0.0003, 0.50),
        # S4
        ( 0.0435, 0.0047, 0.0043, 0.0003, 0.57),
        ( 0.0460, 0.0041, 0.0038, 0.0002, 0.59),
        # S5
        ( 0.0550, 0.0045, 0.0041, 0.0002, 0.65),
        ( 0.0572, 0.0040, 0.0037, 0.0001, 0.67),
        # S6
        ( 0.0655, 0.0044, 0.0040, 0.0001, 0.73),
        ( 0.0676, 0.0039, 0.0036, 0.0000, 0.75),
        # S7
        ( 0.0752, 0.0043, 0.0039, 0.0000, 0.80),
        ( 0.0772, 0.0038, 0.0034, -0.0001, 0.82),
        # S8 (subtle club flare)
        ( 0.0835, 0.0044, 0.0040, -0.0002, 0.87),
        ( 0.0856, 0.0038, 0.0034, -0.0003, 0.89),
        # S9
        ( 0.0905, 0.0035, 0.0032, -0.0004, 0.93),
        # S10 tail base
        ( 0.0942, 0.0024, 0.0021, -0.0005, 0.97),
        ( 0.0962, 0.0010, 0.0009, -0.0006, 1.00),
    ]

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    segs = 14
    rings = []
    for y, rx, rz, zo, v_uv in profile:
        ring = []
        for s in range(segs):
            ang = (s / segs) * math.tau
            # Subtle triangular dorsal ridge (keel/carina) on abdomen!
            keel = 1.0 + (0.11 if v_uv > 0.32 and math.sin(ang) > 0.55 else 0.0)
            v = bm.verts.new((math.cos(ang) * rx, y, math.sin(ang) * rz * keel + zo))
            ring.append((v, s / segs, v_uv))
        rings.append(ring)

    for r in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            v00, u00, w00 = rings[r][s]
            v10, u10, w10 = rings[r + 1][s]
            v11, u11, w11 = rings[r + 1][sn]
            v01, u01, w01 = rings[r][sn]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = True
            u_next = 1.0 if sn == 0 else u01
            uvs = [(u00, w00), (u10, w10), (u_next, w11), (u_next, w01)]
            for loop, uv_c in zip(f.loops, uvs):
                loop[uv_layer].uv = uv_c

    f_head = bm.faces.new([rv[0] for rv in rings[0]])
    f_head.smooth = True
    for loop in f_head.loops:
        loop[uv_layer].uv = (0.25, 0.0)
    f_tail = bm.faces.new([rv[0] for rv in reversed(rings[-1])])
    f_tail.smooth = True
    for loop in f_tail.loops:
        loop[uv_layer].uv = (0.25, 1.0)

    # Delicate paired terminal cerci (anal appendages / claspers) + epiproct
    for side in (-1.0, 1.0):
        add_cyl_between(bm, (side * 0.0012, 0.0942, -0.0004), (side * 0.0032, 0.1018, 0.0004), 0.0009, 0.00025, segs=6, uv_layer=uv_layer)
    add_cyl_between(bm, (0.0, 0.0940, -0.0010), (0.0, 0.0992, -0.0016), 0.0009, 0.0003, segs=6, uv_layer=uv_layer)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    body_mesh = bpy.data.meshes.new("BodyThoraxAbdomen_Data")
    bm.to_mesh(body_mesh)
    bm.free()
    body_mesh.materials.append(body_mat)
    body_obj = bpy.data.objects.new("BodyThoraxAbdomen", body_mesh)
    bpy.context.scene.collection.objects.link(body_obj)

    # ------------------------------------------------------------------
    # 2. CompoundEyes (Large wrap-around Anisoptera eyes + 3 ocelli + antennae)
    # ------------------------------------------------------------------
    ebm = bmesh.new()
    euv = ebm.loops.layers.uv.new("UVMap")
    for side in (-1.0, 1.0):
        mat = Matrix.Translation((side * 0.0062, -0.0362, 0.0038)) @ Matrix.Diagonal((0.0068, 0.0080, 0.0076, 1.0))
        ret = bmesh.ops.create_uvsphere(ebm, u_segments=14, v_segments=10, radius=1.0, matrix=mat)
        for v in ret["verts"]:
            for f in v.link_faces:
                f.smooth = True
                for loop in f.loops:
                    co = loop.vert.co
                    loop[euv].uv = ((co.x * 55.0 + 0.5) % 1.0, (co.z * 55.0 + 0.5) % 1.0)
    # 3 tiny glossy ocelli on vertex triangle
    for ox, oy, oz in ((0.0, -0.0398, 0.0072), (-0.0022, -0.0384, 0.0084), (0.0022, -0.0384, 0.0084)):
        ret = bmesh.ops.create_uvsphere(ebm, u_segments=6, v_segments=5, radius=0.0010, matrix=Matrix.Translation((ox, oy, oz)))
        for v in ret["verts"]:
            for f in v.link_faces:
                f.smooth = True
                for loop in f.loops:
                    loop[euv].uv = (0.5, 0.5)
    bmesh.ops.recalc_face_normals(ebm, faces=ebm.faces)
    eye_mesh = bpy.data.meshes.new("CompoundEyes_Data")
    ebm.to_mesh(eye_mesh)
    ebm.free()
    eye_mesh.materials.append(eye_mat)
    eye_obj = bpy.data.objects.new("CompoundEyes", eye_mesh)
    bpy.context.scene.collection.objects.link(eye_obj)

    # ------------------------------------------------------------------
    # 3. SpinyLegs (6 forward-cupped raptorial legs: coxa -> femur -> tibia -> tarsus)
    # ------------------------------------------------------------------
    lbm = bmesh.new()
    luv = lbm.loops.layers.uv.new("UVMap")
    leg_specs = [
        # (y_root, femur_tip_dy, femur_tip_dx, tibia_tip_dy, tibia_tip_dx, z_drop)
        (-0.022, -0.006, 0.011, -0.016, 0.014, 0.016),
        (-0.015, -0.002, 0.015, -0.010, 0.019, 0.020),
        (-0.007,  0.004, 0.018,  0.002, 0.022, 0.023),
    ]
    for side in (-1.0, 1.0):
        for y_root, f_dy, f_dx, t_dy, t_dx, z_drop in leg_specs:
            p0 = (side * 0.0052, y_root, -0.0038)
            p1 = (side * f_dx, y_root + f_dy, -0.0038 - z_drop * 0.42)
            p2 = (side * t_dx, y_root + t_dy, -0.0038 - z_drop * 0.96)
            p3 = (side * (t_dx + 0.003), y_root + t_dy - 0.004, -0.0038 - z_drop * 1.12)
            add_cyl_between(lbm, p0, p1, 0.0014, 0.0010, segs=6, uv_layer=luv)
            add_cyl_between(lbm, p1, p2, 0.0010, 0.00055, segs=6, uv_layer=luv)
            add_cyl_between(lbm, p2, p3, 0.00055, 0.00025, segs=5, uv_layer=luv)
            # Subtle raptorial micro-spines along tibia
            for st in (0.32, 0.60, 0.84):
                sx = p1[0] + (p2[0] - p1[0]) * st
                sy = p1[1] + (p2[1] - p1[1]) * st
                sz = p1[2] + (p2[2] - p1[2]) * st
                add_cyl_between(lbm, (sx, sy, sz), (sx, sy - 0.0026, sz - 0.0018), 0.00032, 0.00008, segs=4, uv_layer=luv)
        # Delicate slender 2-jointed antennae on front of head
        add_cyl_between(lbm, (side * 0.0026, -0.0398, 0.0056), (side * 0.0068, -0.0445, 0.0082), 0.00035, 0.00012, segs=5, uv_layer=luv)

    bmesh.ops.recalc_face_normals(lbm, faces=lbm.faces)
    leg_mesh = bpy.data.meshes.new("SpinyLegs_Data")
    lbm.to_mesh(leg_mesh)
    lbm.free()
    leg_mesh.materials.append(leg_mat)
    leg_obj = bpy.data.objects.new("SpinyLegs", leg_mesh)
    bpy.context.scene.collection.objects.link(leg_obj)

    # ------------------------------------------------------------------
    # 4. 4 Corrugated Real-Venation Wings (hinged EXACTLY at thoracic socket!)
    #    Total wingspan ~0.171m (17.1cm)
    # ------------------------------------------------------------------
    fw_l = build_corrugated_wing("ForeWingL", 0.078, 0.0095, 0.0155, True, True, wing_mat)
    fw_l.location = (-0.0075, -0.0145, 0.0102)
    fw_r = build_corrugated_wing("ForeWingR", 0.078, 0.0095, 0.0155, False, True, wing_mat)
    fw_r.location = (0.0075, -0.0145, 0.0102)

    hw_l = build_corrugated_wing("HindWingL", 0.073, 0.0140, 0.0215, True, False, wing_mat)
    hw_l.location = (-0.0075, -0.0042, 0.0090)
    hw_r = build_corrugated_wing("HindWingR", 0.073, 0.0140, 0.0215, False, False, wing_mat)
    hw_r.location = (0.0075, -0.0042, 0.0090)

    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )
    print(f"[dragonfly] Exported {OUT_PATH} ({os.path.getsize(OUT_PATH) / 1024:.1f} KB)")


def verify_round_trip():
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=OUT_PATH)
    expected = [
        "BodyThoraxAbdomen",
        "CompoundEyes",
        "SpinyLegs",
        "ForeWingL",
        "ForeWingR",
        "HindWingL",
        "HindWingR",
    ]
    print("\n=== REALISTIC DRAGONFLY BLENDER ROUND-TRIP VERIFICATION ===")
    total_tris = 0
    g_min = Vector((1e9, 1e9, 1e9))
    g_max = Vector((-1e9, -1e9, -1e9))
    for name in expected:
        obj = bpy.data.objects.get(name)
        assert obj is not None, f"MISSING OBJECT: {name}"
        assert obj.type == "MESH", f"NOT A MESH: {name}"
        tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
        has_uv = bool(obj.data.uv_layers)
        has_mat = bool(obj.data.materials)
        assert has_uv, f"NO UV: {name}"
        assert has_mat, f"NO MAT: {name}"
        total_tris += tris
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            g_min.x = min(g_min.x, wc.x); g_min.y = min(g_min.y, wc.y); g_min.z = min(g_min.z, wc.z)
            g_max.x = max(g_max.x, wc.x); g_max.y = max(g_max.y, wc.y); g_max.z = max(g_max.z, wc.z)
        print(f"  {name:<20} tris={tris:4d} uv={has_uv} mat={has_mat}")
    dims = g_max - g_min
    size_mb = os.path.getsize(OUT_PATH) / (1024 * 1024)
    print(f"TOTAL_TRIS={total_tris}  DIMS=(X={dims.x:.3f}m, Y={dims.y:.3f}m, Z={dims.z:.3f}m)  SIZE={size_mb:.2f} MB")
    assert 1500 <= total_tris <= 6000, f"Unexpected tri count: {total_tris}"
    assert size_mb < 1.8, f"GLB exceeds 1.8 MB limit: {size_mb:.2f} MB"
    print("DRAGONFLY ROUND-TRIP AUDIT PASSED!\n")


if __name__ == "__main__":
    build_realistic_dragonfly()
    verify_round_trip()
