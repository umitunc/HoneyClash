"""Master builder for the Right Team Brawler Bee (Bandana + Boxing Glove + Honey Dipper)."""

import os
import sys
import importlib
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import textures
import materials
import mesh_utils
import geometry_face
import geometry_body
import brawler_gear
import facial_rig
import brawler_rig
import studio
from build_all import _clear_scene_safely


def build_brawler_bee():
    for mod in (textures, materials, mesh_utils, geometry_face, geometry_body, brawler_gear, facial_rig, brawler_rig, studio):
        importlib.reload(mod)

    _clear_scene_safely()

    root_col = bpy.context.scene.collection
    bee_col = bpy.data.collections.new("BrawlerBee")
    studio_col = bpy.data.collections.new("Studio")
    root_col.children.link(bee_col)
    root_col.children.link(studio_col)

    tex_map = textures.build_all_textures()
    mat_map = materials.build_all_materials(tex_map)

    # Reuse core bee anatomy, removing Warrior-only arms/forehead tuft so Brawler gear replaces them cleanly
    body_parts = geometry_body.build_bee_body(bee_col, mat_map)
    for k in ("arm_r", "hand_r", "arm_l", "hand_l"):
        for obj in body_parts["limbs"].pop(k, []):
            bpy.data.objects.remove(obj, do_unlink=True)
    ft = body_parts.pop("forehead_tuft", None)
    if ft is not None:
        bpy.data.objects.remove(ft, do_unlink=True)

    gear_parts = brawler_gear.build_brawler_gear(bee_col, mat_map)
    arm_obj = brawler_rig.build_brawler_rig_and_animation(bee_col, body_parts, gear_parts)
    cam_obj = studio.setup_studio(studio_col)

    # Frame camera from front-left 3/4 to match the Brawler Bee reference angle!
    target = Vector((-0.05, 0.05, 1.02))
    cam_obj.location = Vector((-1.95, -4.95, 1.55))
    cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat("-Z", "Y").to_euler()

    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    space.shading.type = "MATERIAL"
                    space.region_3d.view_perspective = "CAMERA"

    return {
        "objects": len(bee_col.objects),
        "bones": len(arm_obj.data.bones),
        "action": arm_obj.animation_data.action.name if arm_obj.animation_data and arm_obj.animation_data.action else None,
        "frames": f"{bpy.context.scene.frame_start}-{bpy.context.scene.frame_end}",
    }


if __name__ == "__main__":
    print("BRAWLER_SUMMARY:", build_brawler_bee())
