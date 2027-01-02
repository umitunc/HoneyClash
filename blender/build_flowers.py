"""All 8 cute, chubby, vibrant Subway-Surfers / Nintendo-style 3D flowers (Blender 5.3)."""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from cute_bee_parts import make_mat, add_sphere, add_tube, add_torus
from build_all import _clear_scene_safely


def _make_mats() -> dict:
    """Extra-vibrant, cheerful, saturated matte-satin vinyl-toy flower palette."""
    return {
        "stem": make_mat("Flw_Stem", "#22C55E", rough=0.56),
        "leaf": make_mat("Flw_Leaf", "#6CE82C", rough=0.52),
        "leaf_dk": make_mat("Flw_LeafDk", "#3FC422", rough=0.56),
        "daisy_p": make_mat("Flw_DaisyP", "#FFFDF5", rough=0.46),
        "daisy_c": make_mat("Flw_DaisyC", "#FFD014", rough=0.42, em_c="#FFB000", em_s=0.14),
        "lav_1": make_mat("Flw_Lav1", "#9B6BFF", rough=0.46, em_c="#7C3AED", em_s=0.10),
        "lav_2": make_mat("Flw_Lav2", "#D6B8FF", rough=0.44, em_c="#A78BFA", em_s=0.08),
        "poppy_p": make_mat("Flw_PoppyP", "#FF3355", rough=0.42, em_c="#F43F5E", em_s=0.10),
        "poppy_c": make_mat("Flw_PoppyC", "#3B1C10", rough=0.56),
        "sun_p1": make_mat("Flw_SunP1", "#FFD926", rough=0.44, em_c="#FFB703", em_s=0.14),
        "sun_p2": make_mat("Flw_SunP2", "#FFAA14", rough=0.46, em_c="#FF9500", em_s=0.12),
        "sun_c": make_mat("Flw_SunC", "#663214", rough=0.54),
        "gold": make_mat("Flw_Gold", "#FFE438", rough=0.36, em_c="#FFC300", em_s=0.22),
        "rb_list": [
            make_mat(f"Flw_RB_{i}", c, rough=0.42, em_c=c, em_s=0.12)
            for i, c in enumerate(["#FF5E99", "#FF9A3C", "#FFE338", "#5CE66B", "#36D8FF", "#9B72FF", "#FF6CE8", "#3DF5D4"])
        ],
        "mag_bell": make_mat("Flw_MagBell", "#22D6FF", rough=0.40, em_c="#0EA5E9", em_s=0.16),
        "mag_core": make_mat("Flw_MagCore", "#A8FAFF", rough=0.34, em_c="#22D3EE", em_s=0.32),
        "mag_red": make_mat("Flw_MagRed", "#FF4262", rough=0.40, em_c="#F43F5E", em_s=0.10),
        "sh_rose": make_mat("Flw_ShRose", "#FF6EB5", rough=0.42, em_c="#EC4899", em_s=0.12),
        "sh_gold": make_mat("Flw_ShGold", "#FFD83B", rough=0.36, metal=0.14, em_c="#FFB703", em_s=0.18),
        "car_out": make_mat("Flw_CarOut", "#8C3BFF", rough=0.46, em_c="#7C3AED", em_s=0.08),
        "car_in": make_mat("Flw_CarIn", "#FF3B7A", rough=0.42, em_c="#E11D48", em_s=0.14),
        "car_lip": make_mat("Flw_CarLip", "#88F028", rough=0.44),
        "car_dot": make_mat("Flw_CarDot", "#FFFDF4", rough=0.44),
        "car_core": make_mat("Flw_CarCore", "#FFC414", rough=0.36, em_c="#FFA600", em_s=0.28),
    }


def _chubby_petal(name, col, mat, loc, rot, length=0.46, width=0.31, thick=0.135, cup=0.085):
    """Plump, pillowy, rounded-tip marshmallow petal curving gently upward like a cute cup."""
    bm = bmesh.new()
    u_steps, ring_segs = 14, 14
    rings = []
    for i in range(u_steps + 1):
        u = i / u_steps
        # Peak width shifted outward (u ~ 0.60) with a broad, chubby semicircle tip
        prof = math.sin(math.pow(max(0.0, min(1.0, u)), 1.30) * math.pi)
        w_env = math.pow(max(0.0, prof), 0.50)
        h_env = math.pow(max(0.0, prof), 0.44)
        if i == 0:
            w, h = max(0.012, width * 0.14), max(0.010, thick * 0.16)
        elif i == u_steps:
            w, h = 0.008, 0.008
        else:
            w = max(0.010, width * 0.5 * (0.20 + 0.80 * w_env))
            h = max(0.008, thick * 0.5 * (0.24 + 0.76 * h_env))
        y_pos = u * length
        z_curve = cup * (u ** 1.60)
        ring = []
        for s in range(ring_segs):
            th = (2.0 * math.pi * s) / ring_segs
            x = math.cos(th) * w
            z = z_curve + math.sin(th) * h + cup * 0.18 * (math.cos(th) ** 2) * w_env
            ring.append(bm.verts.new((x, y_pos, z)))
        rings.append(ring)
    for i in range(u_steps):
        for s in range(ring_segs):
            sn = (s + 1) % ring_segs
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = loc, rot
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def _big_curved_leaf(name, col, mat, loc, rot, length=0.76, width=0.44, thick=0.072, curl=0.14):
    """Lush, broad, upright-curved cartoon leaf with a gentle central V-ridge."""
    bm = bmesh.new()
    u_steps, ring_segs = 14, 14
    rings = []
    for i in range(u_steps + 1):
        u = i / u_steps
        prof = math.sin(math.pow(max(0.0, min(1.0, u)), 0.72) * math.pi)
        w = max(0.008, width * 0.5 * (0.14 + 0.86 * prof))
        h = max(0.006, thick * 0.5 * (0.22 + 0.78 * prof))
        y_pos = u * length
        z_curve = curl * math.sin(u * math.pi) - 0.08 * (u ** 2.1)
        ring = []
        for s in range(ring_segs):
            th = (2.0 * math.pi * s) / ring_segs
            x = math.cos(th) * w
            # Central V-fold crease catches bright sunlit highlights on both halves
            v_fold = 0.052 * abs(math.cos(th)) * prof
            z = z_curve + math.sin(th) * h + v_fold
            ring.append(bm.verts.new((x, y_pos, z)))
        rings.append(ring)
    for i in range(u_steps):
        for s in range(ring_segs):
            sn = (s + 1) % ring_segs
            bm.faces.new((rings[i][s], rings[i + 1][s], rings[i + 1][sn], rings[i][sn]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = loc, rot
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def _stem_base(prefix, col, m, height=1.0, r=0.044):
    """Graceful S-curved vibrant emerald stem flanked by 2 large lush upright base leaves."""
    add_tube(
        f"{prefix}_Stem", col, m["stem"],
        [
            (0.0, 0.0, 0.0),
            (0.055, 0.025, height * 0.36),
            (-0.035, -0.02, height * 0.72),
            (0.0, 0.0, height),
        ],
        [r * 1.32, r * 0.96, r * 0.86, r * 0.82],
        segs=16,
    )
    # Cute calyx cushion under the flower head
    add_sphere(f"{prefix}_Calyx", col, m["stem"], (0.0, 0.0, height - 0.03), (r * 2.4, r * 2.4, r * 1.5), u=18, v=12)
    # 2 large expressive upright-curved base leaves (slightly asymmetric like the reference)
    _big_curved_leaf(
        f"{prefix}_BaseLeaf_L", col, m["leaf"],
        (-0.03, 0.0, 0.04), (0.86, 0.0, 1.32),
        length=0.78, width=0.44, thick=0.074, curl=0.15,
    )
    _big_curved_leaf(
        f"{prefix}_BaseLeaf_R", col, m["leaf_dk"],
        (0.03, 0.0, 0.04), (0.76, 0.0, -1.72),
        length=0.68, width=0.40, thick=0.070, curl=0.13,
    )


def build_daisy(col, m):
    """Cute chubby 8-petal creamy-white daisy with plump sunny-gold button center."""
    _stem_base("Daisy", col, m, 1.0, 0.042)
    add_sphere("FlowerCore", col, m["daisy_c"], (0, 0, 1.07), (0.24, 0.24, 0.14), u=28, v=18)
    for i in range(8):
        a = 2 * math.pi * i / 8
        _chubby_petal(
            f"Daisy_P_{i}", col, m["daisy_p"],
            (math.cos(a) * 0.13, math.sin(a) * 0.13, 1.01),
            (0.14 if i % 2 == 0 else 0.19, 0, a - math.pi * 0.5),
            length=0.47, width=0.33, thick=0.14, cup=0.09,
        )


def build_lavender(col, m):
    """Plump chubby berry-blossom lavender spire with vibrant pastel-purple & lilac buds."""
    _stem_base("Lav", col, m, 1.0, 0.040)
    add_sphere("FlowerCore", col, m["lav_1"], (0, 0, 1.12), (0.17, 0.17, 0.36), u=24, v=16)
    for i in range(18):
        t = i / 17.0
        a = i * 2.39996
        rad = 0.17 * (1.0 - 0.48 * t) + 0.045
        sz = 0.125 * (1.0 - 0.26 * t)
        add_sphere(
            f"Lav_B_{i}", col, m["lav_1"] if i % 2 == 0 else m["lav_2"],
            (math.cos(a) * rad, math.sin(a) * rad, 0.72 + t * 0.70),
            (sz, sz, sz * 1.18), u=18, v=14,
        )
    add_sphere("Lav_TopBud", col, m["lav_2"], (0, 0, 1.48), (0.11, 0.11, 0.13), u=18, v=14)


def build_poppy(col, m):
    """6 ultra-plump cupped vivid coral-red petals with dark cocoa button & golden pollen ring."""
    _stem_base("Poppy", col, m, 1.0, 0.044)
    add_sphere("FlowerCore", col, m["poppy_c"], (0, 0, 1.09), (0.21, 0.21, 0.14), u=28, v=18)
    for i in range(10):
        a = 2 * math.pi * i / 10
        add_sphere(f"Poppy_S_{i}", col, m["gold"], (math.cos(a) * 0.20, math.sin(a) * 0.20, 1.14), (0.046, 0.046, 0.046), u=14, v=10)
    for i in range(6):
        a = 2 * math.pi * i / 6
        _chubby_petal(
            f"Poppy_P_{i}", col, m["poppy_p"],
            (math.cos(a) * 0.08, math.sin(a) * 0.08, 1.00),
            (0.32 if i % 2 == 0 else 0.40, 0, a - math.pi * 0.5),
            length=0.52, width=0.46, thick=0.145, cup=0.12,
        )


def build_sunflower(col, m):
    """Sunny buttercup-yellow chubby rounded petals (inspired by reference) + rich cocoa seed disc."""
    _stem_base("Sun", col, m, 1.0, 0.056)
    add_sphere("FlowerCore", col, m["sun_c"], (0, 0, 1.07), (0.31, 0.31, 0.15), u=32, v=20)
    for i in range(12):
        a = 2 * math.pi * i / 12
        add_sphere(f"Sun_G_{i}", col, m["gold"], (math.cos(a) * 0.25, math.sin(a) * 0.25, 1.14), (0.048, 0.048, 0.040), u=14, v=10)
    for layer, (cnt, z, tilt, plen, pwid, pmat) in enumerate([
        (9, 1.02, 0.12, 0.50, 0.32, m["sun_p1"]),
        (9, 0.97, 0.22, 0.48, 0.30, m["sun_p2"]),
    ]):
        for i in range(cnt):
            a = 2 * math.pi * i / cnt + layer * (math.pi / cnt)
            _chubby_petal(
                f"Sun_P_{layer}_{i}", col, pmat,
                (math.cos(a) * 0.20, math.sin(a) * 0.20, z),
                (tilt, 0, a - math.pi * 0.5),
                length=plen, width=pwid, thick=0.14, cup=0.095,
            )


def build_rainbow(col, m):
    """2 lush cupped tiers of chubby candy-rainbow petals around a plump glowing gold button."""
    _stem_base("Rainbow", col, m, 1.0, 0.048)
    add_sphere("FlowerCore", col, m["gold"], (0, 0, 1.11), (0.25, 0.25, 0.17), u=28, v=18)
    for i in range(8):
        a = 2 * math.pi * i / 8
        _chubby_petal(
            f"RB_P1_{i}", col, m["rb_list"][i],
            (math.cos(a) * 0.14, math.sin(a) * 0.14, 1.01),
            (0.18, 0, a - math.pi * 0.5),
            length=0.52, width=0.34, thick=0.14, cup=0.10,
        )
        _chubby_petal(
            f"RB_P2_{i}", col, m["rb_list"][(i + 3) % 8],
            (math.cos(a + 0.39) * 0.11, math.sin(a + 0.39) * 0.11, 1.08),
            (0.46, 0, a + 0.39 - math.pi * 0.5),
            length=0.39, width=0.27, thick=0.12, cup=0.09,
        )


def build_magnet(col, m):
    """Chubby electric-cyan cupped petals around a glowing aqua orb + chunky red magnetic halo."""
    _stem_base("Mag", col, m, 1.0, 0.046)
    add_sphere("FlowerCore", col, m["mag_core"], (0, 0, 1.18), (0.24, 0.24, 0.22), u=28, v=18)
    add_torus("Mag_Ring", col, m["mag_red"], (0, 0, 1.17), (0.20, 0.08, 0), 0.48, 0.068, 36, 16)
    for i in range(6):
        a = 2 * math.pi * i / 6
        _chubby_petal(
            f"Mag_P_{i}", col, m["mag_bell"],
            (math.cos(a) * 0.11, math.sin(a) * 0.11, 1.04),
            (0.36, 0, a - math.pi * 0.5),
            length=0.47, width=0.36, thick=0.14, cup=0.11,
        )


def build_shield(col, m):
    """Plump rosy-pink & golden cupped double-blossom with golden crown ring."""
    _stem_base("Shield", col, m, 1.0, 0.048)
    add_sphere("FlowerCore", col, m["sh_gold"], (0, 0, 1.12), (0.25, 0.25, 0.18), u=28, v=18)
    add_torus("Shield_Crown", col, m["sh_gold"], (0, 0, 1.13), (0, 0, 0), 0.34, 0.056, 30, 14)
    for i in range(7):
        a = 2 * math.pi * i / 7
        _chubby_petal(
            f"Sh_Outer_{i}", col, m["sh_rose"],
            (math.cos(a) * 0.14, math.sin(a) * 0.14, 1.00),
            (0.24, 0, a - math.pi * 0.5),
            length=0.48, width=0.37, thick=0.14, cup=0.105,
        )
        _chubby_petal(
            f"Sh_Inner_{i}", col, m["sh_gold"] if i % 2 == 0 else m["sh_rose"],
            (math.cos(a + 0.45) * 0.09, math.sin(a + 0.45) * 0.09, 1.08),
            (0.56, 0, a + 0.45 - math.pi * 0.5),
            length=0.35, width=0.28, thick=0.115, cup=0.09,
        )


def build_carnivore(col, m):
    """Cute plump Super-Mario Piranha-Plant style Snaptrap Venus with animated jaws!"""
    _stem_base("Car", col, m, 0.92, 0.058)
    add_sphere("FlowerCore", col, m["car_core"], (0, 0, 1.06), (0.24, 0.24, 0.19), u=24, v=16)

    for side, sx in (("L", -1.0), ("R", 1.0)):
        jaw = bpy.data.objects.new(f"CarnivoreJaw_{side}", None)
        jaw.location = (0, 0, 0.94)
        col.objects.link(jaw)

        shell = add_sphere(f"Car_Shell_{side}", col, m["car_out"], (sx * 0.24, 0, 0.20), (0.21, 0.36, 0.30), rot=(0, -sx * 0.45, 0), u=26, v=18)
        inside = add_sphere(f"Car_In_{side}", col, m["car_in"], (sx * 0.16, 0, 0.22), (0.11, 0.28, 0.22), rot=(0, -sx * 0.45, 0), u=22, v=14)
        lip = add_tube(
            f"Car_Lip_{side}", col, m["car_lip"],
            [
                (sx * 0.28, -0.31, 0.31), (sx * 0.36, -0.15, 0.42), (sx * 0.37, 0.0, 0.47),
                (sx * 0.36, 0.15, 0.42), (sx * 0.28, 0.31, 0.31),
            ],
            [0.054, 0.064, 0.068, 0.064, 0.054], segs=16,
        )
        parts = [shell, inside, lip]
        for di, (dx, dy, dz, ds) in enumerate([(0.39, -0.14, 0.16, 0.078), (0.37, 0.16, 0.22, 0.070), (0.32, 0.0, 0.06, 0.060)]):
            parts.append(add_sphere(f"Car_Dot_{side}_{di}", col, m["car_dot"], (sx * dx, dy, dz), (ds, ds, ds), u=14, v=10))
        for ti, ty in enumerate((-0.20, -0.07, 0.07, 0.20)):
            parts.append(add_sphere(
                f"Car_Tooth_{side}_{ti}", col, m["car_dot"],
                (sx * 0.27, ty, 0.44 - abs(ty) * 0.26),
                (0.058, 0.044, 0.076), rot=(0, -sx * 0.72, 0), u=12, v=10,
            ))
        for p in parts:
            p.parent = jaw


def build_all(models_dir: str, preview_path: str = ""):
    _clear_scene_safely()
    mats = _make_mats()
    builders = {
        "daisy": build_daisy, "lavender": build_lavender, "poppy": build_poppy, "sunflower": build_sunflower,
        "rainbow": build_rainbow, "magnet": build_magnet, "shield": build_shield, "carnivore": build_carnivore,
    }
    root = bpy.context.scene.collection
    for kind, fn in builders.items():
        col = bpy.data.collections.new(f"Flower_{kind}")
        root.children.link(col)
        fn(col, mats)
        bpy.ops.object.select_all(action="DESELECT")
        for o in col.objects:
            o.select_set(True)
        out = os.path.join(models_dir, f"flower_{kind}.glb")
        bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_yup=True)
        print(f"BUILT smooth flower {kind}: {round(os.path.getsize(out)/1024, 1)} KB")

    if preview_path:
        studio_col = bpy.data.collections.new("Studio")
        root.children.link(studio_col)
        for idx, kind in enumerate(builders.keys()):
            col = bpy.data.collections.get(f"Flower_{kind}")
            col_x = (idx % 4 - 1.5) * 1.45
            col_z = 0.0 if idx < 4 else -1.55
            for o in col.objects:
                if o.parent is None:
                    o.location.x += col_x
                    o.location.z += col_z
        import studio
        cam = studio.setup_studio(studio_col)
        target = Vector((0, 0, 0.05))
        cam.location = Vector((0, -7.2, 3.6))
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc = bpy.context.scene
        sc.render.resolution_x, sc.render.resolution_y = 960, 560
        sc.render.filepath = preview_path
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    repo = os.path.dirname(SCRIPT_DIR)
    models_dir = os.path.join(repo, "public", "assets", "models")
    prev = ""
    if "--preview-dir" in sys.argv:
        pdir = sys.argv[sys.argv.index("--preview-dir") + 1]
        os.makedirs(pdir, exist_ok=True)
        prev = os.path.join(pdir, "preview_flowers.png")
    build_all(models_dir, prev)
