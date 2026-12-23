"""Blockout kit: clay figures, glowing shapes, keyframe and camera helpers. Runs inside Blender 5.3.

Conventions: metres, Z up, a figure faces +Y at yaw 0. Figures move by keys on their root (place, walk, leap)
and are posed by splicing Mixamo clips (clip) with hand-keyed offsets on top (pose). Clips and offsets are
baked onto the armature the first time anything reads a figure (where, shoot).
A mannequin() is the asset-free stand-in for a figure(): built from primitives, posed with pose() alone, no clips.
"""
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

FPS = 24
START = 0.0          # sequence time of a shot's frame 1; set it per shot so several shots can film one choreography
MIXAMO = Path(__file__).resolve().parent.parent / 'assets' / 'mixamo'
# Optional, for flowers() and foliage(): VIDEO_TO_BLENDER points at a clone of the node-group library
# github.com/gokayfem/video-to-blender (MIT), tested at commit bfeca3ff77d1468f3f9c6a801342cb6286e3f6b1
NODES = Path(os.environ.get('VIDEO_TO_BLENDER', '')) / 'skills' / 'procedural-blender-nodes'


def F(sec):
    """Frame number for a sequence time in seconds (frame 1 is START)."""
    return 1 + int(round((sec - START) * FPS))


# ---------- materials and meshes ----------

def mat(name, color, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = 0.8
    if emit:
        p.inputs['Emission Color'].default_value = (*color, 1)
        p.inputs['Emission Strength'].default_value = emit
    return m


def clay(shade=0.5):
    """The shared grey clay of figures and set; `shade` gives a darker or lighter variant."""
    return bpy.data.materials.get(f'clay{shade:g}') or mat(f'clay{shade:g}', (shade, shade, shade * 1.04))


def _obj(name, bm, material, parent, loc):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if material:
        me.materials.append(material)
    ob.parent = parent
    ob.location = loc
    return ob


def box(name, size, material, parent=None, loc=(0, 0, 0), offset=(0, 0, 0)):
    """Box of `size`; `offset` shifts the mesh away from its origin so the origin can act as a joint."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0] + offset[0], v.co.y * size[1] + offset[1], v.co.z * size[2] + offset[2]))
    return _obj(name, bm, material, parent, loc)


def ball(name, radius, material, parent=None, loc=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=radius)
    return _obj(name, bm, material, parent, loc)


def cone(name, r1, r2, depth, material, parent=None, loc=(0, 0, 0)):
    """Cone or cylinder standing on its origin."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=r1, radius2=r2, depth=depth)
    for v in bm.verts:
        v.co.z += depth / 2
    return _obj(name, bm, material, parent, loc)


def ring(name, radius, width, material, loc=(0, 0, 0)):
    """Flat ring facing +Y. For bursts and shockwaves."""
    bm = bmesh.new()
    vs = [[bm.verts.new((r * math.cos(math.tau * i / 48), 0, r * math.sin(math.tau * i / 48))) for i in range(48)]
          for r in (radius, radius - width)]
    for i in range(48):
        bm.faces.new((vs[0][i - 1], vs[0][i], vs[1][i], vs[1][i - 1]))
    return _obj(name, bm, material, None, loc)


def empty(name, parent=None, loc=(0, 0, 0)):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    ob.location = loc
    return ob


def rod(name, p, q, r1, r2, material):
    """Tapered cylinder from point p (radius r1) to point q (radius r2). For roots and branches."""
    v = Vector(q) - Vector(p)
    ob = cone(name, r1, r2, v.length, material, loc=p)
    ob.rotation_euler = v.to_track_quat('Z', 'Y').to_euler()
    return ob


def dome(name, radii, material, holes=(), loose=None):
    """Inside of half an ellipsoid with radii (x, y, z), in 7.5 degree cells. Cells within (direction, degrees) of a
    hole are left out; cells within `loose` are split off into chunk objects, returned so they can be keyed away."""
    def pt(i, j):
        a, e = math.tau * i / 48, math.pi / 2 * j / 12
        return Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))
    shell, parts = bmesh.new(), {}
    for i in range(48):
        for j in range(12):
            corners = [pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j)]       # this order faces inward
            d = sum(corners, Vector()).normalized()
            if any(d.angle(Vector(h).normalized()) < math.radians(r) for h, r in holes):
                continue
            bm = shell
            if loose and d.angle(Vector(loose[0]).normalized()) < math.radians(loose[1]):
                bm = parts.setdefault((i // 3, j // 3), bmesh.new())
            bm.faces.new([bm.verts.new([c[n] * radii[n] for n in range(3)]) for c in corners])
    chunks = []
    for n, bm in enumerate(parts.values()):
        mid = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
        for v in bm.verts:
            v.co -= mid
        chunks.append(_obj(f'{name}Chunk{n}', bm, material, None, mid))
    _obj(name, shell, material, None, (0, 0, 0))
    return chunks


def _nodes(feature):
    """The node-group library's graph builder and its shape and scatter groups; None when it is not installed."""
    if not (NODES / 'library').is_dir():
        print(f'NOTE {feature} skipped: set VIDEO_TO_BLENDER to a clone of https://github.com/gokayfem/video-to-blender')
        return None
    if str(NODES) not in sys.path:
        sys.path.append(str(NODES))
    from nodekit.graph import Graph
    from library import scatter, shapes
    return Graph, shapes, scatter


def flowers(name, radius, material, size=0.3, density=0.2):
    """A floor of flower clumps on a disc of `radius` round the origin: NK Blossom heads scattered by NK Clumps."""
    lib = _nodes('flowers')
    if not lib:
        return None
    Graph, shapes, scatter = lib
    g = Graph(name, modifier=True, description='Clumps of flower heads on a disc')
    disc = g.node('GeometryNodeMeshCircle', props={'fill_type': 'NGON'}, Vertices=64, Radius=radius)
    head = g.group(shapes.blossom(), Size=size, Cup=0.4, **{'Centre Size': 0})
    field = g.group(scatter.clumps(), Surface=disc, Instance=head, **{
        'Clump Density': density, 'Clump Radius': 1.8, 'Members Min': 15, 'Members Max': 40, 'Random Tilt': 0.3,
        'Scale Min': 0.7, 'Scale Max': 1.3})
    g.output('Geometry', 'GEOMETRY', g.node('GeometryNodeSetMaterial', Geometry=field['Instances'], Material=material))
    ob = _obj(name, bmesh.new(), None, None, (0, 0, 0))
    ob.modifiers.new(name, 'NODES').node_group = g.finish()
    return ob


def foliage(obs, leaf, density):
    """Clothe mesh objects in leaves of the first one's material, `leaf` metres long and `density` per square metre:
    NK Foliage Mound."""
    lib = _nodes('foliage')
    if not lib:
        return
    Graph, shapes, _ = lib
    g = Graph('Foliage', modifier=True, description='The mesh clothed in leaves')
    mound = g.input('Geometry', 'GEOMETRY', desc='Mesh to clothe')
    grown = g.group(shapes.foliage_mound(), Mound=mound, Underside=-1.0, **{
        'Leaf Size': leaf, 'Leaf Density': density, 'Leaf Material': obs[0].active_material})
    g.output('Geometry', 'GEOMETRY', grown['Geometry'])
    tree = g.finish()
    for ob in obs:
        ob.modifiers.new('Foliage', 'NODES').node_group = tree


def lamp(name, color, energy, loc):
    ob = bpy.data.objects.new(name, bpy.data.lights.new(name, 'POINT'))
    ob.data.color, ob.data.energy, ob.location = color, energy, loc
    bpy.context.scene.collection.objects.link(ob)
    return ob


def sun(toward, energy):
    """Aim the scene's sun so its light arrives from direction `toward`."""
    ob = bpy.context.scene.objects['Sun']
    ob.rotation_euler = Vector(toward).to_track_quat('Z', 'Y').to_euler()
    ob.data.energy = energy


# ---------- keyframes ----------

def key(ob, sec, loc=None, rot=None, scale=None):
    f = F(sec)
    if loc is not None:
        ob.location = loc
        ob.keyframe_insert('location', frame=f)
    if rot is not None:
        ob.rotation_euler = [math.radians(a) for a in rot]
        ob.keyframe_insert('rotation_euler', frame=f)
    if scale is not None:
        ob.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
        ob.keyframe_insert('scale', frame=f)


def pop(ob, s0, s_peak, s1, scale):
    """Appear from nothing, peak, vanish. For sparks, flashes and blasts."""
    key(ob, s0, scale=0)
    key(ob, s_peak, scale=scale)
    key(ob, s1, scale=0)


# ---------- figures ----------

FIGS = []
ARM_L = ('LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand')
ARM_R = ('RightShoulder', 'RightArm', 'RightForeArm', 'RightHand')
UPPER = ('Spine', 'Neck', 'Head') + ARM_L + ARM_R
_REST = {}                                                  # X Bot's rest orientation per bone, armature space
_CLIPS = {}
_AXES = Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0)))          # figure axes (right, forward, up) in Mixamo armature space


def _fbx(name):
    f = MIXAMO / f'{name}.fbx'
    if not f.exists():
        raise FileNotFoundError(f'Missing Mixamo asset "{f.name}" in {MIXAMO}')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(f))
    return [o for o in bpy.data.objects if o not in before]


def figure(name, color, height=1.8, wings=False, blade=1.1):
    """Mixamo X Bot in clay with props on its bones. Returns a dict: key `root` to move it, animate it with clip()
    and pose(); `hips`, `head`, `sword`, `offhand`, `staff` (its tip) and `wings` are empties riding bones, for where()
    and scale keys. wings=True makes the boss (winged helm, long hair, prosthetic right arm, wings); otherwise a
    witch hat, a long robe and a staff in the left hand."""
    acc = mat(name + '_accent', color, emit=1.0)
    p = {'root': empty(name), 'clips': [], 'keys': {}, 'dirty': False}
    size = empty(name + '_size', p['root'])
    size.rotation_euler.z = math.pi                         # Mixamo characters face -Y
    new = _fbx('X Bot')
    arm = p['arm'] = next(o for o in new if o.type == 'ARMATURE')
    arm.name, arm.parent = name + '_rig', size
    arm.animation_data_clear()
    for ob in new:
        if ob.type == 'MESH':
            ob.data.materials.clear()
            ob.data.materials.append(clay())
    bpy.context.view_layer.update()
    _REST.update({b.name: b.matrix_local.to_quaternion() for b in arm.data.bones})

    def at(bone, dx=0, dy=0, dz=0):
        """World point near a bone at rest; the figure stands at the origin facing +Y."""
        return arm.matrix_world @ arm.data.bones['mixamorig:' + bone].head_local + Vector((dx, dy, dz))

    def bind(ob, bone):
        """Parent to a bone, keeping where it is now."""
        b = arm.data.bones['mixamorig:' + bone]
        ob.parent, ob.parent_type, ob.parent_bone = arm, 'BONE', b.name
        ob.matrix_parent_inverse = (arm.matrix_world @ b.matrix_local @ Matrix.Translation((0, b.length, 0))).inverted()
        return ob

    p['hips'] = bind(empty(name + '_hips', loc=at('Hips')), 'Hips')
    p['head'] = bind(empty(name + '_headpt', loc=at('Head', 0, 0, 0.1)), 'Head')
    bind(box(name + '_chest', (0.15, 0.04, 0.05), acc, loc=at('Spine2', 0, 0.12, 0.02)), 'Spine2')
    bind(box(name + '_visor', (0.13, 0.04, 0.035), acc, loc=at('Head', 0, 0.105, 0.1)), 'Head')
    p['sword'] = bind(empty(name + '_sword', loc=at('RightHand', 0.085, 0, -0.02)), 'RightHand')
    box(name + '_blade', (0.05, blade, 0.015), acc, p['sword'], offset=(0, blade / 2 + 0.1, 0))
    box(name + '_hilt', (0.035, 0.3, 0.035), clay(0.3), p['sword'])
    box(name + '_guard', (0.22, 0.04, 0.04), clay(0.3), p['sword'], (0, 0.1, 0))
    p['offhand'] = bind(empty(name + '_offhand', loc=at('LeftHand', -0.085, 0, -0.02)), 'LeftHand')
    if not wings:
        bind(cone(name + '_brim', 0.4, 0.13, 0.04, clay(), loc=at('Head', 0, -0.01, 0.16)), 'Head')   # drooping edge
        bind(cone(name + '_crown', 0.14, 0.07, 0.32, clay(), loc=at('Head', 0, -0.02, 0.19)), 'Head')
        bind(ball(name + '_bend', 0.07, clay(), loc=at('Head', 0, -0.02, 0.51)), 'Head')
        tip = bind(cone(name + '_tip', 0.07, 0.0, 0.3, clay(), loc=at('Head', 0, -0.02, 0.51)), 'Head')
        tip.rotation_euler.x = math.radians(65)             # the tip bends over backward
        _robe(name + '_robe', arm)
        hand = at('LeftHand', -0.085, 0, -0.02)
        d = Vector((-math.sin(math.radians(60)), 0.5, 0))   # across the fist, toward the fingers: hangs near upright
        bind(rod(name + '_staff', hand - 0.6 * d, hand + 0.85 * d, 0.02, 0.02, clay(0.3)), 'LeftHand')
        p['staff'] = bind(empty(name + '_stafftip', loc=hand + 0.85 * d), 'LeftHand')
    else:
        bind(ball(name + '_helm', 0.125, clay(), loc=at('Head', 0, -0.01, 0.1)), 'Head')
        for s in (1, -1):                                   # the helm's wings
            fin = bind(box(f'{name}_fin{s}', (0.02, 0.26, 0.1), clay(), loc=at('Head', s * 0.11, -0.05, 0.17)), 'Head')
            fin.rotation_euler = (math.radians(-35), 0, math.radians(s * 12))
        hair = bind(cone(name + '_hair', 0.17, 0.11, 0.95, clay(), loc=at('Neck', 0, -0.13, -0.9)), 'Spine2')
        hair.scale.y = 0.25                                 # a long tail of hair down the back
        for a, b, r in (('RightArm', 'RightForeArm', 0.062), ('RightForeArm', 'RightHand', 0.054)):
            sleeve = cone(name + a, r, r * 0.8, at(b).x - at(a).x, clay(0.22), loc=at(a))
            sleeve.rotation_euler.y = math.radians(90)      # along the arm, which points +X at rest
            bind(sleeve, a)
        p['wings'] = bind(empty(name + '_wings', loc=at('Spine2', 0, -0.15, 0.05)), 'Spine2')
        for s in (1, -1):                                   # butterfly wings: a big upper and a small lower pair
            for w, h, x, z, tilt in ((1.1, 0.65, 1.0, 0.4, -22), (0.6, 0.4, 0.65, -0.35, 28)):
                ob = ball(f'{name}_wing{s}{z > 0}', 1.0, clay(0.7), p['wings'], (s * x, 0, z))
                ob.scale = (w, 0.025, h)
                ob.rotation_euler = (0, math.radians(s * tilt), math.radians(-s * 15))
        p['wings'].scale = (0, 0, 0)
    size.scale = (height / 1.8,) * 3
    FIGS.append(p)
    return p


def _robe(name, arm):
    """A long robe flaring from the waist to the ankles, skinned to the spine, hips and legs so it follows the
    stride, the roll and the sit; between the legs it stretches like cloth."""
    def at(bone):
        return arm.matrix_world @ arm.data.bones['mixamorig:' + bone].head_local
    top, leg, knee, cy = at('Spine').z, at('LeftUpLeg').z, at('LeftLeg').z, at('Hips').y
    bm, rows, n, weights = bmesh.new(), [], 32, []
    for j in range(13):
        u = j / 12
        z = top + (0.1 - top) * u
        rows.append([])
        for i in range(n):
            a = math.tau * i / n
            x, y = (0.17 + 0.15 * u) * math.cos(a), cy + (0.14 + 0.15 * u) * math.sin(a)
            rows[-1].append(bm.verts.new((x, y, z)))
            down = 0.85 * seg(z, leg, leg - 0.25)           # the hips keep a little hold, so the hem swings less
            shin, right = seg(z, knee + 0.05, knee - 0.15), seg(math.cos(a), -0.5, 0.5)
            waist = seg(z, top, top - 0.12)
            weights.append({'Spine': (1 - down) * (1 - waist), 'Hips': (1 - down) * waist,
                            'RightUpLeg': down * (1 - shin) * right, 'LeftUpLeg': down * (1 - shin) * (1 - right),
                            'RightLeg': down * shin * right, 'LeftLeg': down * shin * (1 - right)})
    for j in range(12):
        for i in range(n):
            bm.faces.new((rows[j][i], rows[j][i - 1], rows[j + 1][i - 1], rows[j + 1][i])).smooth = True
    ob = _obj(name, bm, clay(), arm, (0, 0, 0))
    ob.matrix_parent_inverse = arm.matrix_world.inverted()
    ob.modifiers.new('Armature', 'ARMATURE').object = arm
    for b in weights[0]:
        g = ob.vertex_groups.new(name='mixamorig:' + b)
        for v, w in enumerate(weights):
            g.add([v], w[b], 'REPLACE')


def limb(name, r1, r2, length, material, parent, loc=(0, 0, 0)):
    """A tapered capsule hanging `length` down from its origin, which is the joint it swings about."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, segments=20, radius1=r2, radius2=r1, depth=length, matrix=Matrix.Translation((0, 0, -length / 2)))
    for r, z in ((r1, 0), (r2, -length)):
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=r, matrix=Matrix.Translation((0, 0, z)))
    for f in bm.faces:
        f.smooth = True
    return _obj(name, bm, material, parent, loc)


def mannequin(name, color, height=1.8, caster=False):
    """Asset-free figure of capsules on jointed empties, arms hanging at rest. Same dict and joint names as figure(), so
    place(), pose(), walk(), leap() and where() work on it; clip() does not. The default is a swordsman with a crested
    helmet, shoulder plates and a split cape; caster=True gives a hooded robe and a staff in the right hand."""
    acc, body, dark = mat(name + '_accent', color, emit=1.0), clay(0.55), clay(0.25)
    p = {'root': empty(name), 'joints': {}}
    size = empty(name + '_size', p['root'])
    size.scale = (height / 1.8,) * 3

    def joint(bone, parent, loc):
        p['joints'][bone] = empty(f'{name}_{bone}', parent, loc)
        return p['joints'][bone]

    def form(part, radius, scale, material, parent, loc):
        ob = ball(name + part, radius, material, parent, loc)
        ob.scale = scale
        for f in ob.data.polygons:
            f.use_smooth = True
        return ob

    hips = p['hips'] = joint('Hips', size, (0, 0, 0.95))
    form('_pelvis', 0.16, (1, 0.75, 0.75), body, hips, (0, 0, 0))
    spine = joint('Spine', hips, (0, 0, 0.1))
    form('_belly', 0.13, (1, 0.8, 1.2), dark, spine, (0, 0, 0.05))
    form('_chest', 0.2, (1, 0.68, 1.1), body, spine, (0, 0, 0.26))
    box(name + '_core', (0.1, 0.03, 0.05), acc, spine, (0, 0.135, 0.3))
    limb(name + '_neck', 0.05, 0.055, 0.1, dark, spine, (0, 0, 0.54))
    head = p['head'] = joint('Head', spine, (0, 0, 0.52))
    form('_skull', 0.115, (0.85, 1, 1.15), body, head, (0, 0.01, 0.12))
    box(name + '_visor', (0.14, 0.05, 0.03), acc, head, (0, 0.105, 0.13))
    for side, s in (('Left', -1), ('Right', 1)):
        arm = joint(side + 'Arm', spine, (s * 0.24, 0, 0.4))
        limb(f'{name}_{side}UpperArm', 0.062, 0.048, 0.28, body, arm)
        fore = joint(side + 'ForeArm', arm, (0, 0, -0.28))
        limb(f'{name}_{side}LowerArm', 0.05, 0.036, 0.25, dark if caster else body, fore)
        hand = joint(side + 'Hand', fore, (0, 0, -0.27))
        form(f'_{side}Fist', 0.05, (0.8, 1, 1.1), dark, hand, (0, 0, -0.04))
        leg = joint(side + 'UpLeg', hips, (s * 0.1, 0, -0.03))
        limb(f'{name}_{side}Thigh', 0.092, 0.062, 0.42, body, leg)
        shin = joint(side + 'Leg', leg, (0, 0, -0.42))
        limb(f'{name}_{side}Shin', 0.062, 0.042, 0.42, body, shin)
        foot = joint(side + 'Foot', shin, (0, 0, -0.42))
        box(f'{name}_{side}Boot', (0.1, 0.27, 0.08), dark, foot, offset=(0, 0.06, -0.04))
        if not caster:
            form(f'_{side}Plate', 0.11, (1, 1, 0.7), dark, arm, (s * 0.02, 0, 0.03))
    p['sword'] = empty(name + '_grip', p['joints']['RightHand'], (0, 0, -0.04))
    p['offhand'] = empty(name + '_offhand', p['joints']['LeftHand'], (0, 0, -0.04))
    if caster:                                              # the staff crosses the fist like the sword's hilt does
        rod(name + '_staff', (0, -0.75, 0), (0, 0.9, 0), 0.018, 0.018, dark).parent = p['sword']
        form('_crystal', 0.065, (0.7, 1.4, 0.7), acc, p['sword'], (0, 0.95, 0))
        p['staff'] = empty(name + '_stafftip', p['sword'], (0, 0.95, 0))
        cone(name + '_robe', 0.36, 0.15, 0.98, clay(0.45), hips, (0, 0, -0.88)).scale.y = 0.85
        cone(name + '_mantle', 0.27, 0.09, 0.24, clay(0.4), spine, (0, 0, 0.3)).scale.y = 0.75
        for part, r1, r2, h, z, tilt in (('_brim', 0.27, 0.12, 0.05, 0.17, 0), ('_crown', 0.125, 0.05, 0.24, 0.2, 8),
                                         ('_tip', 0.05, 0, 0.17, 0.43, 45)):
            cone(name + part, r1, r2, h, clay(0.4), head, (0, 0 if tilt < 45 else -0.03, z)).rotation_euler.x = math.radians(tilt)
    else:
        box(name + '_hilt', (0.035, 0.28, 0.035), dark, p['sword'])
        box(name + '_guard', (0.24, 0.035, 0.045), dark, p['sword'], (0, 0.13, 0))
        box(name + '_blade', (0.055, 1.1, 0.015), acc, p['sword'], offset=(0, 0.7, 0))
        form('_crest', 0.14, (0.16, 1.05, 0.85), dark, head, (0, -0.02, 0.17))
        for s in (1, -1):                                   # two tails of cape, so it never reads as one slab
            tail = cone(f'{name}_cape{s}', 0.14, 0.09, 0.85, clay(0.4), spine, (s * 0.17, -0.3, -0.42))
            tail.scale.y, tail.rotation_euler = 0.2, (math.radians(-12), math.radians(-s * 9), math.radians(s * 10))
    return p


def clip(fig, name, *keys, blend=0.25, bones=None, turn=0):
    """Play Mixamo clip `name` on a figure. keys are (sec, clip frame) pairs: (1.0, 10), (1.5, 30) plays frames
    10-30 over half a second; frames may run backward, stand still, or run past the end to loop. A clip cross-fades
    in over `blend` seconds from what played before and holds its last frame until a later clip starts.
    bones limits it to bones whose names start with one of these (ARM_L, UPPER); turn yaws the clip, degrees left."""
    _clip_data(name)
    fig['clips'].append((name, sorted(keys), blend, bones, turn))
    fig['dirty'] = True


def pose(fig, sec, **bones):
    """Hand-keyed offsets on top of the clips: pose(H, 1.0, Spine=-20, RightArm=(0, 0, 30)). Degrees about the
    figure's axes (X right, Y forward, Z up) as carried by the parent bone; a number is an X rotation. Positive X
    swings a hanging limb forward and tilts the spine back. Offsets ease between keys and hold after the last one."""
    for b, r in bones.items():
        if 'joints' in fig:                                 # a mannequin is keyed directly
            key(fig['joints'][b], sec, rot=(r, 0, 0) if isinstance(r, (int, float)) else r)
            continue
        fig['keys'].setdefault('mixamorig:' + b, []).append((sec, Vector((r, 0, 0) if isinstance(r, (int, float)) else r)))
    fig['dirty'] = 'joints' not in fig


def _clip_data(name):
    """A clip's rotation curves per bone, with the turn that maps each onto X Bot's rest, and its hip height curve."""
    if name not in _CLIPS:
        new = _fbx(name)
        src = next(o for o in new if o.type == 'ARMATURE')
        act = src.animation_data.action
        cb = act.layers[0].strips[0].channelbag(act.slots[0])
        rot = {}
        for b in src.data.bones:
            fc = [cb.fcurves.find(f'pose.bones["{b.name}"].rotation_quaternion', index=i) for i in range(4)]
            if fc[0] and b.name in _REST:
                c = _REST[b.name].inverted() @ b.matrix_local.to_quaternion()
                rot[b.name] = (fc, c, c.inverted())
        lift = cb.fcurves.find('pose.bones["mixamorig:Hips"].location', index=1)
        _CLIPS[name] = (rot, lift, tuple(act.frame_range))
        for o in new:                                       # keep the action, drop the clip's own rig and mesh
            bpy.data.objects.remove(o)
    return _CLIPS[name]


def _offset(bone, deg):
    """Bone-local rotation for a turn in degrees about the figure's axes."""
    d = (_AXES @ Euler([math.radians(a) for a in deg]).to_matrix() @ _AXES.transposed()).to_quaternion()
    return _REST[bone].inverted() @ d @ _REST[bone]


def _at(keys, t, mix):
    """Value of sorted (time, value) keys at t, held before the first and after the last."""
    if t <= keys[0][0]:
        return keys[0][1]
    if t >= keys[-1][0]:
        return keys[-1][1]
    i = max(j for j in range(len(keys) - 1) if keys[j][0] <= t)
    return mix(keys[i][1], keys[i + 1][1], (t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]))


def _bake(fig):
    """Blend the figure's clips and offsets into one action with a key on every frame."""
    arm, segs = fig['arm'], sorted(fig['clips'], key=lambda s: s[1][0][0])
    data = [_CLIPS[s[0]] for s in segs]
    keys = {b: sorted(v, key=lambda x: x[0]) for b, v in fig['keys'].items()}
    times = [x[0] for s in segs for x in s[1]] + [x[0] for v in keys.values() for x in v]
    frames = range(F(min(times)) - 1, F(max(times)) + 2)
    hips = 'mixamorig:Hips'
    rot, lift = {b: [] for b in data[0][0]}, []
    for f in frames:
        t = START + (f - 1) / FPS
        w = [1.0 if i == 0 else 0.0 if t < s[1][0][0] else 1.0 if s[2] <= 0 else seg(t, s[1][0][0], s[1][0][0] + s[2])
             for i, s in enumerate(segs)]
        top = max([0] + [i for i, s in enumerate(segs) if w[i] >= 1 and not s[3]])   # nothing under it shows
        live = []
        for i in range(top, len(segs)):
            if w[i] > 0:
                fr = _at(segs[i][1], t, lambda a, b, u: a + (b - a) * u)
                lo, hi = data[i][2]
                live.append((i, lo + (fr - lo) % (hi - lo) if fr > hi else max(fr, lo)))
        h = 0.0
        for b in rot:
            q = Quaternion()
            for i, fr in live:
                s, (curves, lift_fc, _) = segs[i], data[i]
                if b not in curves or (s[3] and not b[10:].startswith(s[3])):
                    continue
                fc, c, ci = curves[b]
                qi = c @ Quaternion([x.evaluate(fr) for x in fc]) @ ci
                if b == hips:
                    qi = _offset(b, (0, 0, s[4])) @ qi if s[4] else qi
                    v = lift_fc.evaluate(fr)
                    h = h + (v - h) * w[i] if i > top else v
                q = q.slerp(qi, w[i]) if i > top else qi
            if b in keys:
                q = _offset(b, _at(keys[b], t, lambda x, y, u: x.lerp(y, u * u * (3 - 2 * u)))) @ q
            if rot[b] and rot[b][-1].dot(q) < 0:
                q.negate()
            rot[b].append(q)
        lift.append(h)
    if arm.animation_data and arm.animation_data.action:
        bpy.data.actions.remove(arm.animation_data.action)
    act = bpy.data.actions.new(arm.name)
    arm.animation_data_create()
    arm.animation_data.action = act
    for path, i, vals in ([(f'pose.bones["{b}"].rotation_quaternion', i, [q[i] for q in v]) for b, v in rot.items() for i in range(4)]
                          + [(f'pose.bones["{hips}"].location', 1, lift)]):
        fc = act.fcurve_ensure_for_datablock(arm, path, index=i)
        fc.keyframe_points.add(len(vals))
        fc.keyframe_points.foreach_set('co', [x for fv in zip(frames, vals) for x in fv])
        fc.update()
    fig['dirty'] = False


def _bake_all():
    for fig in FIGS:
        if fig['dirty']:
            _bake(fig)


def yaw_to(src, dst):
    return math.degrees(math.atan2(-(dst[0] - src[0]), dst[1] - src[1]))


def place(fig, sec, pos, yaw=None, look=None):
    """Key a figure's position; aim it with a yaw in degrees or a point to `look` at."""
    pos = (pos[0], pos[1], pos[2] if len(pos) > 2 else 0)
    if look is not None:
        yaw = yaw_to(pos, look)
    key(fig['root'], sec, loc=pos, rot=None if yaw is None else (0, 0, yaw))


def walk(fig, s0, s1, p0, p1):
    """Catwalk along a straight line, the cycle timed to the distance so the feet hardly slide."""
    yaw = yaw_to(p0, p1)
    dist = (Vector(p1[:2]) - Vector(p0[:2])).length
    if 'joints' in fig:
        return _stride(fig, s0, s1, p0, p1, yaw, max(1, round(dist / 0.7)))
    steps = max(1, round(dist / 0.57))
    for i in range(steps + 1):
        u = i / steps
        place(fig, s0 + (s1 - s0) * u, (p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u), yaw)
    clip(fig, 'Catwalk Walk Forward', (s0, 1), (s1, 1 + 36 * dist / 1.14))     # one 36-frame cycle covers 1.14 m


def _stride(fig, s0, s1, p0, p1, yaw, steps):
    """A mannequin's walk: heel contact on every step, the trailing leg bending through between them."""
    for i in range(2 * steps + 1):
        u = i / (2 * steps)
        t = s0 + (s1 - s0) * u
        lead, trail = ('Left', 'Right') if (i // 2) % 2 else ('Right', 'Left')
        contact = i % 2 == 0
        place(fig, t, (*mix(p0[:2], p1[:2], u), -0.06 if contact else 0), yaw)
        if contact:                                         # `lead` has just landed in front
            pose(fig, t, Spine=(-4, 0, 6 if lead == 'Left' else -6),
                 **{lead + 'UpLeg': 24, lead + 'Leg': -4, lead + 'Foot': 0, lead + 'Arm': -18,
                    trail + 'UpLeg': -20, trail + 'Leg': -14, trail + 'Foot': -15, trail + 'Arm': 18})
        else:
            pose(fig, t, Spine=-4, **{lead + 'UpLeg': 2, lead + 'Leg': -4, lead + 'Foot': 2,
                                      trail + 'UpLeg': 22, trail + 'Leg': -52, trail + 'Foot': -5})


def leap(fig, s0, s1, p0, p1, height, look=None):
    """Jump along a parabola."""
    for i in range(7):
        u = i / 6
        z0 = p0[2] if len(p0) > 2 else 0
        z1 = p1[2] if len(p1) > 2 else 0
        pos = (p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u, z0 + (z1 - z0) * u + height * 4 * u * (1 - u))
        place(fig, s0 + (s1 - s0) * u, pos, look=look if look else p1)


def where(ob, sec=None):
    """World position of an object (or figure part) at the current frame, or at time `sec`."""
    _bake_all()
    if sec is not None:
        bpy.context.scene.frame_set(F(sec))
    return ob.matrix_world.translation.copy()


# ---------- camera ----------

def mix(a, b, u):
    return Vector(a).lerp(Vector(b), u)


def seg(t, t0, t1):
    """0..1 progress of t between t0 and t1, eased."""
    u = min(1.0, max(0.0, (t - t0) / (t1 - t0)))
    return u * u * (3 - 2 * u)


def shake(t, t0, amp, dur=0.5):
    """Decaying camera shake that starts at t0."""
    if t < t0 or t > t0 + dur:
        return Vector((0, 0, 0))
    k = amp * (1 - (t - t0) / dur)
    x = (t - t0) * 60
    return Vector((math.sin(x * 1.7), math.sin(x * 2.3 + 1), math.sin(x * 2.9 + 2))) * k


def _spline(ts, ps, t):
    """Cubic through values ps at times ts: keeps its speed through the middle, still at both ends."""
    n = len(ts) - 1
    if t <= ts[0]:
        return ps[0]
    if t >= ts[n]:
        return ps[n]
    i = max(j for j in range(n) if ts[j] <= t)

    def slope(j):
        return ps[j] * 0 if j in (0, n) else (ps[j + 1] - ps[j - 1]) / (ts[j + 1] - ts[j - 1])
    h = ts[i + 1] - ts[i]
    s = (t - ts[i]) / h
    return (((2 * s - 3) * s * s + 1) * ps[i] + s * (s - 1) ** 2 * h * slope(i)
            + (3 - 2 * s) * s * s * ps[i + 1] + (s - 1) * s * s * h * slope(i + 1))


def path(points):
    """Camera fn for shoot() through waypoints (t, eye, target, lens[, roll]) on one smooth spline.
    eye and target may be fn(t) -> point, to ride a moving figure. The view direction is blended rather
    than the target point, so a pan from a near target to a far one never swings behind the lens.
    Put the first and last waypoints just outside the shot so the camera is still moving at the cuts."""
    ts = [p[0] for p in points]

    def cam(t):
        at = [[Vector(v(t) if callable(v) else v) for v in p[1:3]] for p in points]
        eye = _spline(ts, [a[0] for a in at], t)
        look = _spline(ts, [(a[1] - eye).normalized() for a in at], t)
        return (eye, eye + look, _spline(ts, [p[3] for p in points], t),
                _spline(ts, [p[4] if len(p) > 4 else 0 for p in points], t))
    return cam


def shoot(ctx, fn, hand=1.0, shakes=()):
    """Bake the camera on every frame. fn(t) -> (eye, target, lens_mm[, roll_degrees]), t in sequence time.
    hand scales an always-on handheld drift (a few mm, a fraction of a degree); shakes are (t0, amp[, dur]) impacts.
    Call it after the figures are keyed: fn may read their positions with where()."""
    cam, sc = ctx.cam, bpy.context.scene
    _bake_all()
    for f in range(1, ctx.N + 1):
        sc.frame_set(f)
        t = START + (f - 1) / FPS
        r = fn(t)
        drift = [hand * (math.sin(w * t + w) + 0.3 * math.sin(3.7 * w * t)) for w in (0.9, 1.3, 0.7)]
        eye = Vector(r[0]) + 0.003 * Vector(drift) + sum((shake(t, *s) for s in shakes), Vector())
        roll = r[3] if len(r) > 3 else 0
        q = (Vector(r[1]) - eye).to_track_quat('-Z', 'Y')
        q = q @ Euler((math.radians(0.15 * drift[0]), math.radians(0.15 * drift[1]),
                       math.radians(roll + 0.15 * drift[2]))).to_quaternion()
        cam.location = eye
        cam.rotation_euler = q.to_euler()
        cam.data.lens = r[2]
        cam.keyframe_insert('location', frame=f)
        cam.keyframe_insert('rotation_euler', frame=f)
        cam.data.keyframe_insert('lens', frame=f)
    sc.frame_set(1)


# ---------- scene ----------

def new_scene(width, height):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.eevee.taa_render_samples = 16                      # enough for the soft sun shadow
    sc.eevee.use_raytracing = True
    sc.eevee.use_fast_gi = True                           # horizon scan: contact darkening in creases and under feet
    bpy.context.view_layer.eevee.ambient_occlusion_distance = 1.5
    sc.render.engine = 'BLENDER_EEVEE'
    if os.environ.get('RENDER_ENGINE') == 'CYCLES':       # without a GPU this looks alike and is several times faster
        sc.render.engine = 'CYCLES'
        sc.cycles.samples, sc.cycles.max_bounces, sc.cycles.use_denoising = 8, 2, True
        sc.cycles.denoising_quality, sc.cycles.denoising_input_passes = 'FAST', 'RGB'
        sc.render.use_persistent_data = True
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = width, height, 100
    sc.render.fps = FPS
    sc.view_settings.view_transform = 'Standard'          # keeps the accent colours saturated
    sc.render.image_settings.file_format = 'PNG'
    world = bpy.data.worlds.new('World')
    world.use_nodes = True
    nt = world.node_tree
    sky, pick = nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeMixShader')
    nt.nodes['Background'].inputs['Color'].default_value = (0.2, 0.2, 0.21, 1)       # soft ambient fill
    sky.inputs['Color'].default_value = (0.75, 0.82, 0.95, 1)                         # what the camera sees of the sky
    nt.links.new(nt.nodes.new('ShaderNodeLightPath').outputs['Is Camera Ray'], pick.inputs[0])
    nt.links.new(nt.nodes['Background'].outputs[0], pick.inputs[1])
    nt.links.new(sky.outputs[0], pick.inputs[2])
    nt.links.new(pick.outputs[0], nt.nodes['World Output'].inputs['Surface'])
    sc.world = world
    for name, energy, rot in (('Sun', 3, (50, 0, 30)), ('Fill', 0.5, (65, 0, 40))):
        sun = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
        sun.data.energy, sun.data.angle = energy, math.radians(6)
        sun.rotation_euler = [math.radians(a) for a in rot]
        sc.collection.objects.link(sun)
    sun.data.use_shadow = False                           # the fill only models the forms
    cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
    cam.data.clip_end = 5000
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam
