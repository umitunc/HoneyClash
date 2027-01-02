"""All 8 silky-smooth pillowy Super-Mario-style 3D flowers (Blender 5.3)."""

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
    return {
        "stem": make_mat("Flw_Stem", "#49A82E", rough=0.62, sheen=0.14),
        "leaf": make_mat("Flw_Leaf", "#6ED63A", rough=0.58, sheen=0.18),
        "leaf_dk": make_mat("Flw_LeafDk", "#429826", rough=0.62, sheen=0.14),
        "daisy_p": make_mat("Flw_DaisyP", "#FFFDF6", rough=0.38, coat=0.35),
        "daisy_c": make_mat("Flw_DaisyC", "#FFC414", rough=0.34, coat=0.4, em_c="#FFA600", em_s=0.16),
        "lav_1": make_mat("Flw_Lav1", "#9368F8", rough=0.40, coat=0.28, em_c="#7C3AED", em_s=0.12),
        "lav_2": make_mat("Flw_Lav2", "#C7AEFF", rough=0.38, coat=0.28, em_c="#A78BFA", em_s=0.10),
        "poppy_p": make_mat("Flw_PoppyP", "#FF3D5A", rough=0.28, coat=0.55, em_c="#E11D48", em_s=0.08),
        "poppy_c": make_mat("Flw_PoppyC", "#2A150D", rough=0.60),
        "sun_p1": make_mat("Flw_SunP1", "#FFD414", rough=0.30, coat=0.45, em_c="#FFA800", em_s=0.18),
        "sun_p2": make_mat("Flw_SunP2", "#FFA00A", rough=0.32, coat=0.40, em_c="#FF8200", em_s=0.14),
        "sun_c": make_mat("Flw_SunC", "#592B10", rough=0.58),
        "gold": make_mat("Flw_Gold", "#FFE033", rough=0.16, coat=0.85, em_c="#FFC300", em_s=0.38),
        "rb_list": [
            make_mat(f"Flw_RB_{i}", c, rough=0.26, coat=0.62, em_c=c, em_s=0.18)
            for i, c in enumerate(["#FF6B9D", "#FFA057", "#FFE14D", "#6EE77B", "#4DD9FF", "#9B7DFF", "#FF7CE8", "#5CF2D6"])
        ],
        "mag_bell": make_mat("Flw_MagBell", "#1FC8FF", rough=0.22, coat=0.75, em_c="#0EA5E9", em_s=0.24),
        "mag_core": make_mat("Flw_MagCore", "#96F7FF", rough=0.12, coat=0.9, em_c="#22D3EE", em_s=0.50),
        "mag_red": make_mat("Flw_MagRed", "#FF4E6B", rough=0.22, coat=0.70),
        "sh_rose": make_mat("Flw_ShRose", "#FF7AB8", rough=0.26, coat=0.65, em_c="#EC4899", em_s=0.15),
        "sh_gold": make_mat("Flw_ShGold", "#FFD13B", rough=0.18, metal=0.22, coat=0.85, em_c="#FFB703", em_s=0.28),
        "car_out": make_mat("Flw_CarOut", "#7E2EE0", rough=0.34, coat=0.65, em_c="#6D28D9", em_s=0.08),
        "car_in": make_mat("Flw_CarIn", "#FF3D77", rough=0.28, coat=0.65, em_c="#E11D48", em_s=0.16),
        "car_lip": make_mat("Flw_CarLip", "#8CE62B", rough=0.30, coat=0.58),
        "car_dot": make_mat("Flw_CarDot", "#FFFDF4", rough=0.28, coat=0.55),
        "car_core": make_mat("Flw_CarCore", "#FFB703", rough=0.16, coat=0.9, em_c="#FF9F00", em_s=0.45),
    }


def _smooth_petal(name, col, mat, loc, rot, length=0.48, width=0.23, thick=0.085, cup=0.055):
    """Plump pillowy rounded molded Nintendo-style petal (100% smooth normals!)."""
    bm = bmesh.new()
    u_steps, ring_segs = 12, 12
    rings = []
    for i in range(u_steps + 1):
        u = i / u_steps
        prof = math.sin(math.pow(max(0.0, min(1.0, u)), 0.62) * math.pi)
        w = max(0.008, width * 0.5 * (0.14 + 0.86 * prof))
        h = max(0.006, thick * 0.5 * (0.20 + 0.80 * prof))
        y_pos = u * length
        z_curve = cup * math.sin(u * math.pi) - 0.03 * (u ** 2)
        ring = []
        for s in range(ring_segs):
            th = (2 * math.pi * s) / ring_segs
            x = math.cos(th) * w
            z = z_curve + math.sin(th) * h + cup * 0.35 * (math.cos(th) ** 2) * prof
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


def _stem_base(prefix, col, m, height=1.0, r=0.056):
    for i in range(4):
        a = (2 * math.pi * i) / 4 + 0.35
        _smooth_petal(f"{prefix}_BaseLeaf_{i}", col, m["leaf"] if i % 2 == 0 else m["leaf_dk"],
                      (0, 0, 0.04), (0.18, 0, a), length=0.40, width=0.25, thick=0.075, cup=0.035)
    add_tube(f"{prefix}_Stem", col, m["stem"],
             [(0, 0, 0), (0.04, 0.02, height * 0.42), (-0.01, -0.02, height * 0.78), (0, 0, height)],
             [r * 1.32, r, r * 0.92, r * 0.85], segs=16)
    _smooth_petal(f"{prefix}_MidLeaf_0", col, m["leaf"], (0, 0, height * 0.40), (0.42, 0, 0.6), 0.39, 0.22, 0.068, 0.04)
    _smooth_petal(f"{prefix}_MidLeaf_1", col, m["leaf_dk"], (0, 0, height * 0.56), (0.38, 0, 3.7), 0.35, 0.20, 0.065, 0.04)


def build_daisy(col, m):
    _stem_base("Daisy", col, m, 1.0, 0.05)
    add_sphere("FlowerCore", col, m["daisy_c"], (0, 0, 1.05), (0.25, 0.25, 0.16), u=28, v=18)
    for i in range(10):
        a = 2 * math.pi * i / 10
        _smooth_petal(f"Daisy_P_{i}", col, m["daisy_p"], (math.cos(a) * 0.14, math.sin(a) * 0.14, 1.02),
                      (0.14 if i % 2 == 0 else 0.22, 0, a - math.pi * 0.5), 0.48, 0.23, 0.085, 0.045)


def build_lavender(col, m):
    _stem_base("Lav", col, m, 1.0, 0.048)
    add_sphere("FlowerCore", col, m["lav_1"], (0, 0, 1.12), (0.16, 0.16, 0.34), u=22, v=16)
    for i in range(16):
        t = i / 15.0
        a = i * 2.39996
        r = 0.16 * (1 - 0.46 * t) + 0.04
        add_sphere(f"Lav_B_{i}", col, m["lav_1"] if i % 2 == 0 else m["lav_2"],
                   (math.cos(a) * r, math.sin(a) * r, 0.72 + t * 0.68),
                   (0.105 * (1 - 0.24 * t), 0.105 * (1 - 0.24 * t), 0.135 * (1 - 0.2 * t)), u=16, v=12)


def build_poppy(col, m):
    _stem_base("Poppy", col, m, 1.0, 0.054)
    add_sphere("FlowerCore", col, m["poppy_c"], (0, 0, 1.08), (0.20, 0.20, 0.15), u=26, v=18)
    for i in range(10):
        a = 2 * math.pi * i / 10
        add_sphere(f"Poppy_S_{i}", col, m["gold"], (math.cos(a) * 0.19, math.sin(a) * 0.19, 1.13), (0.042, 0.042, 0.042), u=12, v=8)
    for i in range(6):
        a = 2 * math.pi * i / 6
        _smooth_petal(f"Poppy_P_{i}", col, m["poppy_p"], (math.cos(a) * 0.09, math.sin(a) * 0.09, 1.00),
                      (0.45 if i % 2 == 0 else 0.54, 0, a - math.pi * 0.5), 0.54, 0.45, 0.09, 0.10)


def build_sunflower(col, m):
    _stem_base("Sun", col, m, 1.0, 0.072)
    add_sphere("FlowerCore", col, m["sun_c"], (0, 0, 1.05), (0.37, 0.37, 0.16), u=32, v=20)
    for i in range(12):
        a = 2 * math.pi * i / 12
        add_sphere(f"Sun_G_{i}", col, m["gold"], (math.cos(a) * 0.29, math.sin(a) * 0.29, 1.13), (0.052, 0.052, 0.042), u=14, v=10)
    for layer, (cnt, z, tilt, plen, pmat) in enumerate([(12, 1.02, 0.10, 0.54, m["sun_p1"]), (10, 0.99, 0.24, 0.50, m["sun_p2"])]):
        for i in range(cnt):
            a = 2 * math.pi * i / cnt + layer * 0.26
            _smooth_petal(f"Sun_P_{layer}_{i}", col, pmat, (math.cos(a) * 0.24, math.sin(a) * 0.24, z),
                          (tilt, 0, a - math.pi * 0.5), plen, 0.23, 0.088, 0.05)


def build_rainbow(col, m):
    _stem_base("Rainbow", col, m, 1.0, 0.062)
    add_sphere("FlowerCore", col, m["gold"], (0, 0, 1.10), (0.27, 0.27, 0.20), u=28, v=18)
    for i in range(8):
        a = 2 * math.pi * i / 8
        _smooth_petal(f"RB_P1_{i}", col, m["rb_list"][i], (math.cos(a) * 0.16, math.sin(a) * 0.16, 1.02),
                      (0.24, 0, a - math.pi * 0.5), 0.56, 0.30, 0.09, 0.075)
        _smooth_petal(f"RB_P2_{i}", col, m["rb_list"][(i + 3) % 8], (math.cos(a + 0.39) * 0.14, math.sin(a + 0.39) * 0.14, 1.08),
                      (0.56, 0, a + 0.39 - math.pi * 0.5), 0.42, 0.24, 0.08, 0.065)


def build_magnet(col, m):
    _stem_base("Mag", col, m, 1.0, 0.058)
    add_sphere("FlowerCore", col, m["mag_core"], (0, 0, 1.18), (0.24, 0.24, 0.24), u=26, v=18)
    add_torus("Mag_Ring", col, m["mag_red"], (0, 0, 1.16), (0.18, 0.08, 0), 0.48, 0.068, 36, 16)
    for i in range(6):
        a = 2 * math.pi * i / 6
        _smooth_petal(f"Mag_P_{i}", col, m["mag_bell"], (math.cos(a) * 0.12, math.sin(a) * 0.12, 1.05),
                      (0.46, 0, a - math.pi * 0.5), 0.49, 0.32, 0.088, 0.085)


def build_shield(col, m):
    _stem_base("Shield", col, m, 1.0, 0.060)
    add_sphere("FlowerCore", col, m["sh_gold"], (0, 0, 1.12), (0.26, 0.26, 0.21), u=26, v=18)
    add_torus("Shield_Crown", col, m["sh_gold"], (0, 0, 1.12), (0, 0, 0), 0.34, 0.058, 30, 14)
    for i in range(7):
        a = 2 * math.pi * i / 7
        _smooth_petal(f"Sh_Outer_{i}", col, m["sh_rose"], (math.cos(a) * 0.16, math.sin(a) * 0.16, 1.00),
                      (0.32, 0, a - math.pi * 0.5), 0.49, 0.36, 0.09, 0.095)
        _smooth_petal(f"Sh_Inner_{i}", col, m["sh_gold"] if i % 2 == 0 else m["sh_rose"],
                      (math.cos(a + 0.45) * 0.10, math.sin(a + 0.45) * 0.10, 1.09),
                      (0.66, 0, a + 0.45 - math.pi * 0.5), 0.35, 0.27, 0.078, 0.085)


def build_carnivore(col, m):
    """Cute smooth Super-Mario Piranha-Plant style Snaptrap Venus with animated jaws!"""
    _stem_base("Car", col, m, 0.92, 0.072)
    add_sphere("FlowerCore", col, m["car_core"], (0, 0, 1.06), (0.24, 0.24, 0.19), u=24, v=16)

    for side, sx in (("L", -1.0), ("R", 1.0)):
        jaw = bpy.data.objects.new(f"CarnivoreJaw_{side}", None)
        jaw.location = (0, 0, 0.94)
        col.objects.link(jaw)

        shell = add_sphere(f"Car_Shell_{side}", col, m["car_out"], (sx * 0.24, 0, 0.20), (0.20, 0.35, 0.29), rot=(0, -sx * 0.45, 0), u=26, v=18)
        inside = add_sphere(f"Car_In_{side}", col, m["car_in"], (sx * 0.16, 0, 0.22), (0.11, 0.28, 0.22), rot=(0, -sx * 0.45, 0), u=22, v=14)
        lip = add_tube(f"Car_Lip_{side}", col, m["car_lip"],
                       [(sx * 0.28, -0.31, 0.31), (sx * 0.36, -0.15, 0.42), (sx * 0.37, 0.0, 0.47),
                        (sx * 0.36, 0.15, 0.42), (sx * 0.28, 0.31, 0.31)],
                       [0.052, 0.062, 0.066, 0.062, 0.052], segs=16)
        parts = [shell, inside, lip]
        # Cute plump white polka-dots like a Nintendo Piranha Plant!
        for di, (dx, dy, dz, ds) in enumerate([(0.39, -0.14, 0.16, 0.075), (0.37, 0.16, 0.22, 0.068), (0.32, 0.0, 0.06, 0.058)]):
            parts.append(add_sphere(f"Car_Dot_{side}_{di}", col, m["car_dot"], (sx * dx, dy, dz), (ds, ds, ds), u=14, v=10))
        # Cute smooth rounded cartoon teeth
        for ti, ty in enumerate((-0.20, -0.07, 0.07, 0.20)):
            parts.append(add_sphere(f"Car_Tooth_{side}_{ti}", col, m["car_dot"],
                                    (sx * 0.27, ty, 0.44 - abs(ty) * 0.26),
                                    (0.058, 0.044, 0.076), rot=(0, -sx * 0.72, 0), u=12, v=10))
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
        for o in col.objects: o.select_set(True)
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
