"""Build 4 charming, botanical-stylized 3D flowers (Daisy, Lavender, Poppy, Sunflower) in Blender 5.3."""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from materials import _new_mat, _set_input, _hex_rgba
from mesh_utils import add_uv_sphere, add_tube, add_cylinder, assign_mat, set_smooth, link_obj
from build_all import _clear_scene_safely


def _make_flower_mats() -> dict:
    specs = {
        "stem": ("#3D7A28", 0.65, 0.0, None, 0.0),
        "leaf": ("#529E32", 0.60, 0.0, None, 0.0),
        "daisy_petal": ("#FFFDF5", 0.42, 0.15, None, 0.0),
        "daisy_core": ("#FFB703", 0.48, 0.20, "#FF9E00", 0.18),
        "lav_bud1": ("#9368F8", 0.46, 0.15, "#7C3AED", 0.14),
        "lav_bud2": ("#B794F4", 0.44, 0.15, "#9F7AEA", 0.12),
        "poppy_petal": ("#E6263A", 0.34, 0.35, "#C8102E", 0.10),
        "poppy_core": ("#24140B", 0.72, 0.0, None, 0.0),
        "sun_petal": ("#FFC808", 0.38, 0.25, "#FF9F00", 0.22),
        "sun_petal2": ("#FF9E00", 0.40, 0.20, "#FF8800", 0.18),
        "sun_core": ("#42200C", 0.70, 0.0, "#703810", 0.12),
        "pollen_gold": ("#FFD633", 0.30, 0.40, "#FFB700", 0.35),
    }
    mats = {}
    for k, (hex_c, rough, coat, em_c, em_s) in specs.items():
        mat, _nt, bsdf = _new_mat(f"Mat_Flw_{k}")
        _set_input(bsdf, "Base Color", _hex_rgba(hex_c))
        _set_input(bsdf, "Roughness", rough)
        if coat > 0:
            _set_input(bsdf, "Coat Weight", coat)
        if em_c and em_s > 0:
            _set_input(bsdf, "Emission Color", _hex_rgba(em_c))
            _set_input(bsdf, "Emission Strength", em_s)
        mats[k] = mat
    return mats


def _add_curved_petal(name, col, mat, loc, rot, length=0.35, width=0.12, cup=0.05) -> bpy.types.Object:
    """Create a smooth gently-cupped botanical petal or leaf blade."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    u_steps, v_steps = 8, 4
    grid = []
    for i in range(u_steps + 1):
        u = i / u_steps  # 0=base, 1=tip
        prof = math.sin(math.pow(u, 0.72) * math.pi)
        hw = width * 0.5 * (0.12 + 0.88 * prof)
        z_curve = cup * math.sin(u * math.pi) - 0.04 * (u ** 2)
        row = []
        for j in range(v_steps + 1):
            v = (j / v_steps) * 2.0 - 1.0  # -1..1 across width
            y_pos = u * length
            x_pos = v * hw
            z_pos = z_curve + cup * 0.45 * (v * v) * prof
            row.append(bm.verts.new((x_pos, y_pos, z_pos)))
        grid.append(row)
    for i in range(u_steps):
        for j in range(v_steps):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    assign_mat(obj, mat)
    set_smooth(obj)
    link_obj(obj, col)
    return obj


def _add_stem_and_leaves(prefix, col, mats, height=1.0, stem_r=0.045, leaf_count=2):
    add_tube(
        f"{prefix}_Stem", col, mats["stem"],
        [(0.0, 0.0, 0.0), (0.03, 0.02, height * 0.4), (-0.01, -0.01, height * 0.78), (0.0, 0.0, height)],
        [stem_r * 1.25, stem_r, stem_r * 0.9, stem_r * 0.8], segments=10,
    )
    for i in range(leaf_count):
        ang = i * (2.0 * math.pi / max(1, leaf_count)) + 0.5
        z = height * (0.25 + 0.22 * i)
        _add_curved_petal(
            f"{prefix}_Leaf_{i}", col, mats["leaf"],
            loc=(0.0, 0.0, z), rot=(0.45, 0.0, ang),
            length=0.42, width=0.18, cup=0.04,
        )


def build_daisy(col, mats):
    _add_stem_and_leaves("Daisy", col, mats, height=1.0, stem_r=0.04, leaf_count=2)
    # Green calyx cup
    add_uv_sphere("Daisy_Calyx", col, mats["leaf"], loc=(0, 0, 0.96), scale=(0.15, 0.15, 0.08), segments=14, rings=8)
    # Plump sunny golden pollen center (named FlowerCore for dynamic scaling in game!)
    add_uv_sphere("FlowerCore", col, mats["daisy_core"], loc=(0, 0, 1.03), scale=(0.21, 0.21, 0.12), segments=20, rings=12)
    # 14 alternating cupped white daisy petals
    for i in range(14):
        ang = (2.0 * math.pi * i) / 14.0
        tilt = 0.14 if i % 2 == 0 else 0.26
        _add_curved_petal(
            f"Daisy_Petal_{i:02d}", col, mats["daisy_petal"],
            loc=(math.cos(ang) * 0.12, math.sin(ang) * 0.12, 1.01),
            rot=(tilt, 0.0, ang - math.pi * 0.5),
            length=0.44, width=0.14, cup=0.035,
        )


def build_lavender(col, mats):
    _add_stem_and_leaves("Lav", col, mats, height=1.05, stem_r=0.035, leaf_count=3)
    # Central spire core (FlowerCore)
    add_uv_sphere("FlowerCore", col, mats["lav_bud1"], loc=(0, 0, 1.12), scale=(0.13, 0.13, 0.34), segments=16, rings=12)
    # 22 clustered purple & lilac lavender florets spiraling up the spire!
    for i in range(22):
        t = i / 21.0
        ang = i * 2.39996  # golden angle spiral!
        z = 0.72 + t * 0.68
        r_ring = (0.14 * (1.0 - 0.55 * t)) + 0.03
        mat = mats["lav_bud1"] if i % 2 == 0 else mats["lav_bud2"]
        add_uv_sphere(
            f"Lav_Floret_{i:02d}", col, mat,
            loc=(math.cos(ang) * r_ring, math.sin(ang) * r_ring, z),
            scale=(0.078 * (1.0 - 0.25 * t), 0.078 * (1.0 - 0.25 * t), 0.115 * (1.0 - 0.2 * t)),
            rot=(0.45, 0.0, ang), segments=12, rings=8,
        )


def build_poppy(col, mats):
    _add_stem_and_leaves("Poppy", col, mats, height=1.0, stem_r=0.042, leaf_count=2)
    add_uv_sphere("Poppy_Calyx", col, mats["leaf"], loc=(0, 0, 0.96), scale=(0.14, 0.14, 0.08), segments=14, rings=8)
    # Dark velvet center + golden pollen stamen ring
    add_uv_sphere("FlowerCore", col, mats["poppy_core"], loc=(0, 0, 1.05), scale=(0.18, 0.18, 0.13), segments=18, rings=12)
    for i in range(10):
        ang = (2.0 * math.pi * i) / 10.0
        add_uv_sphere(
            f"Poppy_Stamen_{i}", col, mats["pollen_gold"],
            loc=(math.cos(ang) * 0.18, math.sin(ang) * 0.18, 1.09),
            scale=(0.032, 0.032, 0.032), segments=8, rings=6,
        )
    # 6 lush cupped overlapping crimson silk petals!
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0
        tilt = 0.42 if i % 2 == 0 else 0.56
        _add_curved_petal(
            f"Poppy_Petal_{i}", col, mats["poppy_petal"],
            loc=(math.cos(ang) * 0.08, math.sin(ang) * 0.08, 0.99),
            rot=(tilt, 0.0, ang - math.pi * 0.5),
            length=0.52, width=0.40, cup=0.09,
        )


def build_sunflower(col, mats):
    _add_stem_and_leaves("Sun", col, mats, height=1.0, stem_r=0.062, leaf_count=2)
    add_uv_sphere("Sun_Calyx", col, mats["leaf"], loc=(0, 0, 0.95), scale=(0.30, 0.30, 0.11), segments=18, rings=10)
    # Rich chocolate seed disc + glowing golden pollen ring
    add_uv_sphere("FlowerCore", col, mats["sun_core"], loc=(0, 0, 1.03), scale=(0.34, 0.34, 0.13), segments=24, rings=14)
    for i in range(14):
        ang = (2.0 * math.pi * i) / 14.0
        add_uv_sphere(
            f"Sun_Pollen_{i}", col, mats["pollen_gold"],
            loc=(math.cos(ang) * 0.28, math.sin(ang) * 0.28, 1.09),
            scale=(0.038, 0.038, 0.030), segments=8, rings=6,
        )
    # 22 double-layered radiant golden sunflower petals
    for layer, (count, z_off, tilt, p_len, p_mat) in enumerate([
        (12, 1.01, 0.10, 0.52, mats["sun_petal"]),
        (10, 0.99, 0.22, 0.48, mats["sun_petal2"]),
    ]):
        for i in range(count):
            ang = (2.0 * math.pi * i) / count + (layer * 0.28)
            _add_curved_petal(
                f"Sun_Petal_{layer}_{i:02d}", col, p_mat,
                loc=(math.cos(ang) * 0.24, math.sin(ang) * 0.24, z_off),
                rot=(tilt, 0.0, ang - math.pi * 0.5),
                length=p_len, width=0.17, cup=0.04,
            )


def build_and_export_all_flowers(models_dir: str) -> dict:
    _clear_scene_safely()
    mats = _make_flower_mats()
    root_col = bpy.context.scene.collection

    builders = {
        "daisy": build_daisy,
        "lavender": build_lavender,
        "poppy": build_poppy,
        "sunflower": build_sunflower,
    }
    exported = {}
    for kind, fn in builders.items():
        col = bpy.data.collections.new(f"Flower_{kind}")
        root_col.children.link(col)
        fn(col, mats)

        bpy.ops.object.select_all(action="DESELECT")
        for obj in col.objects:
            obj.select_set(True)
        glb_path = os.path.join(models_dir, f"flower_{kind}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format="GLB",
            use_selection=True,
            export_yup=True,
        )
        exported[kind] = round(os.path.getsize(glb_path) / 1024, 1)

    # Lay flowers out side-by-side in the .blend showcase for visual inspection!
    offsets = {"daisy": -2.1, "lavender": -0.7, "poppy": 0.7, "sunflower": 2.2}
    for kind, x_off in offsets.items():
        col = bpy.data.collections.get(f"Flower_{kind}")
        for obj in col.objects:
            obj.location.x += x_off

    return exported
