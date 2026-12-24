"""
Blender 5.3 script: Optimizes oversized Poly Haven photogrammetry glTF bundles
(island_tree_01: 58MB bin, island_tree_02: 39MB bin, shrub_01: 5MB bin) into
game-ready Draco-compressed GLBs in public/models/ with preserved PBR textures.
Also inspects bounding boxes & triangle counts of key prop models.
"""
import os
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
PH_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "ph", "models")
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def count_tris():
    total = 0
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.data.calc_loop_triangles()
            total += len(obj.data.loop_triangles)
    return total


def optimize_model(model_id, gltf_name, decimate_ratio=None, draco_level=6, export_glb=True):
    reset_scene()
    src = os.path.join(PH_DIR, model_id, gltf_name)
    if not os.path.exists(src):
        print(f"[opt] SKIP missing {src}")
        return
    bpy.ops.import_scene.gltf(filepath=src)
    bpy.context.view_layer.update()

    tris_before = count_tris()
    min_pt = Vector((1e9, 1e9, 1e9))
    max_pt = Vector((-1e9, -1e9, -1e9))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for m in meshes:
        for c in m.bound_box:
            wc = m.matrix_world @ Vector(c)
            min_pt.x, min_pt.y, min_pt.z = min(min_pt.x, wc.x), min(min_pt.y, wc.y), min(min_pt.z, wc.z)
            max_pt.x, max_pt.y, max_pt.z = max(max_pt.x, wc.x), max(max_pt.y, wc.y), max(max_pt.z, wc.z)
    size = max_pt - min_pt

    print(f"[opt] {model_id}: meshes={len(meshes)} tris={tris_before} size=({size.x:.2f}, {size.y:.2f}, {size.z:.2f})m")

    if export_glb:
        if decimate_ratio is not None and decimate_ratio < 0.99:
            for m in meshes:
                m.data.calc_loop_triangles()
                if len(m.data.loop_triangles) < 4000:
                    continue
                mod = m.modifiers.new("Decimate", "DECIMATE")
                mod.ratio = decimate_ratio
                mod.use_collapse_triangulate = True
                bpy.context.view_layer.objects.active = m
                bpy.ops.object.modifier_apply(modifier=mod.name)
            tris_after = count_tris()
            print(f"[opt] {model_id}: decimated {tris_before} -> {tris_after} tris")

        # Keep JPEG quality tight so each tree GLB is ~2-4 MB total
        out_path = os.path.join(OUT_DIR, f"{model_id}.glb")
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            export_yup=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_image_format="JPEG",
            export_jpeg_quality=82,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=draco_level,
        )
        print(f"[opt] EXPORTED {out_path} ({os.path.getsize(out_path)/1024/1024:.2f} MB)")


def main():
    optimize_model("island_tree_01", "island_tree_01_1k.gltf", decimate_ratio=0.14, draco_level=6, export_glb=True)
    optimize_model("island_tree_02", "island_tree_02_1k.gltf", decimate_ratio=0.16, draco_level=6, export_glb=True)
    optimize_model("shrub_01", "shrub_01_1k.gltf", decimate_ratio=0.35, draco_level=6, export_glb=True)
    # Inspect dimensions of smaller props (we can use them directly or Draco-pack)
    optimize_model("modular_wooden_pier", "modular_wooden_pier_1k.gltf", decimate_ratio=None, draco_level=6, export_glb=True)
    optimize_model("rock_moss_set_01", "rock_moss_set_01_1k.gltf", decimate_ratio=None, draco_level=6, export_glb=True)
    optimize_model("boulder_01", "boulder_01_1k.gltf", decimate_ratio=0.35, draco_level=6, export_glb=True)


if __name__ == "__main__":
    main()
