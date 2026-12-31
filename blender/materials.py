"""PBR & stylized cartoon materials for the Warrior Bee model (vibrant studio palette)."""

import bpy


def _hex_rgba(h: str, alpha: float = 1.0) -> tuple:
    h = h.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), alpha)


def _new_mat(name: str) -> tuple:
    old = bpy.data.materials.get(name)
    if old is not None:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (200, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf


def _set_input(bsdf, name: str, val):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = val


def _add_noise_bump(nt, bsdf, scale: float = 18.0, strength: float = 0.08, detail: float = 5.0):
    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    texcoord.location = (-600, -260)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-400, -260)
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = detail
    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-160, -260)
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.015
    nt.links.new(texcoord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def build_all_materials(textures: dict) -> dict:
    mats = {}

    # 1. Bee Head / Face (Image Texture so both Blender & Three.js GLB render identically!)
    mat, nt, bsdf = _new_mat("Mat_BeeFace")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-260, 140)
    tex.image = textures["face"]
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    _set_input(bsdf, "Roughness", 0.48)
    _set_input(bsdf, "Sheen Weight", 0.30)
    _add_noise_bump(nt, bsdf, scale=50.0, strength=0.025)
    mats["face"] = mat

    # 2. Bee Striped Abdomen (Image Texture with fuzzy bee bands for 100% GLB parity!)
    mat, nt, bsdf = _new_mat("Mat_BeeStripes")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-260, 140)
    tex.image = textures["stripes"]
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    _set_input(bsdf, "Roughness", 0.54)
    _set_input(bsdf, "Sheen Weight", 0.42)
    _add_noise_bump(nt, bsdf, scale=60.0, strength=0.055)
    mats["stripes"] = mat

    # 3. Dark Chocolate Brown (limbs, antennae, eyebrows, stinger, forehead tuft)
    mat, nt, bsdf = _new_mat("Mat_BeeBrown")
    _set_input(bsdf, "Base Color", _hex_rgba("#381808"))
    _set_input(bsdf, "Roughness", 0.40)
    _set_input(bsdf, "Sheen Weight", 0.18)
    mats["brown"] = mat

    # 4. Fluffy Cream-Golden Neck Fur Collar
    mat, nt, bsdf = _new_mat("Mat_FurCollar")
    _set_input(bsdf, "Base Color", _hex_rgba("#F5CF64"))
    _set_input(bsdf, "Roughness", 0.68)
    _set_input(bsdf, "Sheen Weight", 0.60)
    _add_noise_bump(nt, bsdf, scale=38.0, strength=0.14)
    mats["fur"] = mat

    # 5. Aviator Helmet (rich golden-ochre worn leather)
    mat, nt, bsdf = _new_mat("Mat_Helmet")
    _set_input(bsdf, "Base Color", _hex_rgba("#CC7D18"))
    _set_input(bsdf, "Roughness", 0.34)
    _set_input(bsdf, "Metallic", 0.16)
    _set_input(bsdf, "Coat Weight", 0.32)
    _add_noise_bump(nt, bsdf, scale=30.0, strength=0.07)
    mats["helmet"] = mat

    # 6. Chestnut Leather Harness & Chin Straps
    mat, nt, bsdf = _new_mat("Mat_LeatherHarness")
    _set_input(bsdf, "Base Color", _hex_rgba("#6E3714"))
    _set_input(bsdf, "Roughness", 0.42)
    _add_noise_bump(nt, bsdf, scale=34.0, strength=0.09)
    mats["leather"] = mat

    # 7. Golden Warrior Gloves
    mat, nt, bsdf = _new_mat("Mat_Gloves")
    _set_input(bsdf, "Base Color", _hex_rgba("#E89214"))
    _set_input(bsdf, "Roughness", 0.36)
    _add_noise_bump(nt, bsdf, scale=30.0, strength=0.05)
    mats["gloves"] = mat

    # 8. Brass / Bronze Goggle Rims & Studs
    mat, nt, bsdf = _new_mat("Mat_BronzeRim")
    _set_input(bsdf, "Base Color", _hex_rgba("#C89436"))
    _set_input(bsdf, "Metallic", 0.78)
    _set_input(bsdf, "Roughness", 0.25)
    mats["bronze"] = mat

    # 9. Silver Buckle
    mat, nt, bsdf = _new_mat("Mat_SilverBuckle")
    _set_input(bsdf, "Base Color", _hex_rgba("#C4C0B8"))
    _set_input(bsdf, "Metallic", 0.88)
    _set_input(bsdf, "Roughness", 0.22)
    mats["silver"] = mat

    # 10. Aviator Goggle Reflective Sky-Blue Lens
    mat, nt, bsdf = _new_mat("Mat_GoggleGlass")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-250, 120)
    tex.image = textures["goggle"]
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    _set_input(bsdf, "Roughness", 0.05)
    _set_input(bsdf, "Coat Weight", 1.0)
    _set_input(bsdf, "Coat Roughness", 0.03)
    mats["goggle_lens"] = mat

    # 11. Eyes & Mouth
    mat, nt, bsdf = _new_mat("Mat_EyeWhite")
    _set_input(bsdf, "Base Color", _hex_rgba("#FFFFFF"))
    _set_input(bsdf, "Roughness", 0.12)
    _set_input(bsdf, "Coat Weight", 0.6)
    mats["eye_white"] = mat

    mat, nt, bsdf = _new_mat("Mat_EyeIris")
    _set_input(bsdf, "Base Color", _hex_rgba("#4A1E08"))
    _set_input(bsdf, "Roughness", 0.08)
    _set_input(bsdf, "Coat Weight", 0.85)
    mats["eye_iris"] = mat

    mat, nt, bsdf = _new_mat("Mat_EyePupil")
    _set_input(bsdf, "Base Color", _hex_rgba("#0E0502"))
    _set_input(bsdf, "Roughness", 0.06)
    _set_input(bsdf, "Coat Weight", 1.0)
    mats["eye_pupil"] = mat

    mat, nt, bsdf = _new_mat("Mat_Teeth")
    _set_input(bsdf, "Base Color", _hex_rgba("#FCF9F2"))
    _set_input(bsdf, "Roughness", 0.16)
    mats["teeth"] = mat

    mat, nt, bsdf = _new_mat("Mat_MouthInner")
    _set_input(bsdf, "Base Color", _hex_rgba("#2B0F04"))
    _set_input(bsdf, "Roughness", 0.60)
    mats["mouth_inner"] = mat

    # 12. Translucent Veined Wings
    mat, nt, bsdf = _new_mat("Mat_Wing")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-260, 120)
    tex.image = textures["wing"]
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    _set_input(bsdf, "Roughness", 0.12)
    _set_input(bsdf, "Coat Weight", 0.75)
    _set_input(bsdf, "Emission Color", _hex_rgba("#AEE2F8"))
    _set_input(bsdf, "Emission Strength", 0.08)
    if hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    if hasattr(mat, "surface_render_method"):
        mat.surface_render_method = "BLENDED"
    mats["wing"] = mat

    # 13. Shield Gold Frame & Rich Glowing Honeycomb Cells
    mat, nt, bsdf = _new_mat("Mat_ShieldGold")
    _set_input(bsdf, "Base Color", _hex_rgba("#F5B018"))
    _set_input(bsdf, "Metallic", 0.28)
    _set_input(bsdf, "Roughness", 0.24)
    _set_input(bsdf, "Coat Weight", 0.55)
    mats["shield_gold"] = mat

    mat, nt, bsdf = _new_mat("Mat_HoneycombCell")
    _set_input(bsdf, "Base Color", _hex_rgba("#DC6B04"))
    _set_input(bsdf, "Roughness", 0.12)
    _set_input(bsdf, "Coat Weight", 0.95)
    _set_input(bsdf, "Emission Color", _hex_rgba("#F07800"))
    _set_input(bsdf, "Emission Strength", 0.20)
    mats["honey_cell"] = mat

    mat, nt, bsdf = _new_mat("Mat_HoneycombBright")
    _set_input(bsdf, "Base Color", _hex_rgba("#FFA208"))
    _set_input(bsdf, "Roughness", 0.10)
    _set_input(bsdf, "Coat Weight", 1.0)
    _set_input(bsdf, "Emission Color", _hex_rgba("#FFB008"))
    _set_input(bsdf, "Emission Strength", 0.28)
    mats["honey_cell_bright"] = mat

    # 14. Glowing Dripping Liquid Honey (rich golden-amber!)
    mat, nt, bsdf = _new_mat("Mat_HoneyLiquid")
    _set_input(bsdf, "Base Color", _hex_rgba("#FFB40A"))
    _set_input(bsdf, "Roughness", 0.04)
    _set_input(bsdf, "Coat Weight", 1.0)
    _set_input(bsdf, "Coat Roughness", 0.02)
    _set_input(bsdf, "Emission Color", _hex_rgba("#FF9E00"))
    _set_input(bsdf, "Emission Strength", 0.38)
    mats["honey_liquid"] = mat

    # 15. Turned Wood Honey Dipper Staff
    mat, nt, bsdf = _new_mat("Mat_WoodStaff")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-250, 120)
    tex.image = textures["wood"]
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    _set_input(bsdf, "Roughness", 0.38)
    _add_noise_bump(nt, bsdf, scale=26.0, strength=0.06)
    mats["wood"] = mat

    return mats
