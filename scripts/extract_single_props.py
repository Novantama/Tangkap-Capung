"""
Blender 5.3 script: Extracts SINGLE, cleanly centered, ground-pivoted (minZ=0, XY=(0,0)),
real-world meter-scale (1 unit = 1m) props from multi-mesh Poly Haven showroom grids:
  - public/models/rock_01.glb      (from rock_moss_set_01_rock02, width ~0.78m)
  - public/models/rock_02.glb      (from rock_moss_set_01_rock04, width ~0.62m)
  - public/models/shrub_single.glb (from shrub_02_b, natural round bush ~1.10m wide x ~0.95m tall)
  - public/models/fern_single.glb  (from fern_02_b, ~0.62m wide x ~0.34m tall)
  - public/models/flower_single.glb (2-3 clustered gazania flowers centered at origin, ~0.36m wide)
"""
import os
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
OUT_DIR = os.path.join(PROJECT_ROOT, "public", "models")
PH_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "ph", "models")
CC0_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "cc0")
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_bbox(objs):
    bmin = Vector((1e9, 1e9, 1e9))
    bmax = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            bmin.x, bmin.y, bmin.z = min(bmin.x, wc.x), min(bmin.y, wc.y), min(bmin.z, wc.z)
            bmax.x, bmax.y, bmax.z = max(bmax.x, wc.x), max(bmax.y, wc.y), max(bmax.z, wc.z)
    return bmin, bmax


def extract_and_export(src_path, keep_names, out_name, target_max_width=None, target_height=None, draco=True):
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=src_path)
    bpy.context.view_layer.update()

    keep = []
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.name in keep_names:
            keep.append(o)
        else:
            bpy.data.objects.remove(o, do_unlink=True)

    if not keep:
        raise RuntimeError(f"None of {keep_names} found in {src_path}")

    # Apply transforms cleanly and re-center cluster XY -> (0,0), minZ -> 0
    bpy.ops.object.select_all(action="DESELECT")
    for o in keep:
        o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # For flower cluster, pull picked meshes tight together around (0,0)
    if len(keep) > 1:
        offsets = [(0.0, 0.0), (0.09, 0.06), (-0.08, 0.07)]
        for idx, o in enumerate(keep):
            bm, bx = get_bbox([o])
            cx = (bm.x + bx.x) * 0.5
            cy = (bm.y + bx.y) * 0.5
            ox, oy = offsets[idx % len(offsets)]
            o.location.x += ox - cx
            o.location.y += oy - cy
            o.location.z -= bm.z
        bpy.context.view_layer.update()

    bmin, bmax = get_bbox(keep)
    size = bmax - bmin
    if target_height is not None:
        s = target_height / max(size.z, 1e-4)
    elif target_max_width is not None:
        s = target_max_width / max(max(size.x, size.y), 1e-4)
    else:
        s = 1.0

    cx = (bmin.x + bmax.x) * 0.5
    cy = (bmin.y + bmax.y) * 0.5
    for o in keep:
        o.location.x = (o.location.x - cx) * s
        o.location.y = (o.location.y - cy) * s
        o.location.z = (o.location.z - bmin.z) * s
        o.scale = o.scale * s

    bpy.context.view_layer.update()
    nbmin, nbmax = get_bbox(keep)
    nsz = nbmax - nbmin
    print(f"[extract] {out_name}: {len(keep)} mesh(es) -> ({nsz.x:.3f} x {nsz.y:.3f} x {nsz.z:.3f})m, minZ={nbmin.z:.3f}")

    out_path = os.path.join(OUT_DIR, out_name)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=82,
        export_draco_mesh_compression_enable=draco,
        export_draco_mesh_compression_level=6,
    )
    print(f"[extract] SAVED {out_path} ({os.path.getsize(out_path)/1024:.0f} KB)")


def main():
    # Single mossy pond rocks from existing rock_moss_set_01.glb
    extract_and_export(
        os.path.join(OUT_DIR, "rock_moss_set_01.glb"),
        ["rock_moss_set_01_rock02"],
        "rock_01.glb",
        target_max_width=0.78,
    )
    extract_and_export(
        os.path.join(OUT_DIR, "rock_moss_set_01.glb"),
        ["rock_moss_set_01_rock04"],
        "rock_02.glb",
        target_max_width=0.62,
    )
    # Single natural rounded shrub from shrub_02_1k.gltf
    extract_and_export(
        os.path.join(PH_DIR, "shrub_02", "shrub_02_1k.gltf"),
        ["shrub_02_b"],
        "shrub_single.glb",
        target_height=0.95,
    )
    # Single fern plant from fern_02_1k.gltf
    extract_and_export(
        os.path.join(CC0_DIR, "fern_02", "fern_02_1k.gltf"),
        ["fern_02_b"],
        "fern_single.glb",
        target_max_width=0.66,
    )
    # Tight 3-blossom Gazania wildflower tuft from flower_gazania_1k.gltf
    extract_and_export(
        os.path.join(PH_DIR, "flower_gazania", "flower_gazania_1k.gltf"),
        ["flower_gazania_h_LOD0", "flower_gazania_g_LOD0", "flower_gazania_f_LOD0"],
        "flower_single.glb",
        target_height=0.34,
    )


if __name__ == "__main__":
    main()
