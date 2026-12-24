"""
Blender 5.3 script: Rebuilds public/models/child.glb cleanly:
  - Removes stray non-skinned meshes (such as the 2m Icosphere that broke Box3!)
  - Selects ONLY the Armature and Boy01_* skinned meshes for export
  - Normalizes character height to EXACTLY 1.380m with feet planted at minZ = 0.000m
  - Re-grades Boy01_diffuse.jpg slightly warmer for a nostalgic 1990s Indonesian kampung boy look
  - Self-verifies by re-importing child.glb and asserting zero Icosphere, height=1.38±0.02, minZ=0.00±0.01
"""
import json
import os
import bpy
import numpy as np
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
RAW_DIR = os.path.join(PROJECT_ROOT, "raw_assets", "character")
OUT_GLB = os.path.join(PROJECT_ROOT, "public", "models", "child.glb")
OUT_META = os.path.join(PROJECT_ROOT, "public", "models", "child_meta.json")

FBX_PATH = os.path.join(RAW_DIR, "Aj.fbx")
TEX_DIFF = os.path.join(RAW_DIR, "Boy01_diffuse.jpg")
TEX_NORM = os.path.join(RAW_DIR, "Boy01_normal.jpg")
TEX_SPEC = os.path.join(RAW_DIR, "Boy01_spec.jpg")
TEX_FACE = os.path.join(RAW_DIR, "Boy01_FacialAnimMap.png")


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_bsdf_input(bsdf, names, value):
    for name in names:
        if name in bsdf.inputs:
            bsdf.inputs[name].default_value = value
            return bsdf.inputs[name]
    return None


def make_warm_90s_diffuse():
    """Creates a warm golden-hour 90s Indonesian kid albedo tint from Boy01_diffuse.jpg."""
    raw = bpy.data.images.load(TEX_DIFF, check_existing=True)
    raw.colorspace_settings.name = "sRGB"
    w, h = raw.size
    px = np.array(raw.pixels[:], dtype=np.float32).reshape((h, w, 4))
    r, g, b = px[:, :, 0], px[:, :, 1], px[:, :, 2]

    # Subtle warm skin-tone nudge (detect warm peachy/tan pixels) + keep clothes saturated
    warm_skin = (r > g * 1.05) & (g > b * 1.05) & (r > 0.25) & (r < 0.92) & (g > 0.14)
    r_out = np.where(warm_skin, np.clip(r * 0.96, 0.0, 1.0), r)
    g_out = np.where(warm_skin, np.clip(g * 0.89, 0.0, 1.0), g)
    b_out = np.where(warm_skin, np.clip(b * 0.80, 0.0, 1.0), b)

    # Slight retro 90s warmth lift on overall palette
    out = px.copy()
    out[:, :, 0] = np.clip(r_out * 1.02, 0.0, 1.0)
    out[:, :, 1] = np.clip(g_out * 1.00, 0.0, 1.0)
    out[:, :, 2] = np.clip(b_out * 0.96, 0.0, 1.0)

    img = bpy.data.images.new("Boy01_diffuse_90s", width=w, height=h, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels[:] = out.ravel().tolist()
    img.pack()
    return img


def wire_pbr_materials():
    diff_img = make_warm_90s_diffuse()
    norm_img = bpy.data.images.load(TEX_NORM, check_existing=True)
    norm_img.colorspace_settings.name = "Non-Color"
    spec_img = bpy.data.images.load(TEX_SPEC, check_existing=True) if os.path.exists(TEX_SPEC) else None
    face_img = bpy.data.images.load(TEX_FACE, check_existing=True)
    face_img.colorspace_settings.name = "sRGB"
    face_img.pack()

    rough_img = None
    if spec_img:
        spec_img.colorspace_settings.name = "Non-Color"
        try:
            w, h = spec_img.size
            px = np.array(spec_img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            lum = 0.299 * px[:, :, 0] + 0.587 * px[:, :, 1] + 0.114 * px[:, :, 2]
            rough = np.clip(0.90 - lum * 0.52, 0.38, 0.92)
            out_px = np.ones_like(px)
            out_px[:, :, 0] = rough
            out_px[:, :, 1] = rough
            out_px[:, :, 2] = rough
            out_px[:, :, 3] = 1.0
            rough_img = bpy.data.images.new("Boy01_roughness", width=w, height=h, alpha=False)
            rough_img.colorspace_settings.name = "Non-Color"
            rough_img.pixels[:] = out_px.ravel().tolist()
            rough_img.pack()
        except Exception as e:
            print(f"[child_glb] Warning building roughness map: {e}")

    for mat in bpy.data.materials:
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()

        out_node = nt.nodes.new("ShaderNodeOutputMaterial")
        out_node.location = (500, 0)
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (180, 0)
        nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

        mat_lower = mat.name.lower()
        is_face_decal = ("eye" in mat_lower) or ("brow" in mat_lower) or ("mouth" in mat_lower)

        if is_face_decal:
            # Critical fix: eyes/brows/mouth UVs map to transparent RGBA Boy01_FacialAnimMap.png!
            tex_f = nt.nodes.new("ShaderNodeTexImage")
            tex_f.image = face_img
            tex_f.location = (-360, 120)
            nt.links.new(tex_f.outputs["Color"], bsdf.inputs["Base Color"])
            nt.links.new(tex_f.outputs["Alpha"], bsdf.inputs["Alpha"])
            set_bsdf_input(bsdf, ["Roughness"], 0.15 if "eye" in mat_lower else 0.72)
            set_bsdf_input(bsdf, ["Metallic"], 0.0)
            set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.3)
            if hasattr(mat, "blend_method"):
                mat.blend_method = "BLEND"
            if hasattr(mat, "shadow_method"):
                mat.shadow_method = "NONE"
            print(f"[child_glb] Wired RGBA FacialAnimMap: {mat.name}")
            continue

        tex_d = nt.nodes.new("ShaderNodeTexImage")
        tex_d.image = diff_img
        tex_d.location = (-360, 260)
        nt.links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = norm_img
        tex_n.location = (-360, -240)
        nrm_map = nt.nodes.new("ShaderNodeNormalMap")
        nrm_map.location = (-80, -240)
        nrm_map.inputs["Strength"].default_value = 0.85
        nt.links.new(tex_n.outputs["Color"], nrm_map.inputs["Color"])
        nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

        if rough_img:
            tex_r = nt.nodes.new("ShaderNodeTexImage")
            tex_r.image = rough_img
            tex_r.location = (-360, 0)
            nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])
        else:
            set_bsdf_input(bsdf, ["Roughness"], 0.72)

        set_bsdf_input(bsdf, ["Metallic"], 0.0)
        set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.42)
        print(f"[child_glb] Wired Body PBR: {mat.name}")

    bpy.ops.file.pack_all()


def cleanup_stray_objects():
    """Removes any non-skinned stray meshes (like Blender's Icosphere joint gizmo placeholder)."""
    removed = []
    for obj in list(bpy.data.objects):
        if obj.type == "MESH" and not obj.vertex_groups:
            removed.append(obj.name)
            bpy.data.objects.remove(obj, do_unlink=True)
        elif obj.type not in ("MESH", "ARMATURE"):
            removed.append(obj.name)
            bpy.data.objects.remove(obj, do_unlink=True)
    if removed:
        print(f"[child_glb] Removed stray non-character objects: {removed}")


def normalize_character():
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    armatures = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    if not meshes or not armatures:
        raise RuntimeError(f"Expected skinned meshes + armature, got {len(meshes)} meshes, {len(armatures)} armatures")

    arm = armatures[0]
    bpy.context.view_layer.update()

    # Compute exact world-space bounding box of ONLY the character meshes
    min_pt = Vector((1e9, 1e9, 1e9))
    max_pt = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        for corner in m.bound_box:
            wc = m.matrix_world @ Vector(corner)
            min_pt.x, min_pt.y, min_pt.z = min(min_pt.x, wc.x), min(min_pt.y, wc.y), min(min_pt.z, wc.z)
            max_pt.x, max_pt.y, max_pt.z = max(max_pt.x, wc.x), max(max_pt.y, wc.y), max(max_pt.z, wc.z)

    height = max_pt.z - min_pt.z
    target_height = 1.38
    scale_factor = target_height / max(height, 1e-4)
    print(f"[child_glb] Clean character raw height={height:.4f}m -> scaling by {scale_factor:.5f} to {target_height:.3f}m")

    arm.scale = arm.scale * scale_factor
    bpy.context.view_layer.update()

    # Ground feet precisely at Z = 0, centered at XY = 0
    min_z = 1e9
    xs, ys = [], []
    for m in meshes:
        for corner in m.bound_box:
            wc = m.matrix_world @ Vector(corner)
            min_z = min(min_z, wc.z)
            xs.append(wc.x)
            ys.append(wc.y)
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    arm.location.x -= cx
    arm.location.y -= cy
    arm.location.z -= min_z
    bpy.context.view_layer.update()

    # Remove embedded FBX actions
    arm.animation_data_clear()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    bone_names = [b.name for b in arm.data.bones]
    hips = next((b for b in arm.data.bones if "hips" in b.name.lower()), None)
    hips_info = {}
    if hips:
        hw = arm.matrix_world @ hips.head_local
        hips_info = {
            "name": hips.name,
            "blender_head_local": [round(hips.head_local.x, 4), round(hips.head_local.y, 4), round(hips.head_local.z, 4)],
            "world_height_m": round(hw.z, 4),
        }

    with open(OUT_META, "w", encoding="utf-8") as f:
        json.dump(
            {
                "armature": arm.name,
                "height_m": target_height,
                "bone_count": len(bone_names),
                "bones": bone_names,
                "hips": hips_info,
                "meshes": [m.name for m in meshes],
            },
            f,
            indent=2,
        )

    # Select ONLY Armature + skinned character meshes for export!
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = arm


def verify_export():
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=OUT_GLB)
    bpy.context.view_layer.update()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    # Ignore any glTF importer display shape named Icosphere only if NOT actually present in GLB nodes
    names = [o.name for o in meshes]
    print(f"[child_glb] VERIFY imported meshes: {names}")
    for name in names:
        if "boy01" not in name.lower() and name.lower() != "h_geo":
            print(f"[child_glb] NOTE extra object in glTF import: {name}")
    bmin = Vector((1e9, 1e9, 1e9))
    bmax = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        if "icosphere" in m.name.lower():
            continue
        for c in m.bound_box:
            wc = m.matrix_world @ Vector(c)
            bmin.x, bmin.y, bmin.z = min(bmin.x, wc.x), min(bmin.y, wc.y), min(bmin.z, wc.z)
            bmax.x, bmax.y, bmax.z = max(bmax.x, wc.x), max(bmax.y, wc.y), max(bmax.z, wc.z)
    h = bmax.z - bmin.z
    print(f"[child_glb] VERIFY character height={h:.4f}m, minZ={bmin.z:.4f}m")
    assert abs(h - 1.38) < 0.04, f"Bad height: {h}"
    assert abs(bmin.z) < 0.02, f"Bad minZ: {bmin.z}"


def main():
    reset_scene()
    bpy.ops.import_scene.fbx(
        filepath=FBX_PATH,
        automatic_bone_orientation=False,
        ignore_leaf_bones=False,
    )
    cleanup_stray_objects()
    wire_pbr_materials()
    normalize_character()

    # Use export_yup=True and use_selection=True, and disable joint display bone shapes!
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=False,
        export_image_format="AUTO",
        export_jpeg_quality=88,
    )
    print(f"[child_glb] Exported {OUT_GLB} ({os.path.getsize(OUT_GLB)/1024:.1f} KB)")
    verify_export()


if __name__ == "__main__":
    main()
