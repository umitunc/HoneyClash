"""Master builder executed inside live Blender 5.3 via MCP."""

import os
import sys
import importlib
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import textures
import materials
import mesh_utils
import geometry_face
import geometry_body
import geometry_gear
import facial_rig
import rig_animate
import studio


def _clear_scene_safely():
    """Clear scene objects and collections WITHOUT calling read_factory_settings()."""
    act = bpy.context.view_layer.objects.active if bpy.context.view_layer else None
    if act and act.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for arm in list(bpy.data.armatures):
        bpy.data.armatures.remove(arm)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    for cam in list(bpy.data.cameras):
        bpy.data.cameras.remove(cam)
    for lgt in list(bpy.data.lights):
        bpy.data.lights.remove(lgt)


def build_warrior_bee():
    for mod in (textures, materials, mesh_utils, geometry_face, geometry_body, geometry_gear, facial_rig, rig_animate, studio):
        importlib.reload(mod)

    _clear_scene_safely()

    root_col = bpy.context.scene.collection
    bee_col = bpy.data.collections.new("WarriorBee")
    studio_col = bpy.data.collections.new("Studio")
    root_col.children.link(bee_col)
    root_col.children.link(studio_col)

    tex_map = textures.build_all_textures()
    mat_map = materials.build_all_materials(tex_map)
    body_parts = geometry_body.build_bee_body(bee_col, mat_map)
    gear_parts = geometry_gear.build_bee_gear(bee_col, mat_map)
    arm_obj = rig_animate.build_rig_and_animation(bee_col, body_parts, gear_parts)
    cam_obj = studio.setup_studio(studio_col)

    # Frame viewport nicely on the hero model in Material Preview / Rendered shading
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    space.shading.type = "MATERIAL"
                    space.region_3d.view_perspective = "CAMERA"

    return {
        "objects": len(bee_col.objects),
        "bones": len(arm_obj.data.bones),
        "materials": len(mat_map),
        "textures": len(tex_map),
        "action": arm_obj.animation_data.action.name if arm_obj.animation_data and arm_obj.animation_data.action else None,
        "frames": f"{bpy.context.scene.frame_start}-{bpy.context.scene.frame_end}",
        "camera": cam_obj.name,
    }


if __name__ == "__main__":
    summary = build_warrior_bee()
    print("BUILD_SUMMARY:", summary)
