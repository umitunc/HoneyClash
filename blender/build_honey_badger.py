"""Stylized Low-Poly Honey Badger (Bal Porsuğu) for HoneyClash.

Builds a fully articulated, pivot-accurate hierarchical rig (Empty joint nodes
with crisp flat-shaded low-poly meshes + spherical joint caps so no gaps appear
during extreme locomotion poses).

Blender convention:
  - Face / snout / belly forward: -Y  -> Three.js +Z after glTF export
  - Back mantle / tail:           +Y  -> Three.js -Z after glTF export
  - Up / crown:                   +Z  -> Three.js +Y after glTF export
  - Badger left side:             +X  -> Three.js +X after glTF export
  - Badger right side:            -X  -> Three.js -X after glTF export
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

from materials import _new_mat, _set_input, _hex_rgba
from mesh_utils import link_obj, assign_mat
from build_all import _clear_scene_safely


def _set_flat(obj: bpy.types.Object):
    """Smooth Super-Mario toy craftsmanship (keep function name for compatibility)."""
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = True


def _make_joint(name: str, col, parent=None, loc=(0.0, 0.0, 0.0)) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = 0.14
    empty.location = loc
    link_obj(empty, col)
    if parent is not None:
        empty.parent = parent
    return empty


def _add_ico(name, col, mat, parent=None, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), subdiv=2) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=max(18, subdiv * 10), v_segments=max(12, subdiv * 7), radius=1.0, calc_uvs=True)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.scale = scale
    obj.rotation_euler = rot
    assign_mat(obj, mat)
    _set_flat(obj)
    link_obj(obj, col)
    if parent is not None:
        obj.parent = parent
    return obj


def _add_cone(
    name, col, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), r1=0.1, r2=0.02, depth=0.25, segs=7
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=max(14, segs * 2), radius1=r1, radius2=r2, depth=depth
    )
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    assign_mat(obj, mat)
    _set_flat(obj)
    link_obj(obj, col)
    if parent is not None:
        obj.parent = parent
    return obj


def _add_limb_segment(
    name, col, mat, parent, start_loc, end_loc, r_start, r_end, segs=7
) -> bpy.types.Object:
    """Create a tapered flat-shaded segment connecting start_loc to end_loc in parent space."""
    p0 = Vector(start_loc)
    p1 = Vector(end_loc)
    vec = p1 - p0
    length = max(0.01, vec.length)
    mid = (p0 + p1) * 0.5
    # Cone depth axis is local +Z; radius1 is at -Z/2 (start), radius2 is at +Z/2 (end).
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(vec.normalized())
    return _add_cone(
        name, col, mat, parent=parent, loc=mid, rot=quat.to_euler(), r1=r_start, r2=r_end, depth=length, segs=segs
    )


def _add_paw_with_claws(prefix, col, mat_paw, mat_claw, parent, paw_scale=(0.14, 0.17, 0.10), claw_len=0.14):
    _add_ico(f"{prefix}_Paw", col, mat_paw, parent=parent, loc=(0.0, -0.08, -0.04), scale=paw_scale, subdiv=1)
    for c_i in range(3):
        cx = (c_i - 1) * 0.058
        _add_cone(
            f"{prefix}_Claw_{c_i}",
            col,
            mat_claw,
            parent=parent,
            loc=(cx, -0.22, -0.06),
            rot=(1.42, 0.0, (c_i - 1) * -0.10),
            r1=0.024,
            r2=0.004,
            depth=claw_len,
            segs=5,
        )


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

    # Master root pivot at center of badger mass (upright neutral pose facing -Y).
    root = _make_joint("Badger_Root", col, loc=(0.0, 0.0, 0.0))

    # --- PELVIS / LOWER BODY ---
    pelvis = _make_joint("Badger_Pelvis", col, parent=root, loc=(0.0, 0.0, -0.20))
    _add_ico("Badger_Rump", col, m_black, parent=pelvis, loc=(0.0, 0.04, -0.06), scale=(0.44, 0.38, 0.34), subdiv=2)
    _add_ico("Badger_RumpMantle", col, m_silver, parent=pelvis, loc=(0.0, 0.20, -0.02), scale=(0.38, 0.26, 0.30), subdiv=2)

    # --- 2-SEGMENT BUSHY TAIL (+Y) ---
    tail_base = _make_joint("Badger_Tail_Base", col, parent=pelvis, loc=(0.0, 0.32, -0.10))
    _add_ico("Badger_TailCap", col, m_black, parent=tail_base, loc=(0.0, 0.0, 0.0), scale=(0.15, 0.15, 0.15), subdiv=1)
    _add_limb_segment(
        "Badger_TailSeg0", col, m_black, tail_base, (0.0, 0.0, 0.0), (0.0, 0.30, -0.06), 0.16, 0.125, segs=7
    )
    _add_ico("Badger_TailStripe", col, m_white, parent=tail_base, loc=(0.0, 0.16, 0.06), scale=(0.11, 0.18, 0.07), rot=(-0.22, 0.0, 0.0), subdiv=1)
    tail_tip = _make_joint("Badger_Tail_Tip", col, parent=tail_base, loc=(0.0, 0.30, -0.06))
    _add_limb_segment(
        "Badger_TailSeg1", col, m_black, tail_tip, (0.0, 0.0, 0.0), (0.0, 0.26, 0.04), 0.12, 0.065, segs=7
    )

    # --- HIND LEGS (L = +X, R = -X) ---
    for side, sx in (("L", 1.0), ("R", -1.0)):
        hip = _make_joint(f"Badger_Hip_{side}", col, parent=pelvis, loc=(sx * 0.29, -0.02, -0.14))
        _add_ico(f"Badger_HipCap_{side}", col, m_black, parent=hip, loc=(0.0, 0.0, 0.0), scale=(0.17, 0.17, 0.17), subdiv=1)
        _add_limb_segment(
            f"Badger_Thigh_{side}", col, m_black, hip, (0.0, 0.0, 0.0), (0.0, -0.02, -0.28), 0.17, 0.135, segs=7
        )
        knee = _make_joint(f"Badger_Knee_{side}", col, parent=hip, loc=(0.0, -0.02, -0.28))
        _add_ico(f"Badger_KneeCap_{side}", col, m_black, parent=knee, loc=(0.0, 0.0, 0.0), scale=(0.13, 0.13, 0.13), subdiv=1)
        _add_limb_segment(
            f"Badger_Shin_{side}", col, m_black, knee, (0.0, 0.0, 0.0), (0.0, -0.02, -0.24), 0.135, 0.115, segs=7
        )
        ankle = _make_joint(f"Badger_Ankle_{side}", col, parent=knee, loc=(0.0, -0.02, -0.24))
        _add_paw_with_claws(f"Badger_Foot_{side}", col, m_charcoal, m_claw, ankle, paw_scale=(0.135, 0.18, 0.09), claw_len=0.12)

    # --- SPINE / CHEST ---
    spine = _make_joint("Badger_Spine", col, parent=pelvis, loc=(0.0, 0.0, 0.22))
    _add_ico("Badger_Torso", col, m_black, parent=spine, loc=(0.0, 0.0, 0.18), scale=(0.48, 0.42, 0.48), subdiv=2)
    _add_ico("Badger_Belly", col, m_charcoal, parent=spine, loc=(0.0, -0.14, 0.12), scale=(0.38, 0.30, 0.40), subdiv=2)
    _add_ico("Badger_BackMantle", col, m_white, parent=spine, loc=(0.0, 0.18, 0.20), scale=(0.44, 0.31, 0.46), subdiv=2)
    _add_ico("Badger_ShoulderMantle", col, m_white, parent=spine, loc=(0.0, 0.14, 0.46), scale=(0.43, 0.29, 0.24), subdiv=2)

    # --- NECK / HEAD / JAW / EARS ---
    neck = _make_joint("Badger_Neck", col, parent=spine, loc=(0.0, -0.08, 0.56))
    _add_ico("Badger_Head", col, m_black, parent=neck, loc=(0.0, -0.05, 0.22), scale=(0.40, 0.42, 0.34), subdiv=2)
    _add_ico("Badger_CrownWhite", col, m_white, parent=neck, loc=(0.0, 0.03, 0.39), scale=(0.36, 0.38, 0.21), rot=(0.18, 0.0, 0.0), subdiv=2)
    _add_ico("Badger_Snout", col, m_charcoal, parent=neck, loc=(0.0, -0.39, 0.16), scale=(0.21, 0.24, 0.14), rot=(0.10, 0.0, 0.0), subdiv=2)
    _add_ico("Badger_Nose", col, m_nose, parent=neck, loc=(0.0, -0.61, 0.18), scale=(0.10, 0.08, 0.075), subdiv=1)

    for side, sx in (("R", -1.0), ("L", 1.0)):
        ear = _make_joint(f"Badger_Ear_{side}", col, parent=neck, loc=(sx * 0.35, 0.02, 0.38))
        _add_ico(f"Badger_EarMesh_{side}", col, m_black, parent=ear, loc=(sx * 0.02, 0.0, 0.02), scale=(0.10, 0.08, 0.11), subdiv=1)

        _add_ico(f"Badger_Eye_{side}", col, m_eye, parent=neck, loc=(sx * 0.17, -0.39, 0.27), scale=(0.075, 0.045, 0.075), subdiv=1)
        _add_ico(f"Badger_Pupil_{side}", col, m_pupil, parent=neck, loc=(sx * 0.17, -0.43, 0.27), scale=(0.038, 0.025, 0.042), subdiv=1)
        _add_ico(
            f"Badger_Brow_{side}", col, m_white, parent=neck,
            loc=(sx * 0.17, -0.37, 0.35), scale=(0.11, 0.055, 0.035), rot=(0.0, sx * 0.35, -sx * 0.2), subdiv=1,
        )
        _add_cone(
            f"Badger_Fang_{side}", col, m_fang, parent=neck,
            loc=(sx * 0.078, -0.49, 0.06), rot=(math.pi, 0.0, 0.0), r1=0.028, r2=0.004, depth=0.09, segs=5,
        )

    jaw = _make_joint("Badger_Jaw", col, parent=neck, loc=(0.0, -0.22, 0.06))
    _add_ico("Badger_JawMesh", col, m_black, parent=jaw, loc=(0.0, -0.18, -0.02), scale=(0.18, 0.20, 0.07), subdiv=1)
    _add_ico("Badger_Mouth", col, m_mouth, parent=jaw, loc=(0.0, -0.22, 0.02), scale=(0.14, 0.12, 0.045), subdiv=1)

    # --- FRONT ARMS (FULL 2-BONE ARTICULATION: L = +X, R = -X) ---
    # Default neutral pose hangs cleanly down-and-slightly-forward from shoulder.
    upper_len = 0.36
    fore_len = 0.34
    for side, sx in (("L", 1.0), ("R", -1.0)):
        shoulder = _make_joint(f"Badger_Shoulder_{side}", col, parent=spine, loc=(sx * 0.44, -0.08, 0.34))
        _add_ico(f"Badger_ShoulderCap_{side}", col, m_black, parent=shoulder, loc=(0.0, 0.0, 0.0), scale=(0.18, 0.18, 0.18), subdiv=1)
        _add_limb_segment(
            f"Badger_UpperArm_{side}", col, m_black, shoulder, (0.0, 0.0, 0.0), (0.0, 0.0, -upper_len), 0.16, 0.135, segs=7
        )
        elbow = _make_joint(f"Badger_Elbow_{side}", col, parent=shoulder, loc=(0.0, 0.0, -upper_len))
        _add_ico(f"Badger_ElbowCap_{side}", col, m_black, parent=elbow, loc=(0.0, 0.0, 0.0), scale=(0.13, 0.13, 0.13), subdiv=1)
        _add_limb_segment(
            f"Badger_ForeArm_{side}", col, m_charcoal, elbow, (0.0, 0.0, 0.0), (0.0, 0.0, -fore_len), 0.135, 0.11, segs=7
        )
        wrist = _make_joint(f"Badger_Wrist_{side}", col, parent=elbow, loc=(0.0, 0.0, -fore_len))
        _add_paw_with_claws(f"Badger_Hand_{side}", col, m_charcoal, m_claw, wrist, paw_scale=(0.145, 0.17, 0.10), claw_len=0.15)

    import studio
    cam = studio.setup_studio(studio_col)
    target = Vector((0.0, 0.0, 0.12))
    cam.location = Vector((1.7, -3.7, 0.95))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()

    return {"objects": len(col.objects), "collection": "HoneyBadger"}


def export_honey_badger_glb(out_paths):
    bpy.ops.object.select_all(action="DESELECT")
    col = bpy.data.collections.get("HoneyBadger")
    if col:
        for obj in col.objects:
            obj.select_set(True)
    for out_path in out_paths:
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_apply=False,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
        )
        print(f"EXPORTED_GLB: {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    summary = build_honey_badger()
    print("BADGER_BUILD_SUMMARY:", summary)
    blend_path = os.path.join(SCRIPT_DIR, "honey_badger.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    repo_root = os.path.dirname(SCRIPT_DIR)
    export_honey_badger_glb([
        os.path.join(SCRIPT_DIR, "honey_badger_game.glb"),
        os.path.join(repo_root, "public", "assets", "models", "honey_badger.glb"),
    ])
