"""Stylized Low-Poly Honey Badger (Bal Porsuğu) for HoneyClash — upright climbing pose facing -Y."""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from materials import _new_mat, _set_input, _hex_rgba
from mesh_utils import link_obj, assign_mat
from build_all import _clear_scene_safely


def _set_flat(obj: bpy.types.Object):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = False


def _add_ico(name, col, mat, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), subdiv=2) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.scale = scale
    obj.rotation_euler = rot
    assign_mat(obj, mat)
    _set_flat(obj)
    link_obj(obj, col)
    return obj


def _add_cone(name, col, mat, loc=(0, 0, 0), rot=(0, 0, 0), r1=0.1, r2=0.02, depth=0.25, segs=7) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    assign_mat(obj, mat)
    _set_flat(obj)
    link_obj(obj, col)
    return obj


def build_honey_badger():
    _clear_scene_safely()
    root_col = bpy.context.scene.collection
    col = bpy.data.collections.new("HoneyBadger")
    studio_col = bpy.data.collections.new("Studio")
    root_col.children.link(col)
    root_col.children.link(studio_col)

    def mat(name, hex_c, rough=0.82, coat=0.0):
        m, _nt, bsdf = _new_mat(name)
        _set_input(bsdf, "Base Color", _hex_rgba(hex_c))
        _set_input(bsdf, "Roughness", rough)
        if coat > 0:
            _set_input(bsdf, "Coat Weight", coat)
        return m

    m_black = mat("Mat_Badger_Black", "#1D1E24", 0.86)
    m_charcoal = mat("Mat_Badger_Charcoal", "#2E3038", 0.84)
    m_white = mat("Mat_Badger_Mantle", "#ECEAE2", 0.88)
    m_silver = mat("Mat_Badger_Silver", "#D0CEC6", 0.88)
    m_nose = mat("Mat_Badger_Nose", "#101014", 0.22, coat=0.7)
    m_eye = mat("Mat_Badger_Eye", "#FFB418", 0.16, coat=0.8)
    m_pupil = mat("Mat_Badger_Pupil", "#0B0B0E", 0.10, coat=0.9)
    m_claw = mat("Mat_Badger_Claw", "#E8DFC4", 0.38)
    m_mouth = mat("Mat_Badger_Mouth", "#3A1014", 0.60)
    m_fang = mat("Mat_Badger_Fang", "#FAF8F2", 0.20)

    # Centered vertically around Z=0 to match RaiderMeshFactory body pivot!
    # 1. Plump Muscular Black Badger Torso + Broad Shoulders
    _add_ico("Badger_Torso", col, m_black, loc=(0.0, 0.0, 0.02), scale=(0.48, 0.42, 0.62), subdiv=2)
    _add_ico("Badger_Belly", col, m_charcoal, loc=(0.0, -0.14, -0.04), scale=(0.38, 0.32, 0.48), subdiv=2)

    # 2. Iconic Broad White-Silver Dorsal Mantle (running from crown down full back!)
    _add_ico("Badger_BackMantle", col, m_white, loc=(0.0, 0.18, 0.12), scale=(0.44, 0.32, 0.56), subdiv=2)
    _add_ico("Badger_ShoulderMantle", col, m_white, loc=(0.0, 0.14, 0.48), scale=(0.42, 0.30, 0.26), subdiv=2)
    _add_ico("Badger_RumpMantle", col, m_silver, loc=(0.0, 0.22, -0.32), scale=(0.36, 0.28, 0.30), subdiv=2)

    # 3. Expressive Badger Head (facing -Y!) with White Crown Cap & Black Mask Face!
    _add_ico("Badger_Head", col, m_black, loc=(0.0, -0.12, 0.80), scale=(0.40, 0.42, 0.34), subdiv=2)
    # Iconic flat silver-white badger forehead/crown stripe!
    _add_ico("Badger_CrownWhite", col, m_white, loc=(0.0, -0.04, 0.96), scale=(0.36, 0.38, 0.22), rot=(0.18, 0.0, 0.0), subdiv=2)
    # Pointed muscular snout + glossy black nose
    _add_ico("Badger_Snout", col, m_charcoal, loc=(0.0, -0.46, 0.72), scale=(0.21, 0.24, 0.16), rot=(0.12, 0.0, 0.0), subdiv=2)
    _add_ico("Badger_Nose", col, m_nose, loc=(0.0, -0.68, 0.74), scale=(0.10, 0.08, 0.075), subdiv=1)

    # Cute small rounded black badger ears on sides of head
    for side, sx in (("R", -1.0), ("L", 1.0)):
        _add_ico(f"Badger_Ear_{side}", col, m_black, loc=(sx * 0.36, -0.06, 0.96), scale=(0.10, 0.08, 0.11), subdiv=1)

        # Fierce glowing amber eyes + angry slanted white-edged eyebrows!
        _add_ico(f"Badger_Eye_{side}", col, m_eye, loc=(sx * 0.17, -0.46, 0.84), scale=(0.075, 0.045, 0.075), subdiv=1)
        _add_ico(f"Badger_Pupil_{side}", col, m_pupil, loc=(sx * 0.17, -0.50, 0.84), scale=(0.038, 0.025, 0.042), subdiv=1)
        _add_ico(
            f"Badger_Brow_{side}", col, m_white,
            loc=(sx * 0.17, -0.44, 0.92), scale=(0.11, 0.055, 0.035), rot=(0.0, sx * 0.35, -sx * 0.2), subdiv=1,
        )

    # Snarling mouth + 2 cute fierce white fangs!
    _add_ico("Badger_Mouth", col, m_mouth, loc=(0.0, -0.52, 0.62), scale=(0.15, 0.10, 0.055), subdiv=1)
    for side, sx in (("R", -1.0), ("L", 1.0)):
        _add_cone(f"Badger_Fang_{side}", col, m_fang, loc=(sx * 0.075, -0.58, 0.62), rot=(math.pi, 0.0, 0.0), r1=0.028, r2=0.004, depth=0.09, segs=5)

    # 4. Bushy Badger Tail (sticking out behind rump +Y)
    _add_cone("Badger_TailBase", col, m_black, loc=(0.0, 0.56, -0.36), rot=(1.25, 0.0, 0.0), r1=0.16, r2=0.09, depth=0.52, segs=7)
    _add_ico("Badger_TailStripe", col, m_white, loc=(0.0, 0.54, -0.26), scale=(0.12, 0.24, 0.09), rot=(-0.35, 0.0, 0.0), subdiv=1)

    # 5. Muscular Climbing Left Gripping Arm (-X) + Hind Legs + Long Ivory Digging Claws!
    _add_cone("Badger_Arm_Grip", col, m_black, loc=(-0.50, -0.20, 0.28), rot=(1.05, 0.0, -0.38), r1=0.15, r2=0.12, depth=0.55, segs=7)
    _add_ico("Badger_Paw_Grip", col, m_charcoal, loc=(-0.58, -0.44, 0.42), scale=(0.14, 0.16, 0.11), subdiv=1)
    for c_i in range(3):
        _add_cone(
            f"Badger_GripClaw_{c_i}", col, m_claw,
            loc=(-0.52 - c_i * 0.055, -0.58, 0.41), rot=(-1.45, 0.0, 0.0), r1=0.024, r2=0.004, depth=0.14, segs=5,
        )

    # Right shoulder stub (connects seamlessly to RaiderMeshFactory's dynamic reaching paw!)
    _add_ico("Badger_Shoulder_R", col, m_black, loc=(0.44, -0.10, 0.36), scale=(0.18, 0.18, 0.18), subdiv=1)

    # Hind Legs + Clawed Paws
    for side, sx in (("R", -1.0), ("L", 1.0)):
        _add_cone(f"Badger_Leg_{side}", col, m_black, loc=(sx * 0.26, -0.04, -0.62), rot=(0.12, 0.0, 0.0), r1=0.16, r2=0.13, depth=0.52, segs=7)
        _add_ico(f"Badger_Foot_{side}", col, m_charcoal, loc=(sx * 0.26, -0.16, -0.88), scale=(0.14, 0.20, 0.10), subdiv=1)
        for c_i in range(3):
            _add_cone(
                f"Badger_FootClaw_{side}_{c_i}", col, m_claw,
                loc=(sx * 0.26 + (c_i - 1) * 0.055, -0.34, -0.90), rot=(-1.50, 0.0, 0.0), r1=0.022, r2=0.004, depth=0.12, segs=5,
            )

    import studio
    cam = studio.setup_studio(studio_col)
    target = Vector((0.0, 0.0, 0.10))
    cam.location = Vector((1.6, -3.6, 0.95))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

    return {"objects": len(col.objects), "collection": "HoneyBadger"}
