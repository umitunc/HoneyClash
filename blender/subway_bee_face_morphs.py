"""Adds 3D facial Shape Keys (Blink, Mouth_Open, Mouth_Sip) + optional SipStraw onto hybrid Subway Bees."""

from __future__ import annotations

import math
import bpy
from mathutils import Vector

from cute_bee_parts import make_mat, add_tube


def _gauss2(dx: float, dz: float, sx: float, sz: float) -> float:
    return math.exp(-((dx / sx) ** 2 + (dz / sz) ** 2))


def add_bee_face_morphs(body_obj: bpy.types.Object, a: dict) -> dict:
    """Create Basis, Blink, Mouth_Open, and Mouth_Sip shape keys directly on Bee_Body."""
    mesh = body_obj.data
    if mesh.shape_keys is None:
        body_obj.shape_key_add(name="Basis", from_mix=False)

    sk_blink = body_obj.shape_key_add(name="Blink", from_mix=False)
    sk_open = body_obj.shape_key_add(name="Mouth_Open", from_mix=False)
    sk_sip = body_obj.shape_key_add(name="Mouth_Sip", from_mix=False)
    sk_blink.value = 0.0
    sk_open.value = 0.0
    sk_sip.value = 0.0

    zmin, h = a["zmin"], a["h"]
    # Calibrated front-face landmarks for normalized 2.38m hybrid bee heads
    eye_x = 0.175
    eye_z = zmin + 0.655 * h   # ~1.48m
    mouth_z = zmin + 0.555 * h  # ~1.24m

    blink_moved = 0
    mouth_moved = 0

    for i, v in enumerate(mesh.vertices):
        x, y, z = v.co.x, v.co.y, v.co.z
        # Only deform front-facing head vertices (never touch back of head, helmet, or torso)
        if y > -0.15 or z < zmin + 0.48 * h or z > zmin + 0.78 * h:
            continue

        front_w = max(0.0, min(1.0, (-y - 0.15) / 0.14))

        # 1. BLINK: upper brow/lid skin sweeps down & slightly forward over the eyeball while sclera tucks slightly back
        dx_eye = abs(x) - eye_x
        dz_eye = z - eye_z
        if abs(dx_eye) < 0.19 and -0.14 < dz_eye < 0.22:
            w_x = math.exp(-((dx_eye / 0.115) ** 2)) * front_w
            if w_x > 0.02:
                if dz_eye >= 0.02:
                    # Upper lid/brow fold sweeps cleanly downward & forward to cover the eye
                    w_up = math.exp(-(((dz_eye - 0.085) / 0.095) ** 2)) * w_x
                    if w_up > 0.01:
                        blink_moved += 1
                        sk_blink.data[i].co = Vector((x, y - 0.048 * w_up, z - 0.165 * w_up))
                else:
                    # Eyeball & lower rim tuck slightly inward/upward so upper lid covers cleanly
                    w_lo = math.exp(-(((dz_eye + 0.035) / 0.075) ** 2)) * w_x
                    if w_lo > 0.01:
                        blink_moved += 1
                        sk_blink.data[i].co = Vector((x, y + 0.036 * w_lo, z + 0.038 * w_lo))

        # 2. MOUTH_OPEN & MOUTH_SIP: lower jaw opens / corners pucker into cute "O" sipping shape
        dz_m = z - mouth_z
        if abs(x) < 0.22 and abs(dz_m) < 0.14:
            w_m = _gauss2(x, dz_m, 0.120, 0.078) * front_w
            if w_m > 0.01:
                mouth_moved += 1
                # Mouth_Open: drop lower lip/chin smoothly, lift upper lip slightly
                if dz_m < 0.012:
                    sk_open.data[i].co = Vector((x * (1.0 - 0.06 * w_m), y + 0.018 * w_m, z - 0.092 * w_m))
                else:
                    sk_open.data[i].co = Vector((x, y - 0.008 * w_m, z + 0.022 * w_m))

                # Mouth_Sip: pucker corners inward into cute "O" and protrude lips forward around SipStraw
                pucker_x = x * (1.0 - 0.50 * w_m)
                pucker_y = y - 0.068 * w_m
                pucker_z = mouth_z + dz_m * (1.0 - 0.26 * w_m)
                sk_sip.data[i].co = Vector((pucker_x, pucker_y, pucker_z))

    return {"blink_verts": blink_moved, "mouth_verts": mouth_moved, "mouth_z": round(mouth_z, 3)}


def build_sip_straw(col, a: dict) -> bpy.types.Object:
    """Create a sleek translucent golden honey straw anchored at the bee's mouth (toggled visible while sipping)."""
    mouth_z = a["zmin"] + 0.555 * a["h"]
    m_straw = make_mat("Mat_SipStraw", "#FFD84A", rough=0.38, em_c="#FFA600", em_s=0.18)
    straw = add_tube(
        "SipStraw", col, m_straw,
        [(0.0, -0.44, mouth_z), (0.0, -0.64, mouth_z - 0.10), (0.0, -0.80, mouth_z - 0.22)],
        [0.016, 0.015, 0.018], segs=12, cap_ends=True,
    )
    # Set origin at mouth contact point so Three.js pulses around the lips
    cur_bak = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = Vector((0.0, -0.44, mouth_z))
    bpy.ops.object.select_all(action="DESELECT")
    straw.select_set(True)
    bpy.context.view_layer.objects.active = straw
    from subway_bake_utils import _view3d_override
    with _view3d_override(straw):
        bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.context.scene.cursor.location = cur_bak
    return straw
