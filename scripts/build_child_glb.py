"""
Blender 5.3 script: Imports Mixamo Boy (Aj.fbx / Boy01), wires PBR Principled BSDF maps
(diffuse sRGB, normal Non-Color, roughness derived from inverted specular map),
normalizes height to 1.38m with ground pivot (min Z = 0), inspects exact bone names
and rest-pose Hips local position, and exports public/models/child.glb.
"""
import json
import os
import sys
import bpy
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


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_bsdf_input(bsdf, names, value):
    for name in names:
        if name in bsdf.inputs:
            bsdf.inputs[name].default_value = value
            return bsdf.inputs[name]
    return None


def get_bsdf_input(bsdf, names):
    for name in names:
        if name in bsdf.inputs:
            return bsdf.inputs[name]
    return None


def wire_pbr_materials():
    diff_img = bpy.data.images.load(TEX_DIFF, check_existing=True)
    diff_img.colorspace_settings.name = "sRGB"
    norm_img = bpy.data.images.load(TEX_NORM, check_existing=True)
    norm_img.colorspace_settings.name = "Non-Color"
    spec_img = bpy.data.images.load(TEX_SPEC, check_existing=True) if os.path.exists(TEX_SPEC) else None
    if spec_img:
        spec_img.colorspace_settings.name = "Non-Color"

    # Build a single clean roughness PNG by inverting spec map if available, else constant roughness
    rough_img = None
    if spec_img:
        try:
            import numpy as np
            w, h = spec_img.size
            px = np.array(spec_img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            # Convert gloss/spec -> realistic PBR roughness in [0.36, 0.90]
            lum = 0.299 * px[:, :, 0] + 0.587 * px[:, :, 1] + 0.114 * px[:, :, 2]
            rough = np.clip(0.90 - lum * 0.54, 0.36, 0.92)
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

        mat_lower = mat.name.lower()
        if "eye" in mat_lower:
            set_bsdf_input(bsdf, ["Roughness"], 0.08)
            set_bsdf_input(bsdf, ["Coat Weight", "Clearcoat"], 0.9)
            set_bsdf_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.05)
        elif rough_img and "hair" not in mat_lower:
            tex_r = nt.nodes.new("ShaderNodeTexImage")
            tex_r.image = rough_img
            tex_r.location = (-360, 0)
            nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])
        else:
            set_bsdf_input(bsdf, ["Roughness"], 0.68 if "skin" in mat_lower or "body" in mat_lower else 0.78)

        set_bsdf_input(bsdf, ["Metallic"], 0.0)
        if "specular" in mat_lower or "skin" in mat_lower or "body" in mat_lower:
            set_bsdf_input(bsdf, ["Specular IOR Level", "Specular"], 0.42)
        if "cloth" in mat_lower or "shirt" in mat_lower or "top" in mat_lower or "short" in mat_lower:
            set_bsdf_input(bsdf, ["Sheen Weight", "Sheen"], 0.28)
            set_bsdf_input(bsdf, ["Sheen Roughness"], 0.65)

        print(f"[child_glb] Wired PBR material: {mat.name}")

    # Pack images so GLB is 100% self-contained
    try:
        bpy.ops.file.pack_all()
    except Exception as e:
        print(f"[child_glb] Warning pack_all: {e}")


def normalize_character():
    bpy.ops.object.select_all(action="DESELECT")
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    armatures = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
    if not meshes or not armatures:
        raise RuntimeError(f"Expected mesh+armature in FBX, got {len(meshes)} meshes, {len(armatures)} armatures")

    arm = armatures[0]
    bpy.context.view_layer.update()

    # Compute world-space bounding box of all meshes
    min_pt = Vector((1e9, 1e9, 1e9))
    max_pt = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        for corner in m.bound_box:
            wc = m.matrix_world @ Vector(corner)
            min_pt.x = min(min_pt.x, wc.x)
            min_pt.y = min(min_pt.y, wc.y)
            min_pt.z = min(min_pt.z, wc.z)
            max_pt.x = max(max_pt.x, wc.x)
            max_pt.y = max(max_pt.y, wc.y)
            max_pt.z = max(max_pt.z, wc.z)

    height = max_pt.z - min_pt.z
    target_height = 1.38
    scale_factor = target_height / max(height, 1e-4)
    print(f"[child_glb] Raw height={height:.4f}m, scaling by {scale_factor:.5f} -> {target_height}m")

    # Apply scale directly to armature (meshes are parented to armature)
    root_objs = [obj for obj in bpy.context.scene.objects if obj.parent is None]
    for r in root_objs:
        r.scale = r.scale * scale_factor
    bpy.context.view_layer.update()

    # Recompute min Z to place feet cleanly at Z = 0, centered at XY = 0
    min_z = 1e9
    cx_sum, cy_sum, count = 0.0, 0.0, 0
    for m in meshes:
        for corner in m.bound_box:
            wc = m.matrix_world @ Vector(corner)
            min_z = min(min_z, wc.z)
            cx_sum += wc.x
            cy_sum += wc.y
            count += 1
    cx = cx_sum / max(count, 1)
    cy = cy_sum / max(count, 1)
    for r in root_objs:
        r.location.x -= cx
        r.location.y -= cy
        r.location.z -= min_z
    bpy.context.view_layer.update()

    # Inspect bone names & Hips rest position (in Three.js Y-up coords too)
    bone_names = [b.name for b in arm.data.bones]
    hips_bone = next((b for b in arm.data.bones if "hips" in b.name.lower()), None)
    hips_info = {}
    if hips_bone:
        hips_world = arm.matrix_world @ hips_bone.head_local
        hips_info = {
            "name": hips_bone.name,
            "blender_head_local": [round(hips_bone.head_local.x, 5), round(hips_bone.head_local.y, 5), round(hips_bone.head_local.z, 5)],
            "blender_head_world": [round(hips_world.x, 5), round(hips_world.y, 5), round(hips_world.z, 5)],
            "three_y_up_approx": [round(hips_world.x, 5), round(hips_world.z, 5), round(-hips_world.y, 5)],
        }
    print(f"[child_glb] Armature: {arm.name}, bones={len(bone_names)}")
    print(f"[child_glb] Hips: {hips_info}")
    print(f"[child_glb] Sample bones: {bone_names[:20]}")

    # Clear embedded FBX animation so our clean Mixamo JSON clip loader drives all states
    arm.animation_data_clear()
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    meta = {
        "armature": arm.name,
        "height_m": target_height,
        "bone_count": len(bone_names),
        "bones": bone_names,
        "hips": hips_info,
        "meshes": [m.name for m in meshes],
    }
    os.makedirs(os.path.dirname(OUT_META), exist_ok=True)
    with open(OUT_META, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)


def main():
    reset_scene()
    if not os.path.exists(FBX_PATH):
        raise FileNotFoundError(f"Missing {FBX_PATH}")

    print(f"[child_glb] Importing {FBX_PATH} ...")
    bpy.ops.import_scene.fbx(
        filepath=FBX_PATH,
        automatic_bone_orientation=False,
        ignore_leaf_bones=False,
    )

    wire_pbr_materials()
    normalize_character()

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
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
    size_kb = os.path.getsize(OUT_GLB) / 1024
    print(f"[child_glb] Exported {OUT_GLB} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
