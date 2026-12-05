"""Build the 3D Room mannequin (frontend/assets/mannequin.glb + mannequin.json).

Requires Blender 5.2+ with the MPFB extension and the MakeHuman system assets pack (CC0).
Run from the project root:

    blender -b --python tools/build-mannequin.py -- frontend/assets

What it does:
  1. Creates a MakeHuman body (female base, average age, mixed ancestry) in a relaxed standing pose.
  2. Bakes one shape key per adjustable dimension (male, weight, bust, waist, hips, shoulders, torso length),
     each as the difference from the base, so the browser can mix them.
  3. Measures every shape (girths, widths, height) so the browser can solve shape amounts
     that match centimetre measurements.
  4. Writes the GLB (body, eyes, eyebrows, eyelashes, three hairstyles) and the measurement sidecar.

All MakeHuman assets used are CC0.
"""

import bpy
import json
import math
import os
import sys

import numpy as np
from mathutils import Matrix, Vector

from bl_ext.blender_org.mpfb.services import HumanService, LocationService, TargetService
from bl_ext.blender_org.mpfb.entities.objectproperties import HumanObjectProperties

OUT_DIR = os.path.abspath(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "frontend/assets")
ASSETS = LocationService.get_user_data()

BASE_MACROS = {
    "gender": 0.0, "age": 0.5, "muscle": 0.5, "weight": 0.5, "proportions": 0.5,
    "height": 0.5, "cupsize": 0.5, "firmness": 0.5,
}
BASE_RACE = {"asian": 1 / 3, "caucasian": 1 / 3, "african": 1 / 3}

# Shape key name -> (kind, name, value). Measurement targets are loaded at 0 and switched on per state.
STATES = {
    "male": ("macro", "gender", 1.0),
    "weight_up": ("macro", "weight", 1.0),
    "weight_down": ("macro", "weight", 0.0),
    "bust_up": ("target", "measure-bust-circ-incr", 1.0),
    "bust_down": ("target", "measure-bust-circ-decr", 1.0),
    "waist_up": ("target", "measure-waist-circ-incr", 1.0),
    "waist_down": ("target", "measure-waist-circ-decr", 1.0),
    "hips_up": ("target", "measure-hips-circ-incr", 1.0),
    "hips_down": ("target", "measure-hips-circ-decr", 1.0),
    "shoulders_up": ("target", "measure-shoulder-dist-incr", 1.0),
    "shoulders_down": ("target", "measure-shoulder-dist-decr", 1.0),
    "torso_up": ("target", "measure-napetowaist-dist-incr", 1.0),
    "torso_down": ("target", "measure-napetowaist-dist-decr", 1.0),
}

PROXIES = {
    "eyes": ("Eyes", "eyes/high-poly/high-poly.mhclo"),
    "eyebrows": ("Eyebrows", "eyebrows/eyebrow001/eyebrow001.mhclo"),
    "eyelashes": ("Eyelashes", "eyelashes/eyelashes01/eyelashes01.mhclo"),
    "hair_short": ("Hair", "hair/short02/short02.mhclo"),
    "hair_bob": ("Hair", "hair/bob02/bob02.mhclo"),
    "hair_ponytail": ("Hair", "hair/ponytail01/ponytail01.mhclo"),
}

TEXTURES = {
    "skin": ("skins/young_caucasian_female/young_lightskinned_female_diffuse.png", 1024),
    "eyes": ("eyes/materials/brown_eye.png", 256),
    "eyebrows": ("eyebrows/eyebrow001/eyebrow001.png", 256),
    "eyelashes": ("eyelashes/eyelashes01/eyelashes01.png", 256),
    "hair_short": ("hair/short02/short02_diffuse.png", 512),
    "hair_bob": ("hair/bob02/bob02_diffuse.png", 512),
    "hair_ponytail": ("hair/ponytail01/ponytail01_diffuse.png", 512),
}

# Body regions from the dominant rig bone; the browser uses them to cut garments.
REGIONS = {"head": 1, "torso": 2, "pelvis": 3, "upperarm": 4, "lowerarm": 5, "hand": 6, "thigh": 7, "calf": 8, "foot": 9}
ARM_REGIONS = {4, 5, 6}

LANDMARK_BONES = ["head", "neck_01", "spine_03", "pelvis", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r",
                  "hand_l", "hand_r", "thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r"]

ARM_ANGLE_FROM_VERTICAL = math.radians(22)


def region_of_bone(name):
    n = name.lower()
    if n.startswith(("head", "neck")):
        return REGIONS["head"]
    if n.startswith(("spine", "clavicle", "breast")):
        return REGIONS["torso"]
    if n.startswith("pelvis"):
        return REGIONS["pelvis"]
    if n.startswith("upperarm"):
        return REGIONS["upperarm"]
    if n.startswith("lowerarm"):
        return REGIONS["lowerarm"]
    if n.startswith(("hand", "thumb", "index", "middle", "ring", "pinky")):
        return REGIONS["hand"]
    if n.startswith("thigh"):
        return REGIONS["thigh"]
    if n.startswith("calf"):
        return REGIONS["calf"]
    if n.startswith(("foot", "ball", "toe")):
        return REGIONS["foot"]
    return REGIONS["torso"]


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)


def set_macros(basemesh, overrides):
    for key, value in {**BASE_MACROS, **overrides}.items():
        HumanObjectProperties.set_value(key, value, entity_reference=basemesh)
    for key, value in BASE_RACE.items():
        HumanObjectProperties.set_value(key, value, entity_reference=basemesh)
    TargetService.reapply_macro_details(basemesh)


def pose_arms(rig):
    """Lower the arms from MakeHuman's A-pose to a relaxed stance, rotating about the front axis."""
    for side, sign in (("l", 1.0), ("r", -1.0)):
        pb = rig.pose.bones["upperarm_" + side]
        head, tail = rig.matrix_world @ pb.head, rig.matrix_world @ pb.tail
        direction = (tail - head).normalized()
        current = direction.angle(Vector((0.0, 0.0, -1.0)))
        angle = current - ARM_ANGLE_FROM_VERTICAL
        if angle <= 0:
            continue
        # Rotating about +Y lowers an arm at +X (left); the right arm needs the opposite sign.
        rotation = Matrix.Translation(pb.head) @ Matrix.Rotation(sign * angle, 4, "Y") @ Matrix.Translation(-pb.head)
        pb.matrix = rotation @ pb.matrix
        bpy.context.view_layer.update()
        new_dir = (rig.matrix_world @ pb.tail - rig.matrix_world @ pb.head).normalized()
        if new_dir.angle(Vector((0.0, 0.0, -1.0))) > current:  # went up instead: flip
            pb.matrix = Matrix.Translation(pb.head) @ Matrix.Rotation(-2 * sign * angle, 4, "Y") @ Matrix.Translation(-pb.head) @ pb.matrix
            bpy.context.view_layer.update()


def evaluated_coords(obj):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = obj.evaluated_get(depsgraph).to_mesh()
    coords = np.empty(len(mesh.vertices) * 3, dtype=np.float64)
    mesh.vertices.foreach_get("co", coords)
    obj.evaluated_get(depsgraph).to_mesh_clear()
    return (np.array(obj.matrix_world) @ np.c_[coords.reshape(-1, 3), np.ones(len(coords) // 3)].T).T[:, :3]


def to_three(v):
    """Blender Z-up to glTF/three.js Y-up."""
    return [round(float(v[0]), 5), round(float(v[2]), 5), round(float(-v[1]), 5)]


def hull_perimeter(points):
    pts = sorted(set(points))
    if len(pts) < 3:
        return 0.0

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    hull = lower[:-1] + upper[:-1]
    return sum(math.dist(hull[i], hull[(i + 1) % len(hull)]) for i in range(len(hull)))


def girth_at(coords, edges, z):
    """Tape-measure girth (convex hull perimeter) of the non-arm body at height z."""
    a, b = coords[edges[:, 0]], coords[edges[:, 1]]
    crossing = (a[:, 2] - z) * (b[:, 2] - z) < 0
    a, b = a[crossing], b[crossing]
    t = (z - a[:, 2]) / (b[:, 2] - a[:, 2])
    points = a[:, :2] + (b[:, :2] - a[:, :2]) * t[:, None]
    return hull_perimeter([(round(p[0], 5), round(p[1], 5)) for p in points])


def scan(coords, edges, low, high, pick):
    best_z, best_g = None, None
    for z in np.arange(low, high, 0.004):
        g = girth_at(coords, edges, z)
        if g > 0 and (best_g is None or pick(g, best_g)):
            best_z, best_g = z, g
    return best_z, best_g


def measure(coords, torso_edges, regions, landmarks):
    hip_z = (landmarks["thigh_l"][2] + landmarks["thigh_r"][2]) / 2
    shoulder_z = (landmarks["upperarm_l"][2] + landmarks["upperarm_r"][2]) / 2
    neck_z = landmarks["neck_01"][2]
    hips_z, hips = scan(coords, torso_edges, hip_z - 0.10, hip_z + 0.06, lambda g, best: g > best)
    bust_z, bust = scan(coords, torso_edges, shoulder_z - 0.24, shoulder_z - 0.07, lambda g, best: g > best)
    waist_z, waist = scan(coords, torso_edges, hips_z + 0.08, bust_z - 0.06, lambda g, best: g < best)
    near_shoulder = np.abs(coords[:, 2] - shoulder_z) < 0.03
    not_hand = regions != REGIONS["hand"]
    xs = coords[near_shoulder & not_hand, 0]
    return {
        "height": round(float(coords[:, 2].max() - coords[:, 2].min()) * 100, 2),
        "bust": round(bust * 100, 2),
        "waist": round(waist * 100, 2),
        "hips": round(hips * 100, 2),
        "shoulders": round(float(xs.max() - xs.min()) * 100, 2),
        "torso": round((neck_z - hip_z) * 100, 2),
        "bustY": round(float(bust_z), 4), "waistY": round(float(waist_z), 4), "hipsY": round(float(hips_z), 4),
    }



def make_texture(key):
    rel, size = TEXTURES[key]
    image = bpy.data.images.load(os.path.join(ASSETS, rel))
    if max(image.size) > size:
        image.scale(size, size)
    if key == "skin":
        # Neutral grey detail map: the browser multiplies it by the chosen skin tone.
        px = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
        image.pixels.foreach_get(px)
        px = px.reshape(-1, 4)
        lum = px[:, :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
        lum = np.clip(lum / max(float(np.median(lum)), 1e-4) * 0.82, 0.0, 1.0)
        px[:, 0] = px[:, 1] = px[:, 2] = lum
        image.pixels.foreach_set(px.ravel())
        image.file_format = "JPEG"
        image.filepath_raw = os.path.join(OUT_DIR, "_skin.jpg")
        image.save()
    image.name = key
    return image


def make_material(name, image):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if name not in ("skin", "eyes"):
        links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.55 if name == "skin" else 0.45
    return mat


def bake_object(source, name, base_coords, state_coords, material, regions=None):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(depsgraph))
    mesh.name = name
    mesh.materials.clear()
    mesh.materials.append(material)
    mesh.vertices.foreach_set("co", base_coords.astype(np.float32).ravel())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if regions is not None:
        attr = mesh.attributes.new("_REGION", "FLOAT", "POINT")
        attr.data.foreach_set("value", regions.astype(np.float32))
    obj.shape_key_add(name="Basis")
    for key, coords in state_coords.items():
        if np.abs(coords - base_coords).max() < 1e-5:
            continue  # this shape does not move this part (e.g. waist vs. hair)
        sk = obj.shape_key_add(name=key)
        sk.data.foreach_set("co", coords.astype(np.float32).ravel())
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    clear_scene()

    macros = {**BASE_MACROS, "race": dict(BASE_RACE)}
    basemesh = HumanService.create_human(macro_detail_dict=macros)
    target_keys = {}
    for key, (kind, name, _) in STATES.items():
        if kind == "target":
            target_keys[key] = TargetService.load_target(basemesh, TargetService.target_full_path(name), weight=0.0, name=name)

    rig = HumanService.add_builtin_rig(basemesh, "game_engine")
    proxies = {}
    for key, (asset_type, rel) in PROXIES.items():
        proxies[key] = HumanService.add_mhclo_asset(os.path.join(ASSETS, rel), basemesh, asset_type=asset_type, subdiv_levels=0)
    pose_arms(rig)

    # Region per kept body vertex (mask modifier keeps "body" group vertices in their original order).
    body_group = basemesh.vertex_groups["body"].index
    bone_groups = {vg.index: region_of_bone(vg.name) for vg in basemesh.vertex_groups if vg.name in rig.data.bones}
    regions = []
    for v in basemesh.data.vertices:
        groups = {g.group: g.weight for g in v.groups}
        if body_group not in groups:
            continue
        weights = [(w, bone_groups[g]) for g, w in groups.items() if g in bone_groups]
        regions.append(max(weights)[1] if weights else REGIONS["torso"])
    regions = np.array(regions)

    def capture(state_key):
        set_macros(basemesh, {})
        for sk in target_keys.values():
            sk.value = 0.0
        if state_key:
            kind, name, value = STATES[state_key]
            if kind == "macro":
                set_macros(basemesh, {name: value})
            else:
                target_keys[state_key].value = value
        HumanService.refit(basemesh)
        bpy.context.view_layer.update()
        body = evaluated_coords(basemesh)
        parts = {key: evaluated_coords(obj) for key, obj in proxies.items()}
        landmarks = {b: list(rig.matrix_world @ rig.pose.bones[b].head) for b in LANDMARK_BONES}
        return body, parts, landmarks

    base_body, base_parts, base_landmarks = capture(None)
    assert len(base_body) == len(regions), (len(base_body), len(regions))

    # Edges of the non-arm body, for girth slicing.
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_mesh = basemesh.evaluated_get(depsgraph).to_mesh()
    edges = np.empty(len(eval_mesh.edges) * 2, dtype=np.int64)
    eval_mesh.edges.foreach_get("vertices", edges)
    basemesh.evaluated_get(depsgraph).to_mesh_clear()
    edges = edges.reshape(-1, 2)
    torso_edges = edges[~np.isin(regions[edges[:, 0]], list(ARM_REGIONS)) & ~np.isin(regions[edges[:, 1]], list(ARM_REGIONS))]

    sidecar = {
        "source": "MakeHuman / MPFB system assets (CC0). Built by tools/build-mannequin.py.",
        "units": {"lengths": "cm", "landmarks and *Y heights": "m (three.js Y-up)"},
        "regions": REGIONS,
        "shapes": list(STATES.keys()),
        "base": {"measures": measure(base_body, torso_edges, regions, base_landmarks),
                 "landmarks": {b: to_three(p) for b, p in base_landmarks.items()}},
        "deltas": {},
    }
    body_states, part_states = {}, {key: {} for key in proxies}
    for key in STATES:
        body, parts, landmarks = capture(key)
        body_states[key] = body
        for part_key, coords in parts.items():
            part_states[part_key][key] = coords
        m = measure(body, torso_edges, regions, landmarks)
        sidecar["deltas"][key] = {
            "measures": {k: round(m[k] - sidecar["base"]["measures"][k], 4) for k in m},
            "landmarks": {b: [round(a - c, 5) for a, c in zip(to_three(landmarks[b]), sidecar["base"]["landmarks"][b])]
                          for b in LANDMARK_BONES},
        }
        print("STATE", key, {k: sidecar["deltas"][key]["measures"][k] for k in ("height", "bust", "waist", "hips", "shoulders", "torso")})
    capture(None)

    materials = {key: make_material(key, make_texture(key)) for key in TEXTURES}
    exported = [bake_object(basemesh, "body", base_body, body_states, materials["skin"], regions)]
    for key, obj in proxies.items():
        exported.append(bake_object(obj, key, base_parts[key], part_states[key], materials[key]))

    bpy.ops.object.select_all(action="DESELECT")
    for obj in exported:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_DIR, "mannequin.glb"), export_format="GLB", use_selection=True,
        export_yup=True, export_apply=False, export_skins=False, export_animations=False,
        export_morph=True, export_morph_normal=False, export_try_sparse_sk=True, export_try_omit_sparse_sk=True,
        export_attributes=True, export_image_format="AUTO", export_jpeg_quality=82,
    )
    os.remove(os.path.join(OUT_DIR, "_skin.jpg"))
    with open(os.path.join(OUT_DIR, "mannequin.json"), "w", encoding="utf-8") as f:
        json.dump(sidecar, f, indent=1)
    print("BASE", sidecar["base"]["measures"])
    print("DONE", os.path.getsize(os.path.join(OUT_DIR, "mannequin.glb")))


main()
