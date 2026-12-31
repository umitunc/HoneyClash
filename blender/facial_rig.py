"""Shared facial rig bones, parenting & kinetic animations (blinking, eye tracking, jaw snarl, nose twitch, ear tufts)."""

import math


def add_facial_edit_bones(eb, add_bone_fn):
    """Add facial control bones under Head: Jaw, Nose, EyeLook, Eyelid, Brow, EarTuft."""
    add_bone_fn(eb, "Jaw", (0.0, -0.36, 1.15), (0.0, -0.54, 1.11), "Head")
    add_bone_fn(eb, "Nose", (0.0, -0.48, 1.285), (0.0, -0.58, 1.285), "Head")
    for side, sx in (("R", -1.0), ("L", 1.0)):
        add_bone_fn(eb, f"EyeLook_{side}", (sx * 0.21, -0.445, 1.39), (sx * 0.21, -0.56, 1.39), "Head")
        add_bone_fn(eb, f"Eyelid_{side}", (sx * 0.21, -0.445, 1.43), (sx * 0.21, -0.54, 1.48), "Head")
        add_bone_fn(eb, f"Brow_{side}", (sx * 0.20, -0.46, 1.50), (sx * 0.20, -0.56, 1.52), "Head")
        add_bone_fn(eb, f"EarTuft_{side}", (sx * 0.52, 0.0, 1.24), (sx * 0.68, 0.05, 1.20), "Head")


def add_facial_limits(pb, add_limit_fn):
    add_limit_fn(pb["Jaw"], -18, 22, -5, 5, -8, 8)
    add_limit_fn(pb["Nose"], -12, 12, -10, 10, -12, 12)
    for side in ("R", "L"):
        add_limit_fn(pb[f"EyeLook_{side}"], -12, 12, -5, 5, -18, 18)
        add_limit_fn(pb[f"Eyelid_{side}"], -35, 15, -5, 5, -5, 5)
        add_limit_fn(pb[f"Brow_{side}"], -18, 18, -15, 15, -15, 15)
        add_limit_fn(pb[f"EarTuft_{side}"], -20, 20, -20, 20, -25, 25)


def parent_facial_meshes(arm_obj, body_parts: dict, parent_fn):
    """Parent all detailed face meshes cleanly to their dedicated facial bones."""
    # Static head & sclera & upper mouth
    head_static = (
        [body_parts["head"]]
        + body_parts["eye_static_R"]
        + body_parts["eye_static_L"]
        + body_parts["mouth_upper"]
    )
    if "forehead_tuft" in body_parts and body_parts["forehead_tuft"] is not None:
        head_static.append(body_parts["forehead_tuft"])
    for obj in head_static:
        parent_fn(obj, arm_obj, "Head")

    for obj in body_parts["nose"]:
        parent_fn(obj, arm_obj, "Nose")
    for obj in body_parts["mouth_jaw"]:
        parent_fn(obj, arm_obj, "Jaw")
    for side in ("R", "L"):
        for obj in body_parts[f"eye_look_{side}"]:
            parent_fn(obj, arm_obj, f"EyeLook_{side}")
        for obj in body_parts[f"eyelid_{side}"]:
            parent_fn(obj, arm_obj, f"Eyelid_{side}")
        for obj in body_parts[f"brow_{side}"]:
            parent_fn(obj, arm_obj, f"Brow_{side}")
        for obj in body_parts[f"ear_tuft_{side}"]:
            parent_fn(obj, arm_obj, f"EarTuft_{side}")


def keyframe_facial_and_feet(pb, frame: int, t: float):
    """Keyframe blinking eyelids, darting pupils, snarling jaw, twitching nose, bouncing ear tufts & kicking feet."""
    w1 = 2.0 * math.pi * t
    w2 = 2.0 * math.pi * t * 2.0
    w3 = 2.0 * math.pi * t * 3.0

    # 1. Natural sharp eye blink centered around frame 36 (t ~ 0.60)
    blink_dist = abs(t - 0.60)
    blink = max(0.0, 1.0 - (blink_dist / 0.05) ** 2)
    lid_rot_x = 0.68 * blink  # closes eyelid cleanly downward over eye!

    # 2. Alert pupil scanning (subtle left-right combat scan)
    look_z = 0.075 * math.sin(w1) + 0.03 * math.sin(w2 + 0.5)
    look_x = 0.03 * math.cos(w1)

    # 3. Furrowed angry eyebrows pulsing with battle energy
    brow_pulse = 0.08 * math.sin(w2)

    # 4. Jaw snarl / battle breath (subtle rhythmic clench & micro-open)
    jaw_open = 0.08 + 0.07 * math.sin(w1 - 0.3)
    pb["Jaw"].rotation_euler = (jaw_open, 0.0, 0.02 * math.sin(w2))
    pb["Jaw"].keyframe_insert("rotation_euler", frame=frame)

    # 5. Cute nose twitch
    pb["Nose"].rotation_euler = (0.08 * math.sin(w3), 0.0, 0.06 * math.cos(w2))
    pb["Nose"].keyframe_insert("rotation_euler", frame=frame)

    for side, sx in (("R", -1.0), ("L", 1.0)):
        pb[f"Eyelid_{side}"].rotation_euler = (lid_rot_x, 0.0, 0.0)
        pb[f"Eyelid_{side}"].keyframe_insert("rotation_euler", frame=frame)

        pb[f"EyeLook_{side}"].rotation_euler = (look_x, 0.0, look_z)
        pb[f"EyeLook_{side}"].keyframe_insert("rotation_euler", frame=frame)

        pb[f"Brow_{side}"].rotation_euler = (-0.06 * blink + 0.04 * math.sin(w1), sx * brow_pulse, 0.0)
        pb[f"Brow_{side}"].keyframe_insert("rotation_euler", frame=frame)

        pb[f"EarTuft_{side}"].rotation_euler = (0.08 * math.sin(w2 - 0.4), 0.0, sx * 0.14 * math.cos(w2))
        pb[f"EarTuft_{side}"].keyframe_insert("rotation_euler", frame=frame)

    # 6. Articulated Feet (ankle & toe pointing/kicking during flight!)
    pb["Foot_R"].rotation_euler = (0.24 * math.sin(w1 - 1.1), 0.0, 0.06 * math.cos(w1))
    pb["Foot_L"].rotation_euler = (0.24 * math.sin(w1 + 0.9), 0.0, -0.06 * math.cos(w1))
    pb["Foot_R"].keyframe_insert("rotation_euler", frame=frame)
    pb["Foot_L"].keyframe_insert("rotation_euler", frame=frame)
