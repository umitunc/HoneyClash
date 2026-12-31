"""Studio lighting, camera framing and EEVEE Next render configuration."""

import math
import bpy
from mathutils import Vector

from mesh_utils import link_obj


def _aim_at(obj, target_pt):
    direction = Vector(target_pt) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def setup_studio(col: bpy.types.Collection) -> bpy.types.Object:
    scene = bpy.context.scene

    # Bright clean studio world matching reference illustration
    world = scene.world
    if world is None:
        world = bpy.data.worlds.new("StudioWorld")
        scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.96, 0.97, 0.99, 1.0)
    bg.inputs["Strength"].default_value = 0.45
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    target = Vector((0.05, 0.05, 1.02))

    # Key warm studio area light (front-right-top)
    key_data = bpy.data.lights.new("Studio_KeyLight", type="AREA")
    key_data.energy = 320.0
    key_data.color = (1.0, 0.95, 0.86)
    key_data.size = 3.0
    key_obj = bpy.data.objects.new("Studio_KeyLight", key_data)
    key_obj.location = (2.8, -3.6, 3.6)
    _aim_at(key_obj, target)
    link_obj(key_obj, col)

    # Cool soft fill light (front-left)
    fill_data = bpy.data.lights.new("Studio_FillLight", type="AREA")
    fill_data.energy = 95.0
    fill_data.color = (0.88, 0.94, 1.0)
    fill_data.size = 3.8
    fill_obj = bpy.data.objects.new("Studio_FillLight", fill_data)
    fill_obj.location = (-3.2, -2.2, 2.2)
    _aim_at(fill_obj, target)
    link_obj(fill_obj, col)

    # Warm golden rim backlight (highlights wings & dripping honey!)
    rim_data = bpy.data.lights.new("Studio_RimLight", type="AREA")
    rim_data.energy = 240.0
    rim_data.color = (1.0, 0.88, 0.62)
    rim_data.size = 2.6
    rim_obj = bpy.data.objects.new("Studio_RimLight", rim_data)
    rim_obj.location = (-1.6, 3.2, 2.6)
    _aim_at(rim_obj, target)
    link_obj(rim_obj, col)

    # Hero 3/4 Camera framed cleanly with full antenna & dipper breathing room!
    cam_data = bpy.data.cameras.new("Studio_Camera")
    cam_data.lens = 52.0
    cam_obj = bpy.data.objects.new("Studio_Camera", cam_data)
    cam_obj.location = (1.85, -5.05, 1.55)
    _aim_at(cam_obj, target)
    link_obj(cam_obj, col)
    scene.camera = cam_obj

    # Clean EEVEE Next render settings with vibrant stylized color management
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.15

    return cam_obj
