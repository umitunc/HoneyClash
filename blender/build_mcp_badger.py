"""Upgrades HoneyClash v1.3.0 Honey Badger (honey_badger.glb) via live Blender MCP,
matching docs/logo/bal-porsugu-3d-reference.png:
  - Preserves ALL 21 Badger_* Empty joint names, hierarchy, and rest offsets
    so src/client/presentation/raider/BadgerKinematics.ts works untouched!
  - Adds sculpted fierce snout/brows/fangs, flowing silver-white dorsal mantle,
    studded leather diagonal chest harness & waist belt with brass buckles,
    riveted leather forearm bracers, and 4 curved ivory claws per paw.

NEVER calls read_factory_settings() so the Blender Lab MCP add-on stays alive.
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = r"d:\Works\2026\BalArısı\public\assets\models"
RENDER_DIR = r"C:\Users\umitu\.gemini\antigravity\brain\42f0667c-34f7-4ca1-88df-41e3afed98b2\scratch\mcp_renders"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


def clear_scene_safe():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col, do_unlink=True)
    for d in (bpy.data.meshes, bpy.data.curves, bpy.data.metaballs, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.images):
        for blk in list(d):
            if blk.users == 0:
                d.remove(blk)


def hex_lin(h: str, a: float = 1.0):
    h = h.lstrip("#")
    vals = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in vals]
    return (lin[0], lin[1], lin[2], a)


def make_mat(name, color_hex, rough=0.72, metal=0.0, coat=0.0, sheen=0.0):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_lin(color_hex)
    bsdf.inputs["Roughness"].default_value = max(0.46, rough)
    bsdf.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.18
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    _ = (coat, sheen)
    return m


def link_to(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def smooth_obj(obj):
    if obj.type == "MESH" and obj.data:
        for p in obj.data.polygons:
            p.use_smooth = True


def make_joint(name, col, parent=None, loc=(0, 0, 0)):
    empty = bpy.data.objects.new(name, None)
    empty.empty_display_type = "PLAIN_AXES"
    empty.empty_display_size = 0.14
    empty.location = loc
    link_to(empty, col)
    if parent is not None:
        empty.parent = parent
    return empty


def add_sphere(name, col, mat, parent, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), u=24, v=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0, calc_uvs=True)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.scale, obj.rotation_euler = loc, scale, rot
    obj.data.materials.append(mat)
    link_to(obj, col)
    if parent is not None:
        obj.parent = parent
    return obj


def add_curved_claw(name, col, mat, parent, loc, rot, length=0.17, radius=0.025):
    bm = bmesh.new()
    rings = 8
    segs = 10
    ring_verts = []
    for i in range(rings):
        t = i / (rings - 1)
        r = max(0.003, radius * (1.0 - t * 0.88))
        y = -t * length
        z = -0.35 * length * (t ** 2)
        ring_verts.append([bm.verts.new((math.cos(2 * math.pi * s / segs) * r, y, z + math.sin(2 * math.pi * s / segs) * r))
                           for s in range(segs)])
    for i in range(rings - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((ring_verts[i][s], ring_verts[i + 1][s], ring_verts[i + 1][sn], ring_verts[i][sn]))
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = loc, rot
    obj.data.materials.append(mat)
    link_to(obj, col)
    if parent is not None:
        obj.parent = parent
    return obj


def add_limb(name, col, mat, parent, p0, p1, r0, r1, segs=18):
    v0, v1 = Vector(p0), Vector(p1)
    vec = v1 - v0
    length = max(0.01, vec.length)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (v0 + v1) * 0.5
    obj.rotation_euler = Vector((0, 0, 1)).rotation_difference(vec.normalized()).to_euler()
    obj.data.materials.append(mat)
    link_to(obj, col)
    if parent is not None:
        obj.parent = parent
    return obj


def add_beveled_strap(name, col, mat, parent, loc, size, rot=(0, 0, 0), bevel=0.016):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", clamp_overlap=True)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = loc, rot
    obj.data.materials.append(mat)
    link_to(obj, col)
    if parent is not None:
        obj.parent = parent
    return obj


def add_torus_prop(name, col, mat, parent, loc, rot, maj, min_r, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_segments=28, minor_segments=12, major_radius=maj, minor_radius=min_r, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    smooth_obj(obj)
    link_to(obj, col)
    if parent is not None:
        obj.parent = parent
    return obj


def add_paw_4_claws(prefix, col, mat_paw, mat_claw, parent, paw_scale=(0.15, 0.175, 0.10), claw_len=0.16):
    add_sphere(f"{prefix}_Paw", col, mat_paw, parent, (0.0, -0.08, -0.04), paw_scale, u=18, v=12)
    for i in range(4):
        cx = (i - 1.5) * 0.052
        add_curved_claw(f"{prefix}_Claw_{i}", col, mat_claw, parent,
                        (cx, -0.19, -0.04), (0.12, 0.0, (i - 1.5) * -0.09), length=claw_len, radius=0.024)


def build_upgraded_badger():
    clear_scene_safe()
    col = bpy.data.collections.new("HoneyBadger")
    bpy.context.scene.collection.children.link(col)

    m_black = make_mat("Mat_Badger_Black", "#252429", rough=0.80, sheen=0.28)
    m_charcoal = make_mat("Mat_Badger_Charcoal", "#39373D", rough=0.78, sheen=0.25)
    m_white = make_mat("Mat_Badger_Mantle", "#ECE8DC", rough=0.82, sheen=0.35)
    m_silver = make_mat("Mat_Badger_Silver", "#D0CCC0", rough=0.82, sheen=0.30)
    m_nose = make_mat("Mat_Badger_Nose", "#141216", rough=0.18, coat=0.85)
    m_eye = make_mat("Mat_Badger_Eye", "#FFB81C", rough=0.12, coat=0.9)
    m_pupil = make_mat("Mat_Badger_Pupil", "#0B0B0E", rough=0.06, coat=1.0)
    m_glint = make_mat("Mat_Badger_Glint", "#FFFFFF", rough=0.05, coat=1.0)
    m_claw = make_mat("Mat_Badger_Claw", "#E8DFC4", rough=0.30, coat=0.35)
    m_mouth = make_mat("Mat_Badger_Mouth", "#4A141A", rough=0.55)
    m_fang = make_mat("Mat_Badger_Fang", "#FAF8F2", rough=0.16, coat=0.6)
    m_leather = make_mat("Mat_Badger_Leather", "#7A4620", rough=0.44, coat=0.18)
    m_leather_dk = make_mat("Mat_Badger_LeatherDk", "#542E12", rough=0.50)
    m_brass = make_mat("Mat_Badger_Brass", "#D6A64A", rough=0.24, metal=0.82)
    m_rivet = make_mat("Mat_Badger_Rivet", "#C8C4BA", rough=0.22, metal=0.88)

    # --- EXACT 21 JOINT HIERARCHY & OFFSETS (BadgerKinematics.ts contract!) ---
    root = make_joint("Badger_Root", col, loc=(0.0, 0.0, 0.0))
    pelvis = make_joint("Badger_Pelvis", col, parent=root, loc=(0.0, 0.0, -0.20))

    add_sphere("Badger_Rump", col, m_black, pelvis, (0.0, 0.04, -0.06), (0.45, 0.39, 0.35), u=28, v=18)
    add_sphere("Badger_RumpMantle", col, m_silver, pelvis, (0.0, 0.21, -0.02), (0.39, 0.27, 0.31), u=24, v=16)

    # Studded leather WAIST BELT + brass buckle on pelvis (matches reference!)
    add_torus_prop("Badger_Belt", col, m_leather, pelvis, (0.0, 0.02, 0.11), (0.0, 0.0, 0.0), 0.44, 0.058, scale=(1.04, 0.94, 1.35))
    add_beveled_strap("Badger_BeltBuckle", col, m_brass, pelvis, (0.0, -0.41, 0.11), (0.20, 0.07, 0.18), bevel=0.022)
    add_beveled_strap("Badger_BeltInner", col, m_leather_dk, pelvis, (0.0, -0.425, 0.11), (0.11, 0.06, 0.10), bevel=0.014)
    for i in range(8):
        a = (2 * math.pi * i) / 8 + 0.35
        if abs(math.cos(a)) < 0.28 and math.sin(a) < 0:
            continue
        add_sphere(f"Badger_BeltStud_{i}", col, m_rivet, pelvis,
                   (math.cos(a) * 0.485, math.sin(a) * 0.435 + 0.02, 0.11), (0.026, 0.026, 0.026), u=10, v=8)

    # 2-segment bushy tail
    tail_base = make_joint("Badger_Tail_Base", col, parent=pelvis, loc=(0.0, 0.32, -0.10))
    add_sphere("Badger_TailCap", col, m_black, tail_base, (0, 0, 0), (0.16, 0.16, 0.16), u=18, v=12)
    add_limb("Badger_TailSeg0", col, m_black, tail_base, (0, 0, 0), (0, 0.30, -0.06), 0.175, 0.138, 18)
    add_sphere("Badger_TailStripe", col, m_white, tail_base, (0, 0.17, 0.07), (0.125, 0.20, 0.08), (-0.22, 0, 0), u=18, v=12)
    tail_tip = make_joint("Badger_Tail_Tip", col, parent=tail_base, loc=(0.0, 0.30, -0.06))
    add_limb("Badger_TailSeg1", col, m_black, tail_tip, (0, 0, 0), (0, 0.28, 0.04), 0.135, 0.070, 18)
    add_sphere("Badger_TailFluff", col, m_silver, tail_tip, (0, 0.24, 0.05), (0.10, 0.14, 0.075), u=14, v=10)

    # Hind legs
    for side, sx in (("L", 1.0), ("R", -1.0)):
        hip = make_joint(f"Badger_Hip_{side}", col, parent=pelvis, loc=(sx * 0.29, -0.02, -0.14))
        add_sphere(f"Badger_HipCap_{side}", col, m_black, hip, (0, 0, 0), (0.18, 0.18, 0.18), u=18, v=12)
        add_limb(f"Badger_Thigh_{side}", col, m_black, hip, (0, 0, 0), (0, -0.02, -0.28), 0.18, 0.142, 18)
        knee = make_joint(f"Badger_Knee_{side}", col, parent=hip, loc=(0.0, -0.02, -0.28))
        add_sphere(f"Badger_KneeCap_{side}", col, m_black, knee, (0, 0, 0), (0.138, 0.138, 0.138), u=16, v=12)
        add_limb(f"Badger_Shin_{side}", col, m_black, knee, (0, 0, 0), (0, -0.02, -0.24), 0.142, 0.120, 18)
        ankle = make_joint(f"Badger_Ankle_{side}", col, parent=knee, loc=(0.0, -0.02, -0.24))
        add_paw_4_claws(f"Badger_Foot_{side}", col, m_charcoal, m_claw, ankle, paw_scale=(0.145, 0.185, 0.092), claw_len=0.13)

    # Spine / chest + DIAGONAL STUDDED LEATHER HARNESS
    spine = make_joint("Badger_Spine", col, parent=pelvis, loc=(0.0, 0.0, 0.22))
    add_sphere("Badger_Torso", col, m_black, spine, (0, 0, 0.18), (0.49, 0.43, 0.49), u=30, v=20)
    add_sphere("Badger_Belly", col, m_charcoal, spine, (0, -0.14, 0.12), (0.39, 0.31, 0.41), u=24, v=16)
    add_sphere("Badger_BackMantle", col, m_white, spine, (0, 0.19, 0.21), (0.45, 0.32, 0.47), u=26, v=18)
    add_sphere("Badger_ShoulderMantle", col, m_white, spine, (0, 0.15, 0.47), (0.44, 0.30, 0.25), u=24, v=16)

    # Diagonal leather harness strap + buckle seated cleanly OUTSIDE torso
    add_torus_prop("Badger_Harness", col, m_leather, spine, (0.0, 0.0, 0.23), (0.08, 0.66, 0.0), 0.535, 0.056, scale=(1.05, 0.96, 1.24))
    add_beveled_strap("Badger_HarnessBuckle", col, m_brass, spine, (0.06, -0.495, 0.26), (0.17, 0.07, 0.15), (0.08, 0.66, 0.0), bevel=0.018)
    for k, (sx_r, sy_r, sz_r) in enumerate([(-0.22, -0.47, 0.08), (-0.08, -0.50, 0.17), (0.22, -0.45, 0.37)]):
        add_sphere(f"Badger_HStud_{k}", col, m_rivet, spine, (sx_r, sy_r, sz_r), (0.025, 0.025, 0.025), u=8, v=8)

    # Neck / head / fierce snout / brows / fangs / ears
    neck = make_joint("Badger_Neck", col, parent=spine, loc=(0.0, -0.08, 0.56))
    add_sphere("Badger_Head", col, m_black, neck, (0, -0.05, 0.22), (0.41, 0.43, 0.35), u=28, v=20)
    add_sphere("Badger_CrownWhite", col, m_white, neck, (0, 0.03, 0.40), (0.37, 0.39, 0.22), (0.18, 0, 0), u=26, v=16)
    add_sphere("Badger_CheekRuffL", col, m_charcoal, neck, (0.28, -0.14, 0.14), (0.13, 0.19, 0.12), u=16, v=12)
    add_sphere("Badger_CheekRuffR", col, m_charcoal, neck, (-0.28, -0.14, 0.14), (0.13, 0.19, 0.12), u=16, v=12)
    add_sphere("Badger_Snout", col, m_charcoal, neck, (0, -0.40, 0.16), (0.22, 0.25, 0.145), (0.10, 0, 0), u=22, v=16)
    add_sphere("Badger_Nose", col, m_nose, neck, (0, -0.625, 0.185), (0.105, 0.082, 0.078), u=18, v=12)

    for side, sx in (("R", -1.0), ("L", 1.0)):
        ear = make_joint(f"Badger_Ear_{side}", col, parent=neck, loc=(sx * 0.35, 0.02, 0.38))
        add_sphere(f"Badger_EarMesh_{side}", col, m_black, ear, (sx * 0.02, 0, 0.02), (0.105, 0.082, 0.115), u=16, v=12)
        add_sphere(f"Badger_EarRim_{side}", col, m_white, ear, (sx * 0.03, -0.02, 0.055), (0.072, 0.048, 0.058), u=12, v=8)
        add_sphere(f"Badger_Eye_{side}", col, m_eye, neck, (sx * 0.17, -0.395, 0.275), (0.078, 0.046, 0.078), u=16, v=12)
        add_sphere(f"Badger_Pupil_{side}", col, m_pupil, neck, (sx * 0.17, -0.435, 0.275), (0.040, 0.026, 0.044), u=12, v=10)
        add_sphere(f"Badger_Glint_{side}", col, m_glint, neck, (sx * 0.155, -0.455, 0.305), (0.018, 0.012, 0.018), u=8, v=8)
        # Fierce determined brow angle: slopes DOWN inward toward the nose!
        add_sphere(f"Badger_Brow_{side}", col, m_white, neck, (sx * 0.17, -0.395, 0.345), (0.130, 0.058, 0.042), (0, -sx * 0.38, sx * 0.16), u=16, v=10)
        # Upper curved fangs clearly visible
        add_curved_claw(f"Badger_Fang_{side}", col, m_fang, neck, (sx * 0.088, -0.515, 0.115), (-1.45, 0, 0), length=0.115, radius=0.030)

    jaw = make_joint("Badger_Jaw", col, parent=neck, loc=(0.0, -0.22, 0.03))
    add_sphere("Badger_JawMesh", col, m_black, jaw, (0, -0.18, -0.02), (0.185, 0.205, 0.072), u=18, v=12)
    add_sphere("Badger_Mouth", col, m_mouth, jaw, (0, -0.22, 0.022), (0.145, 0.125, 0.048), u=14, v=10)
    for sx in (-1.0, 1.0):
        add_curved_claw(f"Badger_LFang_{sx}", col, m_fang, jaw, (sx * 0.07, -0.30, 0.03), (1.42, 0, 0), length=0.075, radius=0.020)

    # Front arms + RIVETED LEATHER FOREARM BRACERS!
    upper_len, fore_len = 0.36, 0.34
    for side, sx in (("L", 1.0), ("R", -1.0)):
        shoulder = make_joint(f"Badger_Shoulder_{side}", col, parent=spine, loc=(sx * 0.44, -0.08, 0.34))
        add_sphere(f"Badger_ShoulderCap_{side}", col, m_black, shoulder, (0, 0, 0), (0.19, 0.19, 0.19), u=18, v=12)
        add_sphere(f"Badger_ShoulderMantle_{side}", col, m_white, shoulder, (sx * 0.04, 0.08, 0.06), (0.15, 0.15, 0.12), u=14, v=10)
        add_limb(f"Badger_UpperArm_{side}", col, m_black, shoulder, (0, 0, 0), (0, 0, -upper_len), 0.168, 0.140, 18)
        elbow = make_joint(f"Badger_Elbow_{side}", col, parent=shoulder, loc=(0.0, 0.0, -upper_len))
        add_sphere(f"Badger_ElbowCap_{side}", col, m_black, elbow, (0, 0, 0), (0.138, 0.138, 0.138), u=16, v=12)
        add_limb(f"Badger_ForeArm_{side}", col, m_charcoal, elbow, (0, 0, 0), (0, 0, -fore_len), 0.140, 0.118, 18)
        # Riveted brown leather forearm bracer
        add_limb(f"Badger_Bracer_{side}", col, m_leather, elbow, (0, 0, -0.09), (0, 0, -0.29), 0.152, 0.136, 18)
        add_torus_prop(f"Badger_BracerRim_{side}", col, m_leather_dk, elbow, (0, 0, -0.10), (0, 0, 0), 0.152, 0.020)
        for k in range(3):
            a = k * (math.pi * 0.65) - 0.5
            add_sphere(f"Badger_BStud_{side}_{k}", col, m_rivet, elbow, (math.cos(a) * 0.156, math.sin(a) * 0.156, -0.19), (0.022, 0.022, 0.022), u=8, v=8)
        wrist = make_joint(f"Badger_Wrist_{side}", col, parent=elbow, loc=(0.0, 0.0, -fore_len))
        add_paw_4_claws(f"Badger_Hand_{side}", col, m_charcoal, m_claw, wrist, paw_scale=(0.155, 0.18, 0.102), claw_len=0.165)

    # Export
    out_glb = os.path.join(OUT_DIR, "honey_badger.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in col.objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", use_selection=True, export_yup=True, export_apply=False)

    # Studio render preview
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 720
    out_png = os.path.join(RENDER_DIR, "honey_badger_mcp.png")
    scene.render.filepath = out_png
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_lin("#86C8EE")
        bg.inputs["Strength"].default_value = 0.85
    for nm, lt, loc, rot, en in [("Key", "SUN", (4, -5, 6), (0.9, 0.1, 0.5), 3.0), ("Rim", "AREA", (-4, 4, 4), (1.0, 0, -2.2), 180.0)]:
        ld = bpy.data.lights.new(nm, type=lt); ld.energy = en
        lo = bpy.data.objects.new(nm, ld); lo.location = loc; lo.rotation_euler = rot
        scene.collection.objects.link(lo)
    cd = bpy.data.cameras.new("Cam"); cd.lens = 42
    co = bpy.data.objects.new("Cam", cd); co.location = (1.55, -3.5, 0.72)
    co.rotation_euler = (Vector((0, 0, 0.16)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(co); scene.camera = co
    bpy.ops.render.render(write_still=True)

    return {"badger_bytes": os.path.getsize(out_glb), "joints": sum(1 for o in col.objects if o.type == "EMPTY"), "render": out_png}


if __name__ == "__main__":
    result = build_upgraded_badger()
