"""Build all 8 cute chunky low-poly flowers (4 classic + 4 bonus/challenge) in Blender 5.3.

Classic:   daisy, lavender, poppy, sunflower
Bonus:     rainbow (Speed), magnet (Pull), shield (Royal Jelly Rose), carnivore (Snaptrap Venus)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from cute_bee_parts import make_mat, add_ico, add_tube, add_cyl, add_torus
from build_all import _clear_scene_safely


def _make_mats() -> dict:
    return {
        "stem": make_mat("Flw_Stem", "#47992D", rough=0.78),
        "leaf": make_mat("Flw_Leaf", "#65CC38", rough=0.74),
        "leaf_dk": make_mat("Flw_LeafDk", "#3D8F25", rough=0.80),
        "daisy_p": make_mat("Flw_DaisyP", "#FFFDF4", rough=0.52),
        "daisy_c": make_mat("Flw_DaisyC", "#FFC414", rough=0.45, em_c="#FFA600", em_s=0.18),
        "lav_1": make_mat("Flw_Lav1", "#9368F8", rough=0.52, em_c="#7C3AED", em_s=0.14),
        "lav_2": make_mat("Flw_Lav2", "#C4A8FF", rough=0.50, em_c="#A78BFA", em_s=0.12),
        "poppy_p": make_mat("Flw_PoppyP", "#FF3D5A", rough=0.42, coat=0.25, em_c="#E11D48", em_s=0.10),
        "poppy_c": make_mat("Flw_PoppyC", "#2A150D", rough=0.75),
        "sun_p1": make_mat("Flw_SunP1", "#FFD212", rough=0.42, em_c="#FFA800", em_s=0.22),
        "sun_p2": make_mat("Flw_SunP2", "#FF9E08", rough=0.44, em_c="#FF8200", em_s=0.18),
        "sun_c": make_mat("Flw_SunC", "#592B10", rough=0.72),
        "gold": make_mat("Flw_Gold", "#FFE033", rough=0.25, coat=0.7, em_c="#FFC300", em_s=0.42),
        "rb_list": [
            make_mat(f"Flw_RB_{i}", c, rough=0.35, coat=0.45, em_c=c, em_s=0.22)
            for i, c in enumerate(["#FF6B9D", "#FFA057", "#FFE14D", "#6EE77B", "#4DD9FF", "#9B7DFF", "#FF7CE8", "#5CF2D6"])
        ],
        "mag_bell": make_mat("Flw_MagBell", "#1FC8FF", rough=0.30, coat=0.6, em_c="#0EA5E9", em_s=0.28),
        "mag_core": make_mat("Flw_MagCore", "#88F5FF", rough=0.18, em_c="#22D3EE", em_s=0.55),
        "mag_red": make_mat("Flw_MagRed", "#FF4E6B", rough=0.35, coat=0.4),
        "sh_rose": make_mat("Flw_ShRose", "#FF7AB8", rough=0.36, coat=0.5, em_c="#EC4899", em_s=0.18),
        "sh_gold": make_mat("Flw_ShGold", "#FFD13B", rough=0.26, metal=0.25, coat=0.7, em_c="#FFB703", em_s=0.32),
        "car_out": make_mat("Flw_CarOut", "#7A28D4", rough=0.54, em_c="#6D28D9", em_s=0.10),
        "car_in": make_mat("Flw_CarIn", "#FF3D77", rough=0.42, coat=0.4, em_c="#E11D48", em_s=0.20),
        "car_lip": make_mat("Flw_CarLip", "#8EE62B", rough=0.50),
        "car_tooth": make_mat("Flw_CarTooth", "#FFFCEE", rough=0.30),
        "car_core": make_mat("Flw_CarCore", "#FFB703", rough=0.22, coat=0.8, em_c="#FF9F00", em_s=0.50),
    }


def _petal(name, col, mat, loc, rot, length=0.45, width=0.20, thick=0.055, cup=0.05):
    """Chunky toy-box faceted cupped low-poly petal."""
    bm = bmesh.new()
    u_steps, v_steps = 4, 2
    top, bot = [], []
    for i in range(u_steps + 1):
        u = i / u_steps
        prof = math.sin(math.pow(u, 0.65) * math.pi)
        hw = width * 0.5 * (0.20 + 0.80 * prof)
        zc = cup * math.sin(u * math.pi) - 0.03 * (u ** 2)
        rt, rb = [], []
        for j in range(v_steps + 1):
            v = (j / v_steps) * 2 - 1
            z = zc + cup * 0.4 * (v * v) * prof
            rt.append(bm.verts.new((v * hw, u * length, z + thick * 0.5 * prof)))
            rb.append(bm.verts.new((v * hw, u * length, z - thick * 0.5 * prof)))
        top.append(rt)
        bot.append(rb)
    for i in range(u_steps):
        for j in range(v_steps):
            bm.faces.new((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]))
            bm.faces.new((bot[i][j + 1], bot[i + 1][j + 1], bot[i + 1][j], bot[i][j]))
    for i in range(u_steps):
        bm.faces.new((top[i][0], bot[i][0], bot[i + 1][0], top[i + 1][0]))
        bm.faces.new((top[i + 1][-1], bot[i + 1][-1], bot[i][-1], top[i][-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = False
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = loc, rot
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def _stem_base(prefix, col, m, height=1.0, r=0.055):
    # Grounded low-poly leaf rosette at z=0 so flowers look planted in the meadow!
    for i in range(4):
        a = (2 * math.pi * i) / 4 + 0.35
        _petal(f"{prefix}_BaseLeaf_{i}", col, m["leaf"] if i % 2 == 0 else m["leaf_dk"],
               (0, 0, 0.04), (0.18, 0, a), length=0.38, width=0.22, thick=0.05, cup=0.03)
    add_tube(f"{prefix}_Stem", col, m["stem"],
             [(0, 0, 0), (0.04, 0.02, height * 0.42), (-0.01, -0.02, height * 0.78), (0, 0, height)],
             [r * 1.35, r, r * 0.92, r * 0.85], segs=7)
    _petal(f"{prefix}_MidLeaf_0", col, m["leaf"], (0, 0, height * 0.40), (0.42, 0, 0.6), 0.38, 0.20, 0.045, 0.04)
    _petal(f"{prefix}_MidLeaf_1", col, m["leaf_dk"], (0, 0, height * 0.56), (0.38, 0, 3.7), 0.34, 0.18, 0.045, 0.04)


def build_daisy(col, m):
    _stem_base("Daisy", col, m, 1.0, 0.05)
    add_ico("FlowerCore", col, m["daisy_c"], (0, 0, 1.05), (0.24, 0.24, 0.15), subdiv=1)
    for i in range(10):
        a = 2 * math.pi * i / 10
        _petal(f"Daisy_P_{i}", col, m["daisy_p"], (math.cos(a) * 0.14, math.sin(a) * 0.14, 1.02),
               (0.14 if i % 2 == 0 else 0.24, 0, a - math.pi * 0.5), 0.46, 0.21, 0.055, 0.04)


def build_lavender(col, m):
    _stem_base("Lav", col, m, 1.0, 0.048)
    add_ico("FlowerCore", col, m["lav_1"], (0, 0, 1.12), (0.16, 0.16, 0.34), subdiv=1)
    for i in range(14):
        t = i / 13.0
        a = i * 2.39996
        r = 0.16 * (1 - 0.48 * t) + 0.04
        add_ico(f"Lav_B_{i}", col, m["lav_1"] if i % 2 == 0 else m["lav_2"],
                (math.cos(a) * r, math.sin(a) * r, 0.72 + t * 0.68),
                (0.105 * (1 - 0.25 * t), 0.105 * (1 - 0.25 * t), 0.135 * (1 - 0.2 * t)), subdiv=1)


def build_poppy(col, m):
    _stem_base("Poppy", col, m, 1.0, 0.054)
    add_ico("FlowerCore", col, m["poppy_c"], (0, 0, 1.08), (0.20, 0.20, 0.15), subdiv=1)
    for i in range(8):
        a = 2 * math.pi * i / 8
        add_ico(f"Poppy_S_{i}", col, m["gold"], (math.cos(a) * 0.19, math.sin(a) * 0.19, 1.13), (0.042, 0.042, 0.042), subdiv=1)
    for i in range(6):
        a = 2 * math.pi * i / 6
        _petal(f"Poppy_P_{i}", col, m["poppy_p"], (math.cos(a) * 0.09, math.sin(a) * 0.09, 1.00),
               (0.45 if i % 2 == 0 else 0.56, 0, a - math.pi * 0.5), 0.54, 0.44, 0.06, 0.09)


def build_sunflower(col, m):
    _stem_base("Sun", col, m, 1.0, 0.072)
    add_ico("FlowerCore", col, m["sun_c"], (0, 0, 1.05), (0.36, 0.36, 0.15), subdiv=2)
    for i in range(10):
        a = 2 * math.pi * i / 10
        add_ico(f"Sun_G_{i}", col, m["gold"], (math.cos(a) * 0.29, math.sin(a) * 0.29, 1.12), (0.05, 0.05, 0.04), subdiv=1)
    for layer, (cnt, z, tilt, plen, pmat) in enumerate([(10, 1.02, 0.10, 0.54, m["sun_p1"]), (8, 0.99, 0.24, 0.50, m["sun_p2"])]):
        for i in range(cnt):
            a = 2 * math.pi * i / cnt + layer * 0.31
            _petal(f"Sun_P_{layer}_{i}", col, pmat, (math.cos(a) * 0.24, math.sin(a) * 0.24, z),
                   (tilt, 0, a - math.pi * 0.5), plen, 0.22, 0.06, 0.05)


def build_rainbow(col, m):
    """Rainbow Nectar Lotus (grants Speed Sugar Rush buff!)."""
    _stem_base("Rainbow", col, m, 1.0, 0.062)
    add_ico("FlowerCore", col, m["gold"], (0, 0, 1.10), (0.26, 0.26, 0.19), subdiv=1)
    for i in range(8):
        a = 2 * math.pi * i / 8
        _petal(f"RB_P1_{i}", col, m["rb_list"][i], (math.cos(a) * 0.16, math.sin(a) * 0.16, 1.02),
               (0.24, 0, a - math.pi * 0.5), 0.56, 0.28, 0.065, 0.07)
        _petal(f"RB_P2_{i}", col, m["rb_list"][(i + 3) % 8], (math.cos(a + 0.39) * 0.14, math.sin(a + 0.39) * 0.14, 1.08),
               (0.58, 0, a + 0.39 - math.pi * 0.5), 0.42, 0.22, 0.055, 0.06)


def build_magnet(col, m):
    """Magnet Bluebell (grants magnetic pull radius buff!)."""
    _stem_base("Mag", col, m, 1.0, 0.058)
    add_ico("FlowerCore", col, m["mag_core"], (0, 0, 1.18), (0.24, 0.24, 0.24), subdiv=1)
    add_torus("Mag_Ring", col, m["mag_red"], (0, 0, 1.16), (0.18, 0.08, 0), 0.46, 0.065, 14, 6)
    for i in range(6):
        a = 2 * math.pi * i / 6
        _petal(f"Mag_P_{i}", col, m["mag_bell"], (math.cos(a) * 0.12, math.sin(a) * 0.12, 1.05),
               (0.46, 0, a - math.pi * 0.5), 0.48, 0.30, 0.06, 0.08)


def build_shield(col, m):
    """Royal Jelly Rose (heals +40 HP & grants Royal Shield bubble!)."""
    _stem_base("Shield", col, m, 1.0, 0.060)
    add_ico("FlowerCore", col, m["sh_gold"], (0, 0, 1.12), (0.25, 0.25, 0.20), subdiv=1)
    add_torus("Shield_Crown", col, m["sh_gold"], (0, 0, 1.12), (0, 0, 0), 0.34, 0.055, 6, 6)
    for i in range(7):
        a = 2 * math.pi * i / 7
        _petal(f"Sh_Outer_{i}", col, m["sh_rose"], (math.cos(a) * 0.16, math.sin(a) * 0.16, 1.00),
               (0.32, 0, a - math.pi * 0.5), 0.48, 0.34, 0.065, 0.09)
        _petal(f"Sh_Inner_{i}", col, m["sh_gold"] if i % 2 == 0 else m["sh_rose"],
               (math.cos(a + 0.45) * 0.10, math.sin(a + 0.45) * 0.10, 1.09),
               (0.68, 0, a + 0.45 - math.pi * 0.5), 0.34, 0.26, 0.055, 0.08)


def build_carnivore(col, m):
    """Playful Snaptrap Venus Flower with animatable CarnivoreJaw_L & CarnivoreJaw_R!"""
    _stem_base("Car", col, m, 0.92, 0.072)
    add_ico("FlowerCore", col, m["car_core"], (0, 0, 1.06), (0.24, 0.24, 0.18), subdiv=1)

    for side, sx in (("L", -1.0), ("R", 1.0)):
        jaw = bpy.data.objects.new(f"CarnivoreJaw_{side}", None)
        jaw.location = (0, 0, 0.94)
        col.objects.link(jaw)

        shell = add_ico(f"Car_Shell_{side}", col, m["car_out"], (sx * 0.24, 0, 0.20), (0.19, 0.34, 0.28), rot=(0, -sx * 0.45, 0), subdiv=1)
        inside = add_ico(f"Car_In_{side}", col, m["car_in"], (sx * 0.16, 0, 0.22), (0.10, 0.28, 0.22), rot=(0, -sx * 0.45, 0), subdiv=1)
        lip = add_tube(f"Car_Lip_{side}", col, m["car_lip"],
                       [(sx * 0.28, -0.30, 0.32), (sx * 0.34, 0.0, 0.46), (sx * 0.28, 0.30, 0.32)],
                       [0.045, 0.055, 0.045], segs=6)
        parts = [shell, inside, lip]
        for ti, ty in enumerate((-0.20, -0.07, 0.07, 0.20)):
            parts.append(add_cyl(f"Car_Tooth_{side}_{ti}", col, m["car_tooth"],
                                 (sx * 0.26, ty, 0.44 - abs(ty) * 0.28),
                                 (0, -sx * 0.72, 0), r1=0.045, r2=0.006, depth=0.14, segs=5))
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
        print(f"BUILT flower {kind}: {round(os.path.getsize(out)/1024, 1)} KB")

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
