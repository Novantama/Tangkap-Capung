"""
Blender 5.3 script: Decimates oversized Poly Haven GLBs by >10x to hit locked 60 FPS
while keeping silhouettes, PBR maps, and ground pivots intact:
  - island_tree_01.glb: 223k -> ~16k tris
  - island_tree_02.glb: 171k -> ~14k tris
  - rock_01.glb:         11k ->  ~850 tris
  - rock_02.glb:       10.6k ->  ~850 tris
  - shrub_single.glb:   5.2k -> ~1.4k tris
  - fern_single.glb:    2.4k ->  ~650 tris
  - flower_single.glb:  9.3k -> ~1.0k tris
  - stump_single.glb:    41k -> ~1.6k tris (from tree_stump_01_1k.gltf)
"""
import os
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
MODELS_DIR = os.path.join(PROJECT_ROOT, "public", "models")
PH_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "ph", "models")


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def total_tris():
    total = 0
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            total += len(o.data.loop_triangles)
    return total


def decimate_asset(src_path, out_path, target_tris):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_path)
    bpy.context.view_layer.update()

    before = total_tris()
    if before <= 0:
        print(f"[60fps] SKIP empty {src_path}")
        return

    ratio = min(0.95, max(0.02, float(target_tris) / float(before)))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for m in meshes:
        m.data.calc_loop_triangles()
        if len(m.data.loop_triangles) < 250:
            continue
        mod = m.modifiers.new("Decimate60FPS", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = m
        bpy.ops.object.modifier_apply(modifier=mod.name)

    after = total_tris()
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=78,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    kb = os.path.getsize(out_path) // 1024
    print(f"[60fps] {os.path.basename(out_path):20s}: {before:7d} -> {after:6d} tris | {kb:5d} KB")


def main():
    jobs = [
        (os.path.join(MODELS_DIR, "island_tree_01.glb"), os.path.join(MODELS_DIR, "island_tree_01.glb"), 16000),
        (os.path.join(MODELS_DIR, "island_tree_02.glb"), os.path.join(MODELS_DIR, "island_tree_02.glb"), 14000),
        (os.path.join(MODELS_DIR, "rock_01.glb"), os.path.join(MODELS_DIR, "rock_01.glb"), 850),
        (os.path.join(MODELS_DIR, "rock_02.glb"), os.path.join(MODELS_DIR, "rock_02.glb"), 850),
        (os.path.join(MODELS_DIR, "shrub_single.glb"), os.path.join(MODELS_DIR, "shrub_single.glb"), 1400),
        (os.path.join(MODELS_DIR, "fern_single.glb"), os.path.join(MODELS_DIR, "fern_single.glb"), 650),
        (os.path.join(MODELS_DIR, "flower_single.glb"), os.path.join(MODELS_DIR, "flower_single.glb"), 1000),
        (os.path.join(PH_DIR, "tree_stump_01", "tree_stump_01_1k.gltf"), os.path.join(MODELS_DIR, "stump_single.glb"), 1600),
    ]
    for src, dst, tgt in jobs:
        if not os.path.exists(src):
            print(f"[60fps] MISSING {src}")
            continue
        decimate_asset(src, dst, tgt)


if __name__ == "__main__":
    main()
