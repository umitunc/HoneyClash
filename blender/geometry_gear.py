"""Warrior Bee gear: aviator helmet, goggles, leather harness, honeycomb shield & honey dipper."""

import math
import bpy
import bmesh
from mathutils import Vector, Euler

from mesh_utils import add_uv_sphere, add_tube, add_cylinder, add_torus, assign_mat, set_smooth, link_obj


def _build_helmet_and_goggles(col, mats) -> list:
    objs = []

    # 1. Aviator Helmet Dome (upper & back shell hugging the head)
    mesh = bpy.data.meshes.new("Gear_Helmet")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=44, v_segments=26, radius=1.0, calc_uvs=True)
    # Trim lower-front face opening cleanly while keeping ear/cheek guards!
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        # Open the face window (front -Y and below brow line z < 0.22)
        if c.y < -0.10 and c.z < 0.28:
            to_del.append(f)
        # Trim very bottom neck opening
        elif c.z < -0.35:
            to_del.append(f)
    bmesh.ops.delete(bm, geom=to_del, context="FACES")
    bm.to_mesh(mesh)
    bm.free()

    helmet = bpy.data.objects.new("Gear_Helmet", mesh)
    helmet.location = (0.0, 0.02, 1.41)
    helmet.scale = (0.615, 0.585, 0.585)
    assign_mat(helmet, mats["helmet"])
    set_smooth(helmet)
    link_obj(helmet, col)
    solid = helmet.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.055
    solid.offset = 1.0
    objs.append(helmet)

    # Raised center helmet seam crest
    seam = add_tube(
        "Gear_HelmetSeam", col, mats["helmet"],
        points=[
            (0.0, -0.50, 1.68),
            (0.0, -0.34, 1.92),
            (0.0, 0.02, 2.02),
            (0.0, 0.42, 1.88),
            (0.0, 0.62, 1.48),
        ],
        radii=[0.026, 0.032, 0.034, 0.030, 0.022], segments=10,
    )
    objs.append(seam)

    # Brow rim trim along front edge of helmet
    brow_rim = add_tube(
        "Gear_HelmetRim", col, mats["helmet"],
        points=[
            (-0.56, -0.18, 1.46),
            (-0.42, -0.44, 1.59),
            (0.0, -0.55, 1.64),
            (0.42, -0.44, 1.59),
            (0.56, -0.18, 1.46),
        ],
        radii=[0.032, 0.036, 0.038, 0.036, 0.032], segments=12,
    )
    objs.append(brow_rim)

    # Right chin strap + metallic silver buckle (-X side, hugging cheek cleanly!)
    strap_r = add_tube(
        "Gear_ChinStrap_R", col, mats["leather"],
        points=[(-0.56, -0.12, 1.38), (-0.54, -0.17, 1.20), (-0.49, -0.20, 1.02)],
        radii=[0.036, 0.034, 0.030], segments=12,
    )
    # Silver rectangular buckle seated directly on the chin strap
    buckle = add_torus(
        "Gear_ChinBuckle", col, mats["silver"],
        loc=(-0.51, -0.20, 1.07),
        rot=(0.12, 1.45, -0.22),
        major_radius=0.052, minor_radius=0.015, major_seg=4, minor_seg=10,
    )
    # Left hanging ear flap (+X side, hugging cheek cleanly!)
    flap_l = add_tube(
        "Gear_EarFlap_L", col, mats["leather"],
        points=[(0.56, -0.10, 1.38), (0.54, -0.14, 1.18), (0.49, -0.17, 1.02)],
        radii=[0.040, 0.035, 0.020], segments=12,
    )
    objs.extend([strap_r, buckle, flap_l])

    # 2. Aviator Goggles mounted snugly on helmet forehead
    # Dark leather strap hugging the helmet dome tightly all the way around
    goggle_strap = add_torus(
        "Gear_GoggleStrap", col, mats["leather"],
        loc=(0.0, 0.02, 1.66),
        rot=(0.34, 0.0, 0.0),
        major_radius=0.565, minor_radius=0.038, major_seg=44, minor_seg=12,
    )
    goggle_strap.scale = (1.02, 0.96, 1.12)
    objs.append(goggle_strap)

    # Center bridge between the two goggle lenses
    bridge = add_tube(
        "Gear_GoggleBridge", col, mats["leather"],
        points=[(-0.10, -0.52, 1.81), (0.0, -0.55, 1.82), (0.10, -0.52, 1.81)],
        radii=[0.036, 0.038, 0.036], segments=10,
    )
    objs.append(bridge)

    for side, sx in (("R", -1.0), ("L", 1.0)):
        gx, gy, gz = sx * 0.23, -0.49, 1.81
        grot = (1.22, 0.0, -sx * 0.34)
        # Outer bronze bezel ring
        rim = add_torus(
            f"Gear_GoggleRim_{side}", col, mats["bronze"],
            loc=(gx, gy, gz), rot=grot,
            major_radius=0.165, minor_radius=0.040, major_seg=32, minor_seg=14,
        )
        rim.scale = (1.08, 0.92, 1.15)
        # Inner dark bronze bevel
        inner_rim = add_torus(
            f"Gear_GoggleInner_{side}", col, mats["leather"],
            loc=(gx, gy - 0.01, gz), rot=grot,
            major_radius=0.135, minor_radius=0.022, major_seg=28, minor_seg=10,
        )
        inner_rim.scale = (1.08, 0.92, 1.0)
        # Sky-blue reflective glass dome lens
        lens = add_uv_sphere(
            f"Gear_GoggleLens_{side}", col, mats["goggle_lens"],
            loc=(gx, gy - 0.018, gz),
            scale=(0.155, 0.135, 0.055),
            rot=grot,
            segments=28, rings=14,
        )
        objs.extend([rim, inner_rim, lens])
        # Metallic bronze side goggle hinge bolt
        bolt = add_cylinder(
            f"Gear_GoggleBolt_{side}", col, mats["silver"],
            loc=(sx * 0.44, -0.34, 1.79), rot=(0.0, math.pi * 0.5, -sx * 0.4),
            radius1=0.028, radius2=0.028, depth=0.04, segments=12,
        )
        objs.append(bolt)

    # Brow metallic helmet rivets
    for i, rx in enumerate((-0.34, -0.18, 0.18, 0.34)):
        riv = add_uv_sphere(
            f"Gear_HelmetRivet_{i}", col, mats["bronze"],
            loc=(rx, -0.49 + abs(rx) * 0.30, 1.615 - abs(rx) * 0.12),
            scale=(0.018, 0.018, 0.018), segments=10, rings=8,
        )
        objs.append(riv)

    return objs


def _build_leather_harness(col, mats) -> list:
    """Crossed chestnut leather chest armor straps + golden hexagonal honeycomb medallion."""
    objs = []
    # Diagonal X-straps across chest
    for idx, sx in enumerate((-1.0, 1.0)):
        strap = add_tube(
            f"Gear_HarnessStrap_{idx}", col, mats["leather"],
            points=[
                (sx * 0.28, -0.14, 0.86),
                (sx * 0.14, -0.32, 0.72),
                (0.0, -0.36, 0.62),
                (-sx * 0.18, -0.31, 0.50),
                (-sx * 0.34, -0.10, 0.44),
            ],
            radii=[0.045, 0.048, 0.050, 0.048, 0.044], segments=10,
        )
        objs.append(strap)

    # Waist leather belt hugging the torso snugly
    belt = add_torus(
        "Gear_HarnessBelt", col, mats["leather"],
        loc=(0.0, 0.08, 0.50),
        rot=(0.15, 0.0, 0.0),
        major_radius=0.355, minor_radius=0.036, major_seg=32, minor_seg=10,
    )
    objs.append(belt)

    # Central golden hexagonal honeycomb emblem on chest
    emblem_frame = add_cylinder(
        "Gear_ChestEmblemFrame", col, mats["shield_gold"],
        loc=(0.0, -0.375, 0.62),
        rot=(1.42, 0.0, 0.0),
        radius1=0.125, radius2=0.115, depth=0.055, segments=6,
    )
    emblem_core = add_cylinder(
        "Gear_ChestEmblemCore", col, mats["honey_cell_bright"],
        loc=(0.0, -0.395, 0.62),
        rot=(1.42, 0.0, 0.0),
        radius1=0.085, radius2=0.082, depth=0.045, segments=6,
    )
    objs.extend([emblem_frame, emblem_core])

    # Brass rivets on straps
    for i, (rx, ry, rz) in enumerate([(-0.22, -0.26, 0.78), (0.22, -0.26, 0.78), (-0.24, -0.26, 0.50), (0.24, -0.26, 0.50)]):
        stud = add_uv_sphere(
            f"Gear_HarnessStud_{i}", col, mats["bronze"],
            loc=(rx, ry, rz), scale=(0.024, 0.024, 0.024), segments=10, rings=8,
        )
        objs.append(stud)
    return objs


def _build_honeycomb_shield(col, mats) -> list:
    """Heater shield with golden beveled frame, 3D extruded honeycomb cells & dripping honey."""
    objs = []
    # Build all shield geometry centered at local (0,0,0), then position at right hand!
    shield_pivot = (-0.70, -0.44, 0.56)
    shield_rot = (0.12, -0.18, 0.55)

    def _place(obj, local_loc=(0, 0, 0), local_rot=(0, 0, 0)):
        rot_m = Euler(shield_rot, "XYZ").to_matrix()
        obj.location = Vector(shield_pivot) + rot_m @ Vector(local_loc)
        obj.rotation_euler = (rot_m @ Euler(local_rot, "XYZ").to_matrix()).to_euler("XYZ")

    # 1. Outer kite/heater shield perimeter curve (in X-Z plane, facing -Y)
    outline_2d = [
        (0.00, 0.44),   # top peak
        (0.32, 0.34),   # top-left corner
        (0.34, 0.06),   # mid-left
        (0.24, -0.24),  # lower-left
        (0.00, -0.45),  # bottom point
        (-0.24, -0.24), # lower-right
        (-0.34, 0.06),  # mid-right
        (-0.32, 0.34),  # top-right corner
    ]

    # Solid shield backing plate
    mesh = bpy.data.meshes.new("Gear_ShieldBase")
    bm = bmesh.new()
    front_v = [bm.verts.new((x, -0.04, z)) for x, z in outline_2d]
    back_v = [bm.verts.new((x * 0.94, 0.05, z * 0.94)) for x, z in outline_2d]
    bm.faces.new(front_v)
    bm.faces.new(list(reversed(back_v)))
    n = len(outline_2d)
    for i in range(n):
        inext = (i + 1) % n
        bm.faces.new((front_v[i], back_v[i], back_v[inext], front_v[inext]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    base = bpy.data.objects.new("Gear_ShieldBase", mesh)
    assign_mat(base, mats["shield_gold"])
    set_smooth(base)
    link_obj(base, col)
    _place(base)
    objs.append(base)

    # Thick golden beveled outer rim tube
    rim_pts = [(x, -0.05, z) for x, z in outline_2d] + [(outline_2d[0][0], -0.05, outline_2d[0][1])]
    rim = add_tube(
        "Gear_ShieldRim", col, mats["shield_gold"],
        points=rim_pts, radii=[0.046] * len(rim_pts), segments=12, cap_ends=False,
    )
    _place(rim)
    objs.append(rim)

    # 3D extruded hexagonal honeycomb cells tiled tightly inside the shield face!
    hex_r = 0.095
    dx = hex_r * 1.66
    dz = hex_r * 1.84
    cell_idx = 0
    for row in range(-2, 3):
        for col_i in range(-2, 3):
            cx = col_i * dx + (dx * 0.5 if row % 2 != 0 else 0.0)
            cz = row * dz * 0.85
            max_x = 0.27 if cz > -0.05 else max(0.06, 0.27 * (1.0 - (-0.05 - cz) / 0.42))
            if abs(cx) > max_x or cz > 0.31 or cz < -0.34:
                continue
            mat_cell = mats["honey_cell_bright"] if (row + col_i) % 2 == 0 else mats["honey_cell"]
            cell = add_cylinder(
                f"Gear_ShieldHex_{cell_idx:02d}", col, mat_cell,
                radius1=hex_r * 0.94, radius2=hex_r * 0.86, depth=0.055, segments=6,
            )
            _place(cell, local_loc=(cx, -0.058, cz), local_rot=(math.pi * 0.5, 0.0, 0.0))
            objs.append(cell)
            cell_idx += 1

    # Dual glossy dripping honey oozing down the lower-right edge of the shield + droplets!
    drip1 = add_tube(
        "Gear_ShieldHoneyDrip", col, mats["honey_liquid"],
        points=[(0.26, -0.075, -0.08), (0.28, -0.085, -0.22), (0.27, -0.085, -0.37)],
        radii=[0.042, 0.028, 0.048], segments=14,
    )
    drip2 = add_tube(
        "Gear_ShieldHoneyDrip2", col, mats["honey_liquid"],
        points=[(0.18, -0.075, -0.22), (0.19, -0.082, -0.32), (0.18, -0.082, -0.40)],
        radii=[0.032, 0.020, 0.034], segments=12,
    )
    _place(drip1)
    _place(drip2)
    objs.extend([drip1, drip2])

    # Back leather handle strap
    handle = add_tube(
        "Gear_ShieldHandle", col, mats["leather"],
        points=[(0.0, 0.04, 0.14), (0.0, 0.14, 0.0), (0.0, 0.04, -0.14)],
        radii=[0.032, 0.034, 0.032], segments=10,
    )
    _place(handle)
    objs.append(handle)

    return objs


def _build_honey_dipper(col, mats) -> list:
    """Turned wooden honey dipper staff with grooved rings, glowing honey cap & drips."""
    objs = []
    # Positioned in left hand (+X side), angled dynamically up and outward!
    base_pt = Vector((0.62, -0.30, 0.36))
    axis = Vector((0.46, -0.10, 0.88)).normalized()
    rot_q = Vector((0, 0, 1)).rotation_difference(axis)
    rot_e = rot_q.to_euler("XYZ")

    def _along(dist: float, offset=(0, 0, 0)) -> Vector:
        return base_pt + axis * dist + rot_q @ Vector(offset)

    # Wooden shaft
    shaft = add_tube(
        "Gear_DipperShaft", col, mats["wood"],
        points=[_along(0.0), _along(0.55), _along(1.05)],
        radii=[0.040, 0.044, 0.052], segments=16,
    )
    objs.append(shaft)

    # Spherical wooden pommel at bottom end
    pommel = add_uv_sphere(
        "Gear_DipperPommel", col, mats["wood"],
        loc=_along(-0.04), scale=(0.088, 0.088, 0.088), segments=18, rings=12,
    )
    objs.append(pommel)

    # 6 stacked grooved dipper rings forming the iconic honey-dipper bulb!
    ring_specs = [
        (0.98, 0.125, 0.038),
        (1.05, 0.165, 0.040),
        (1.12, 0.185, 0.042),
        (1.19, 0.175, 0.042),
        (1.26, 0.150, 0.040),
        (1.32, 0.110, 0.036),
    ]
    for idx, (d, maj_r, min_r) in enumerate(ring_specs):
        ring = add_torus(
            f"Gear_DipperRing_{idx}", col, mats["wood"],
            loc=_along(d), rot=rot_e,
            major_radius=maj_r, minor_radius=min_r, major_seg=28, minor_seg=12,
        )
        objs.append(ring)

    # Core cylinder inside the dipper rings
    core = add_cylinder(
        "Gear_DipperCore", col, mats["wood"],
        loc=_along(1.15), rot=rot_e,
        radius1=0.11, radius2=0.095, depth=0.38, segments=18,
    )
    objs.append(core)

    # Glowing thick liquid honey coating the top-outer half of the dipper!
    honey_cap = add_uv_sphere(
        "Gear_DipperHoneyCap", col, mats["honey_liquid"],
        loc=_along(1.24, (0.06, -0.02, 0.0)),
        scale=(0.175, 0.165, 0.175), rot=rot_e, segments=26, rings=16,
    )
    objs.append(honey_cap)

    # 3 elongated viscous honey drips hanging straight down (-Z gravity!)
    top_pos = _along(1.22, (0.08, -0.02, 0.0))
    drip_specs = [
        (top_pos + Vector((0.06, -0.04, -0.02)), 0.42, 0.052),
        (top_pos + Vector((-0.04, -0.09, -0.08)), 0.28, 0.040),
        (top_pos + Vector((0.14, 0.02, -0.06)), 0.24, 0.036),
    ]
    for idx, (start, length, tip_r) in enumerate(drip_specs):
        drip = add_tube(
            f"Gear_DipperDrip_{idx}", col, mats["honey_liquid"],
            points=[
                start,
                start + Vector((0, 0, -length * 0.45)),
                start + Vector((0, 0, -length * 0.85)),
                start + Vector((0, 0, -length)),
            ],
            radii=[tip_r * 0.85, tip_r * 0.42, tip_r * 1.05, tip_r * 0.35],
            segments=12,
        )
        objs.append(drip)

    # Floating magical golden honey droplets around the dipper
    for idx, off in enumerate([(0.24, -0.05, -0.28), (-0.18, -0.10, 0.10), (0.28, 0.04, 0.05), (0.16, -0.12, -0.48)]):
        drop = add_uv_sphere(
            f"Gear_HoneyDrop_{idx}", col, mats["honey_liquid"],
            loc=top_pos + Vector(off), scale=(0.026, 0.026, 0.034), segments=10, rings=8,
        )
        objs.append(drop)

    return objs


def build_bee_gear(col, mats) -> dict:
    return {
        "helmet": _build_helmet_and_goggles(col, mats),
        "harness": _build_leather_harness(col, mats),
        "shield": _build_honeycomb_shield(col, mats),
        "dipper": _build_honey_dipper(col, mats),
    }
