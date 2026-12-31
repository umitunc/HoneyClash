"""High-detail sculpted facial anatomy: head, cheeks, nose, ear tufts, eyelids, pupils, brows, jaw, teeth & tongue."""

import math
import bpy
from mathutils import Vector

from materials import _new_mat, _set_input, _hex_rgba
from mesh_utils import add_uv_sphere, add_tube, add_torus


def _ensure_tongue_mat() -> bpy.types.Material:
    existing = bpy.data.materials.get("Mat_Tongue")
    if existing:
        return existing
    mat, _nt, bsdf = _new_mat("Mat_Tongue")
    _set_input(bsdf, "Base Color", _hex_rgba("#D94E5A"))
    _set_input(bsdf, "Roughness", 0.22)
    _set_input(bsdf, "Coat Weight", 0.7)
    return mat


def build_detailed_face(col, mats) -> dict:
    """Build articulated high-detail cartoon bee face with blinking eyelids, darting eyes, nose, ear tufts & jaw."""
    tongue_mat = _ensure_tongue_mat()
    parts = {}

    # 1. Sculpted Head with fuller cheeks, subtle brow ridge, and soft chin
    head = add_uv_sphere(
        "Bee_Head", col, mats["face"],
        loc=(0.0, 0.0, 1.38), scale=(0.56, 0.52, 0.53), segments=48, rings=32,
    )
    for v in head.data.vertices:
        # Plump cartoon cheeks on lower sides
        if -0.55 < v.co.z < 0.05 and v.co.y < 0.1:
            cheek_w = math.exp(-((v.co.z + 0.24) ** 2) / 0.06)
            v.co.x *= 1.0 + 0.075 * cheek_w
            v.co.y -= 0.025 * cheek_w * max(0.0, -v.co.y)
        # Subtle brow ridge bulge above eyes
        if 0.10 < v.co.z < 0.34 and v.co.y < -0.55:
            brow_w = math.exp(-((v.co.z - 0.22) ** 2) / 0.015)
            v.co.y -= 0.03 * brow_w
    head.data.update()
    parts["head"] = head

    # Forehead dark brown V-tuft (used by Warrior Bee, removed by Brawler Bee)
    tuft = add_tube(
        "Bee_ForeheadTuft", col, mats["brown"],
        points=[(0.0, -0.49, 1.66), (0.0, -0.525, 1.59), (0.0, -0.52, 1.49)],
        radii=[0.11, 0.068, 0.010], segments=14,
    )
    tuft.scale = (1.15, 0.45, 1.0)
    parts["forehead_tuft"] = tuft

    # 2. Cute Sculpted Cartoon Nose / Snout Bump (between eyes & mouth, animatable!)
    nose_tip = add_uv_sphere(
        "Bee_Nose", col, mats["face"],
        loc=(0.0, -0.535, 1.285),
        scale=(0.068, 0.048, 0.044),
        segments=20, rings=14,
    )
    nostril_r = add_uv_sphere(
        "Bee_Nostril_R", col, mats["brown"],
        loc=(-0.022, -0.572, 1.275),
        scale=(0.010, 0.008, 0.007),
        segments=10, rings=8,
    )
    nostril_l = add_uv_sphere(
        "Bee_Nostril_L", col, mats["brown"],
        loc=(0.022, -0.572, 1.275),
        scale=(0.010, 0.008, 0.007),
        segments=10, rings=8,
    )
    parts["nose"] = [nose_tip, nostril_r, nostril_l]

    # 3. Fluffy Side Ear/Cheek Fur Tufts (on both sides of head, bounce with movement!)
    for side, sx in (("R", -1.0), ("L", 1.0)):
        t1 = add_tube(
            f"Bee_EarTuftTop_{side}", col, mats["fur"],
            points=[
                (sx * 0.53, -0.02, 1.28),
                (sx * 0.62, 0.02, 1.27),
                (sx * 0.68, 0.05, 1.23),
            ],
            radii=[0.052, 0.044, 0.010], segments=10,
        )
        t2 = add_tube(
            f"Bee_EarTuftBot_{side}", col, mats["fur"],
            points=[
                (sx * 0.51, -0.01, 1.21),
                (sx * 0.60, 0.03, 1.18),
                (sx * 0.65, 0.06, 1.13),
            ],
            radii=[0.048, 0.038, 0.009], segments=10,
        )
        parts[f"ear_tuft_{side}"] = [t1, t2]

    # 4. Expressive Articulated Eyes: Sclera, Tracking Iris/Pupil, Blinking Upper Eyelid, Angry Brow!
    for side, sx in (("R", -1.0), ("L", 1.0)):
        sclera = add_uv_sphere(
            f"Bee_EyeSclera_{side}", col, mats["eye_white"],
            loc=(sx * 0.21, -0.445, 1.39),
            scale=(0.155, 0.078, 0.175),
            rot=(0.05, sx * 0.08, -sx * 0.34),
            segments=30, rings=20,
        )
        # Subtle lower eyelid rim for depth
        lower_lid = add_tube(
            f"Bee_LowerEyelid_{side}", col, mats["face"],
            points=[
                (sx * 0.08, -0.495, 1.275),
                (sx * 0.20, -0.505, 1.235),
                (sx * 0.33, -0.435, 1.265),
            ],
            radii=[0.016, 0.022, 0.016], segments=10,
        )
        # Blinking Upper Eyelid Hood (sits just above sclera, rotates down on blink!)
        upper_lid = add_uv_sphere(
            f"Bee_UpperEyelid_{side}", col, mats["face"],
            loc=(sx * 0.21, -0.452, 1.485),
            scale=(0.165, 0.095, 0.085),
            rot=(0.18, sx * 0.14, -sx * 0.34),
            segments=24, rings=14,
        )

        # Tracking Eye Group: Iris + Pupil + Dual Specular Catchlights
        iris = add_uv_sphere(
            f"Bee_EyeIris_{side}", col, mats["eye_iris"],
            loc=(sx * 0.185, -0.505, 1.385),
            scale=(0.096, 0.044, 0.126),
            rot=(0.05, sx * 0.08, -sx * 0.34),
            segments=26, rings=16,
        )
        pupil = add_uv_sphere(
            f"Bee_EyePupil_{side}", col, mats["eye_pupil"],
            loc=(sx * 0.182, -0.532, 1.385),
            scale=(0.056, 0.026, 0.078),
            rot=(0.05, sx * 0.08, -sx * 0.34),
            segments=22, rings=14,
        )
        hl1 = add_uv_sphere(
            f"Bee_EyeHighlight1_{side}", col, mats["eye_white"],
            loc=(sx * 0.155 - 0.02, -0.552, 1.426),
            scale=(0.028, 0.015, 0.032), segments=14, rings=10,
        )
        hl2 = add_uv_sphere(
            f"Bee_EyeHighlight2_{side}", col, mats["eye_white"],
            loc=(sx * 0.205 + 0.015, -0.546, 1.345),
            scale=(0.014, 0.010, 0.015), segments=12, rings=8,
        )

        # Sculpted Expressive Angry Eyebrow (moves independently on Brow bone!)
        brow = add_tube(
            f"Bee_Eyebrow_{side}", col, mats["brown"],
            points=[
                (sx * 0.042, -0.542, 1.438),
                (sx * 0.165, -0.526, 1.508),
                (sx * 0.315, -0.450, 1.558),
                (sx * 0.375, -0.390, 1.515),
            ],
            radii=[0.024, 0.038, 0.040, 0.018], segments=14,
        )

        parts[f"eye_static_{side}"] = [sclera, lower_lid]
        parts[f"eye_look_{side}"] = [iris, pupil, hl1, hl2]
        parts[f"eyelid_{side}"] = [upper_lid]
        parts[f"brow_{side}"] = [brow]

    # 5. Articulated Snarl Mouth: Recessed cavity, upper lip + 5 upper teeth, lower jaw + 5 lower teeth + pink tongue!
    mouth_cavity = add_uv_sphere(
        "Bee_MouthCavity", col, mats["mouth_inner"],
        loc=(0.02, -0.452, 1.148),
        scale=(0.178, 0.052, 0.074),
        rot=(0.16, -0.04, -0.05),
        segments=24, rings=14,
    )
    upper_lip = add_tube(
        "Bee_UpperLip", col, mats["brown"],
        points=[
            (-0.14, -0.486, 1.160),
            (-0.05, -0.536, 1.202),
            (0.05, -0.540, 1.205),
            (0.16, -0.498, 1.180),
        ],
        radii=[0.014, 0.017, 0.017, 0.014], segments=10,
    )
    # 5 Individual Sculpted Upper Teeth sitting proudly in front of the recessed mouth cavity!
    upper_teeth = []
    for i, tx in enumerate((-0.092, -0.044, 0.008, 0.058, 0.106)):
        ty = -0.532 + abs(tx) * 0.22
        tooth = add_uv_sphere(
            f"Bee_UpperTooth_{i}", col, mats["teeth"],
            loc=(tx, ty, 1.174),
            scale=(0.028, 0.022, 0.029),
            segments=14, rings=10,
        )
        upper_teeth.append(tooth)

    # Lower Jaw Group (rotates open/clenches on Jaw bone!)
    lower_lip = add_tube(
        "Bee_LowerLip", col, mats["brown"],
        points=[
            (-0.13, -0.486, 1.142),
            (-0.04, -0.532, 1.098),
            (0.06, -0.536, 1.102),
            (0.15, -0.496, 1.146),
        ],
        radii=[0.013, 0.016, 0.016, 0.013], segments=10,
    )
    lower_teeth = []
    for i, tx in enumerate((-0.084, -0.038, 0.010, 0.058, 0.102)):
        ty = -0.528 + abs(tx) * 0.22
        tooth = add_uv_sphere(
            f"Bee_LowerTooth_{i}", col, mats["teeth"],
            loc=(tx, ty, 1.128),
            scale=(0.026, 0.020, 0.025),
            segments=14, rings=10,
        )
        lower_teeth.append(tooth)

    tongue = add_uv_sphere(
        "Bee_Tongue", col, tongue_mat,
        loc=(0.01, -0.506, 1.124),
        scale=(0.082, 0.036, 0.024),
        rot=(0.15, 0.0, 0.0),
        segments=18, rings=12,
    )

    parts["mouth_upper"] = [mouth_cavity, upper_lip] + upper_teeth
    parts["mouth_jaw"] = [lower_lip, tongue] + lower_teeth
    return parts
