"""Blockout pass 3: clay Mixamo figures, one continuous choreography per sequence, filmed by several takes.
See BRIEF.md for the story.

Layout: the hero (H, blue) enters from -Y through the fog gate at y=-26 and fights toward +Y.
The boss (M, pink) waits at the origin. The arena is a cavern under a hollow tree, lit by a shaft of sun
through a hole in the roof; the climax blows the roof open toward the great tree, far off at y=+420.
Each sequence keys its whole action on sequence time; its shots set k.START and film a slice of it.
Fight takes keep the camera on the +X side of the hero-boss line: hero screen-left, boss screen-right.
"""
import math
import random

from mathutils import Vector

import kit as k

BLUE, PINK, GOLD, WHITE = (0.1, 0.45, 1.0), (1.0, 0.15, 0.6), (1.0, 0.75, 0.3), (0.8, 0.9, 1.0)
SUN = (0, -0.34, 0.94)                   # direction of the sun, through the hole in the roof onto the origin;
                                         # it leans away from the tree, so the tree never shows through the hole
OPEN = ((0, 0.6, 0.8), 35)               # the part of the roof the climax blows away, facing the tree


def build_set(c):
    ground = k.mat('ground', (0.42, 0.42, 0.43))
    try:
        nt = ground.node_tree
        chk = nt.nodes.new('ShaderNodeTexChecker')
        chk.inputs['Color1'].default_value = (0.33, 0.33, 0.34, 1)
        chk.inputs['Color2'].default_value = (0.39, 0.39, 0.4, 1)
        chk.inputs['Scale'].default_value = 300
        nt.links.new(chk.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
    except Exception:
        pass                                             # flat grey ground if the checker node is unavailable
    k.box('Ground', (1200, 1200, 0.1), ground, loc=(0, 0, -0.05))
    k.flowers('Flowers', 22, k.clay(0.8))                # pale flowers over the cavern floor, inside the roots

    # the cavern: a rock shell, its walls buttressed and its roof ribbed with giant roots
    rock, wood = k.clay(0.4), k.clay(0.5)
    c.chunks = k.dome('Cavern', (28, 28, 22), rock, holes=[(SUN, 7), ((0, -1, 0.1), 12)], loose=OPEN)
    k.sun(SUN, 2.0)
    rng = random.Random(7)
    for i in range(26):                                  # none in front of the gate or under the opening
        a = math.tau * i / 26 + rng.uniform(-0.08, 0.08)
        if abs(math.sin(a)) > 0.82:
            continue
        r = rng.uniform(24.5, 26.5)
        k.rod(f'Root{i}', (r * math.cos(a), r * math.sin(a), -0.5),
              (0.55 * r * math.cos(a), 0.55 * r * math.sin(a), rng.uniform(15, 19)), rng.uniform(1.6, 2.8), rng.uniform(0.3, 0.7), wood)
    for i, a in enumerate((-160, -125, -55, -20)):       # roof roots on the gate half
        a = math.radians(a)
        k.rod(f'RoofRoot{i}', (26 * math.cos(a), 26 * math.sin(a), 4),
              (9 * math.cos(a + 0.26), 9 * math.sin(a + 0.26), 20.3), 2.4, 0.5, wood)

    # the fog gate in the cavern wall, and the tunnel behind it; the wall closes the shell's gate hole from outside
    for x in (-6.6, 6.6):
        k.box('GateWall', (7, 1.2, 12), rock, loc=(x, -28.6, 0), offset=(0, 0, 6))
    k.box('GateWallTop', (6.2, 1.2, 5.5), rock, loc=(0, -28.6, 6.5), offset=(0, 0, 2.75))
    for x in (-2.6, 2.6):
        k.box('GatePost', (1.2, 1.0, 5.4), wood, loc=(x, -26, 0), offset=(0, 0, 2.7))
    k.box('GateLintel', (6.4, 1.0, 2.0), wood, loc=(0, -26, 6.0))
    fog = k.box('FogGate', (4.0, 0.05, 5.0), k.mat('fog', GOLD, emit=1.1), loc=(0, -26, 2.5))
    fog.visible_shadow = False                           # it used to black out the hero walking out of it
    for x in (-3.6, 3.6):                                # runs through the wall up to the gate, so the gate is its mouth
        k.box('TunnelWall', (1.0, 16, 7), rock, loc=(x, -34.5, 0), offset=(0, 0, 3.5))
    k.box('TunnelRoof', (8.2, 16, 1.0), rock, loc=(0, -34.5, 7))
    k.box('TunnelEnd', (8.2, 1.0, 8), rock, loc=(0, -42.5, 0), offset=(0, 0, 4))

    # the great tree, hidden by the roof until it breaks
    tree = k.mat('tree', GOLD, emit=1.1)
    c.tree = k.empty('Tree', loc=(0, 420, 0))
    k.cone('TreeTrunk', 28, 9, 250, tree, c.tree)
    k.ball('TreeCrown', 70, tree, c.tree, (0, 0, 285)).scale = (1, 1, 0.7)
    for i, ang in enumerate((-72, -48, -24, 0, 24, 48, 72)):    # limbs fanning out of the trunk into clumps
        r = math.radians(ang)
        tip = Vector((135 * math.sin(r), rng.uniform(-30, 30), 205 + 95 * math.cos(r)))
        k.rod(f'TreeLimb{i}', (0, 0, 190), tip, 9, 2.5, tree).parent = c.tree
        k.ball(f'TreeClump{i}', rng.uniform(36, 52), tree, c.tree, tip).scale = (1, 1, 0.7)
    k.foliage([ob for ob in c.tree.children if ob.name.startswith(('TreeCrown', 'TreeClump'))], 24, 0.012)

    c.H = k.figure('Hero', BLUE)
    c.M = k.figure('Boss', PINK, height=2.1, wings=True, blade=1.5)


def glow(name, color, radius=1.0, emit=8):
    return k.ball(name, radius, k.mat(name, color, emit=emit))


def kneel(M, sec, pos=(0.7, 0.7)):
    k.place(M, sec, pos, look=(0, -5))
    k.clip(M, 'Standing Death Forward 01', (sec, 44))   # the frame where her fall reaches her knees


def wait(M, sec, head=-25):
    """She stands with her blade hanging low; head < 0 bows her head."""
    k.clip(M, 'Standing Death Forward 01', (sec, 1))
    k.pose(M, sec, Neck=head * 0.6, Head=head, RightHand=(0, 0, -60))


def blades_down(fig, sec, u=1):
    """Tip the blade toward the ground while the arm hangs (u=0 lets the clip's hand through again)."""
    k.pose(fig, sec, RightHand=(0, 0, -60 * u))


def sword(H, name, *keys, **kw):
    """A two-handed sword clip played one-handed: her left hand stays off the hilt, carrying the staff at her side."""
    k.clip(H, name, *keys, **kw)
    k.clip(H, 'Standing Death Forward 01', (keys[0][0], 1), blend=0, bones=k.ARM_L)


def break_ceiling(c, sec):
    """The roof over the opening blows apart: its chunks tumble down and shrink away."""
    rng = random.Random(5)
    for ob in c.chunks:
        p = ob.location.copy()
        k.key(ob, sec, loc=p, rot=(0, 0, 0), scale=1)
        k.key(ob, sec + rng.uniform(1.2, 2.2), loc=p + Vector((rng.uniform(-3, 3), rng.uniform(-3, 3), -rng.uniform(8, 16))),
              rot=(rng.uniform(-90, 90), rng.uniform(-90, 90), 0), scale=0)


def ride(part, dx=0, dy=0, dz=0):
    """A k.path() waypoint that follows a figure part."""
    return lambda t: k.where(part) + Vector((dx, dy, dz))


# ---------- intro ----------

def s01(c):
    """Slow walk down the tunnel into the fog gate. Heel-height behind her, booming up past her shoulder into the fog."""
    H = c.H
    k.place(c.M, 0, (0, 0), yaw=180)                # behind the fog
    wait(c.M, 0)
    k.walk(H, -1.2, 5.4, (0, -31.77), (0, -25.33))  # runs on past both cuts: the root eases at its ends, the steps don't
    blades_down(H, 0)
    k.shoot(c, k.path([
        (-0.3, (-0.95, -33.4, 0.12), ride(H['hips'], 0, 2, 0.6), 24),
        (0.0, (-0.9, -33.1, 0.12), ride(H['hips'], 0, 2, 0.6), 24),
        (1.5, (-0.5, -32.0, 0.6), ride(H['hips'], 0, 2.5, 0.6), 28),
        (2.8, (0.45, -30.0, 1.45), ride(H['hips'], 0, 3, 0.7), 32),
        (3.6, (0.65, -27.5, 1.6), (0.4, -20, 1.7), 32),
        (4.0, (0.55, -26.4, 1.65), (0.3, -20, 1.7), 32),
        (4.3, (0.5, -26.1, 1.65), (0.3, -20, 1.7), 32),
    ]))


def s02(c):
    """Out of the fog, craning up and round her left shoulder to find the boss waiting across the cavern."""
    H, M = c.H, c.M
    k.place(M, 0, (0, 0), yaw=180)
    wait(M, 0)
    k.walk(H, 0, 4.4, (0, -24.4), (0, -21.3))
    blades_down(H, 0)
    k.shoot(c, k.path([
        (-0.3, (0.52, -26.6, 1.65), (0.3, -20, 1.7), 32),
        (0.0, (0.5, -26.3, 1.65), (0.3, -20, 1.7), 32),
        (0.9, (0.15, -25.5, 1.95), ride(H['hips'], 0, 3, 0.5), 32),
        (2.2, (-0.45, -24.9, 2.05), (0.6, 0, 1.4), 42),
        (4.0, (-0.55, -24.3, 1.85), (0.9, 0, 1.25), 62),
        (4.3, (-0.57, -24.2, 1.85), (0.9, 0, 1.25), 64),
    ]))


def s03(c):
    """Her line. Low, arcing ~35 degrees round her while pushing in, as she lifts her head. Her blade stays low."""
    M = c.M
    k.place(c.H, 0, (0, -21.3), yaw=0)              # where s02 left the hero, behind the camera
    k.clip(c.H, 'Great Sword Idle', (0, 1))
    k.place(M, 0, (0, 0), yaw=180)
    wait(M, 0)
    k.pose(M, 0.8, Neck=-15, Head=-25)
    k.pose(M, 2.6, Neck=0, Head=0)
    k.shoot(c, k.path([
        (-0.3, (3.45, -5.74, 0.48), (0, 0, 1.45), 44),
        (0.0, (3.3, -5.72, 0.5), (0, 0, 1.5), 45),
        (2.5, (1.21, -5.47, 0.75), (0, 0, 1.75), 55),
        (5.0, (-0.4, -4.58, 1.0), (0, 0, 1.95), 65),
        (5.3, (-0.55, -4.47, 1.03), (0, 0, 1.97), 66),
    ]))


# ---------- fight 1: one action, three takes ----------

def fight1(c):
    """Foot dig, low dash-lunge and slash she sidesteps, her backflip and draw, dash, parry, riposte; she sinks to her knees."""
    H, M = c.H, c.M
    # 0-1.4 the hero's rear foot slides back and digs in
    k.place(H, 0, (0, -14), yaw=0)
    sword(H, 'Great Sword Idle', (0, 1), (1.0, 25))
    sword(H, 'Great Sword Jump Attack', (0.6, 1), (1.4, 6), (1.95, 12), (2.2, 24), (2.5, 33), (3.1, 44), blend=0.35)
    k.pose(H, 0.6, RightUpLeg=0, Spine=0, Hips=0)
    k.pose(H, 1.25, RightUpLeg=-30, Spine=-12)
    # 1.4-2.5 a low, fast lunge, leaning hard, into an overhead slash; 2.25-2.7 she sidesteps with a full spin
    k.leap(H, 1.4, 2.5, (0, -14), (0, -1.6), 0.45)
    k.pose(H, 1.6, RightUpLeg=0, Hips=-40, Spine=-15)
    k.pose(H, 2.0, Hips=-30, Spine=-5)
    k.pose(H, 2.3, Hips=-10, Spine=0)
    k.pose(H, 2.5, Hips=0)
    sword(H, 'Great Sword Idle', (3.0, 30), (6.5, 110), blend=0.5)
    k.place(H, 3.0, (0, -1.6), look=(2.4, 0.6))
    wait(M, 0, head=0)
    k.place(M, 0, (0, 0), yaw=-180)                 # -180, so turning to face him is a full spin
    k.place(M, 2.25, (0, 0), yaw=-180)
    k.place(M, 2.475, (1.2, 0.3, 0.4))              # a low hop: 2.5 m and a spin are more than the clip's steps cover
    k.place(M, 2.7, (2.4, 0.6), look=(0, -1.6))
    k.clip(M, 'Standing Dodge Right', (2.2, 1), (2.75, 22), blend=0.12)
    k.pose(M, 2.2, RightHand=(0, 0, -60))
    k.pose(M, 2.45, RightHand=(0, 0, 0))
    # 2.75-4.25 she crouches and backflips away
    k.clip(M, 'Backflip', (2.75, 6), (3.0, 16), (4.0, 44), (4.25, 54), blend=0.15)
    k.leap(M, 3.0, 4.0, (2.4, 0.6), (3, 9), 2.4, look=(0, -1.6))
    k.place(H, 3.7, (0, -1.6), look=(3, 9))
    # 4.2-4.8 she draws her blade over her shoulder and snaps it into line; she opens her chest toward the camera side
    k.clip(M, 'Sheath A Great Sword 1', (4.2, 23), (4.75, 1), blend=0.2)
    k.clip(M, 'Great Sword Idle', (4.85, 1), (5.2, 9), blend=0.2)
    k.place(M, 4.2, (3, 9), look=(0, -1.6))
    stance = k.yaw_to((3, 9), (0, -1.6)) + 25
    k.place(M, 4.6, (3, 9), yaw=stance)
    k.place(M, 5.0, (3, 9), yaw=stance)
    # 5.2-5.75 she dashes in with a cut; the hero parries with her sword and she recoils
    k.place(M, 5.2, (3, 9), look=(0, -1.6))
    k.clip(M, 'Stable Sword Inward Slash', (5.2, 13), (5.75, 26), blend=0.15)
    k.pose(M, 5.2, Hips=0)
    k.pose(M, 5.45, Hips=-25)
    k.pose(M, 5.8, Hips=0)
    k.place(M, 5.7, (0.5, -0.3), look=(0, -1.6))
    k.place(M, 5.75, (0.5, -0.3), look=(0, -1.6))
    k.place(M, 6.15, (0.7, 0.7), look=(0, -1.6))
    k.clip(M, 'Knocked Out', (5.78, 30), (6.3, 42), (6.95, 34), blend=0.12)
    k.place(H, 5.0, (0, -1.6), look=(0.5, 0))
    k.clip(H, 'Sword And Shield Block', (5.45, 1), (6.4, 21), blend=0.15, bones=k.ARM_R)   # the blade held upright
    # 6.5-7.1 the hero steps in and drives the blade home; 7.05-9.2 she folds over it and sinks to her knees
    sword(H, 'Great Sword Slash', (6.5, 12), (7.05, 23), (8.2, 24), (9.4, 37), blend=0.2)
    k.place(H, 6.6, (0, -1.6), look=(0.7, 0.7))
    k.place(H, 7.0, (0.55, -0.45), look=(0.7, 0.7))
    k.place(H, 8.2, (0.55, -0.45), look=(0.7, 0.7))
    k.place(H, 9.8, (0.4, -1.2), look=(0.7, 0.7))
    sword(H, 'Great Sword Idle', (9.4, 1), (12, 60), blend=0.5)
    k.place(M, 7.1, (0.7, 0.7), look=(0, -1.6))
    k.clip(M, 'Standing Death Forward 01', (7.05, 6), (8.0, 30), (9.2, 44), blend=0.12)
    k.place(M, 8.2, (0.7, 0.7), look=(0, -1.6))
    kneel(M, 9.2)
    # sparks, placed once the action is keyed
    clank = glow('Clank', PINK, 0.25, emit=1.5)       # low emission so it stays pink, not white
    clank.location = k.where(M['sword'], 4.75)
    k.pop(clank, 4.7, 4.8, 5.05, 0.5)
    gold = k.mat('Parry', GOLD, emit=1.0)                # the golden parry: a ring flung out from the blades, fading
    ring = k.ring('ParryRing', 1.0, 0.12, gold, loc=(k.where(H['sword'], 5.75) + k.where(M['sword'], 5.75)) / 2)
    ring.rotation_euler = Vector((1.3, -0.5, 0)).to_track_quat('Y', 'Z').to_euler()   # square to the hero-boss line
    k.key(ring, 5.69, scale=0)
    k.key(ring, 5.73, scale=0.15)
    k.key(ring, 6.03, scale=0.55)
    shine = gold.node_tree.nodes['Principled BSDF'].inputs
    for sec, u in ((5.73, 1), (6.03, 0)):
        shine['Emission Strength'].default_value = shine['Alpha'].default_value = u
        shine['Emission Strength'].keyframe_insert('default_value', frame=k.F(sec))
        shine['Alpha'].keyframe_insert('default_value', frame=k.F(sec))
    core = glow('ParryCore', GOLD, 0.15, emit=1.0)
    core.location = ring.location
    k.pop(core, 5.72, 5.77, 5.9, 1)
    stab = glow('Stab', WHITE, 0.25, emit=15)
    stab.location = (k.where(H['sword'], 7.1) + k.where(M['hips'], 7.1)) / 2
    k.pop(stab, 7.05, 7.12, 7.4, 0.9)


def f1(c):
    """Ground level beside her rear foot; lifts and travels with the lunge, swinging out to profile for the slash."""
    k.START = 0.0
    fight1(c)
    H = c.H
    k.shoot(c, k.path([
        (-0.3, (0.86, -15.6, 0.12), (0, -6, 0.9), 26),
        (0.0, (0.8, -15.5, 0.12), (0, -6, 0.9), 26),
        (1.2, (0.7, -15.3, 0.13), (0, -6, 1.0), 26),
        (1.75, ride(H['hips'], 1.3, -2.2, -0.6), ride(H['hips'], 0, 2.5, 0.2), 26),
        (2.15, ride(H['hips'], 2.6, -1.6, -0.5), ride(H['hips'], 0, 2, 0), 26),
        (2.55, (5.2, -2.4, 1.0), (0.8, -0.9, 1.2), 28),
        (3.0, (5.6, -1.5, 1.15), (1.4, -0.4, 1.3), 30),
        (3.3, (5.75, -1.1, 1.2), (1.7, -0.1, 1.35), 30),
    ]), shakes=[(2.5, 0.12)])


def f2(c):
    """Cut on her backflip: low, leading her backward; arcs round as she lands and tightens for the draw."""
    k.START = 3.0
    fight1(c)
    hip = ride(c.M['hips'])
    k.shoot(c, k.path([
        (2.7, (5.0, 0.9, 0.5), hip, 28),
        (3.0, (5.1, 2.0, 0.45), hip, 28),
        (3.5, (5.7, 6.2, 0.5), hip, 26),
        (4.0, (5.9, 9.8, 0.7), hip, 28),
        (4.6, (5.6, 8.6, 1.25), (2.9, 8.5, 1.55), 36),
        (5.25, (5.5, 7.2, 1.6), (2.9, 8.4, 1.6), 40),
        (5.55, (5.4, 6.9, 1.62), (2.8, 8.2, 1.55), 40),
    ]), shakes=[(4.75, 0.03, 0.3)])


def f3(c):
    """Rushes in behind her dash, swings wide of the hero's shoulder for the parry, orbits through the riposte to look down on her."""
    k.START = 5.25
    fight1(c)
    k.shoot(c, k.path([
        (4.95, (5.3, 11.4, 1.65), (2.2, 6.0, 1.3), 32),
        (5.25, (5.0, 10.6, 1.6), (1.8, 5.0, 1.3), 32),
        (5.55, (3.4, 4.6, 1.5), ride(c.M['hips']), 32),
        (5.8, (2.6, -1.4, 1.6), (0.25, -0.9, 1.3), 26, -5),
        (6.4, (2.9, -1.7, 1.55), (0.35, -0.6, 1.25), 28, -1.5),
        (7.15, (2.6, -2.0, 1.6), (0.6, 0.0, 1.3), 35, 1),
        (8.6, (2.2, -3.4, 2.5), (0.6, 0.3, 1.0), 36),
        (11.0, (1.2, -3.9, 3.4), (0.7, 0.7, 0.6), 38),
        (11.3, (1.12, -4.1, 3.42), (0.7, 0.7, 0.6), 38),
    ]), shakes=[(5.75, 0.07), (7.1, 0.05)])


# ---------- phase 2: one action, four takes ----------

FLURRY = [(3.9, (0.2, -4.5, 0.8)), (4.15, (-4, -8, 1.5)), (4.45, (0.5, -4.5, 0.8)), (4.75, (4, -7.5, 1.5)),
          (5.05, (0.2, -4.2, 0.8)), (5.4, (-3, -1, 2.0)), (5.8, (0.2, -4.5, 0.8)), (6.3, (0.2, -4.5, 0))]
MOONS = [12.7, 13.8, 14.9]               # each forms over her raised hands, is thrown down and lands 1.1 s later


def phase2(c):
    """She rises winged; waterfowl flurry, the hero's teleport and roll; the scarlet bloom; three moons break it."""
    H, M = c.H, c.M
    # 0-3 she rises off her knees into the air, arms lifting as the wings unfold; the burst pushes the hero back
    kneel(M, 0)
    k.place(M, 0.6, (0.7, 0.7), look=(0, -5))
    k.clip(M, 'Standing Death Forward 01', (0.6, 44), (1.6, 22), blend=0.3)      # her fall to her knees, rewound
    k.clip(M, 'Standing 2H Cast Spell 01', (1.5, 38), (2.6, 48), blend=0.5)
    k.pose(M, 1.5, Spine=0, Head=0)
    k.pose(M, 2.6, Spine=15, Head=20)
    k.pose(M, 3.3, Spine=0, Head=0)
    k.place(M, 3.0, (0.7, 0.7, 4.5), look=(0, -5))
    k.key(M['wings'], 1.2, scale=0)
    k.key(M['wings'], 2.6, scale=1)
    burst = glow('Phase2', PINK, 1.0, emit=1.5)     # low emission keeps the pink from clipping to white
    burst.location = (0.7, 0.7, 1.2)
    k.pop(burst, 1.0, 1.5, 2.4, 2.0)
    k.place(H, 0, (0.4, -1.2), look=(0.7, 0.7))
    sword(H, 'Great Sword Idle', (0, 40), (1.0, 64))
    k.place(H, 1.1, (0.4, -1.2), look=(0.7, 0.7))
    k.place(H, 1.9, (0.2, -4.5), look=(0.7, 0.7))
    k.clip(H, 'Sword And Shield Block', (1.0, 1), (2.3, 21), blend=0.15)           # braces as the burst shoves her back
    sword(H, 'Great Sword Idle', (2.3, 1), (4, 40), blend=0.4)
    # 3-3.8 her wind-up; the hero vanishes just before the flurry
    k.place(M, 3.8, (0.7, 0.7, 5.5), look=(0, -5))
    k.clip(M, 'Great Sword Slash', (3.0, 4), (3.85, 15), blend=0.35)
    k.pose(M, 3.3, Hips=0)
    k.pose(M, 3.8, Hips=-30)
    k.pose(M, 4.1, Hips=0)
    k.place(H, 3.8, (0.2, -4.5), look=(0.7, 0.7))
    k.key(H['root'], 3.75, scale=1)
    k.key(H['root'], 3.8, scale=0)
    vanish = glow('Vanish', BLUE, 0.6, emit=2)
    vanish.location = (0.2, -4.5, 1.1)
    k.pop(vanish, 3.73, 3.83, 4.1, 1.6)
    # 3.9-6.3 waterfowl: spinning slashes tearing through the spot where the hero stood
    for i, (s, p) in enumerate(FLURRY):
        k.place(M, s, p, yaw=180 + 200 * (i + 1))
        if i < len(FLURRY) - 1:
            name, a, b = (('Great Sword Slash', 14, 26), ('Stable Sword Inward Slash', 14, 28))[i % 2]
            k.clip(M, name, (s - 0.05, a), (FLURRY[i + 1][0] - 0.05, b), blend=0.08)
    k.clip(M, 'Great Sword Slash', (6.25, 22), (7.0, 30), blend=0.1)
    # 6.6 the hero reappears; 7.4-7.8 the boss's last dash, and the hero rolls under it
    k.place(H, 6.5, (7, -11), look=(0, -4.5))
    k.place(H, 7.3, (7, -11), look=(0, -4.5))
    k.key(H['root'], 6.58, scale=0)
    k.key(H['root'], 6.63, scale=1)
    appear = glow('Appear', BLUE, 0.6, emit=2)
    appear.location = (7, -11, 1.1)
    k.pop(appear, 6.56, 6.66, 7.0, 1.6)
    dash = k.yaw_to((0.2, -4.5), (7, -11)) + 1800          # the flurry left her wound up past 1700 degrees
    k.place(M, 7.0, (0.2, -4.5), yaw=dash)
    k.place(M, 7.4, (0.2, -4.5), yaw=dash)
    k.place(M, 7.75, (7, -10.6, 0.6), yaw=dash)
    k.place(M, 8.05, (9.6, -13.8), yaw=dash)
    k.clip(M, 'Stable Sword Inward Slash', (7.2, 12), (7.8, 27), (8.3, 32), blend=0.15)
    k.place(H, 7.45, (7, -11), look=(3.5, -13))
    k.place(H, 7.75, (5.2, -12), look=(3.5, -13))
    k.place(H, 8.0, (3.5, -13), yaw=120)
    k.clip(H, 'Sprinting Forward Roll', (7.4, 3), (8.1, 30), blend=0.12)
    # 8.4-10.7 she climbs high above the origin, tips over and dives head first; the hero backflips out of reach
    k.place(M, 8.4, (9.6, -13.8, 0.3), yaw=dash)
    k.place(M, 9.6, (0, 0, 14), yaw=1620)                  # facing the hero, still wound up
    k.place(M, 10.3, (0, 0, 14.5), yaw=1620)
    k.place(M, 10.7, (0, 0, 0), yaw=1620)
    k.clip(M, 'Standing 2H Cast Spell 01', (8.3, 40), (9.4, 47), blend=0.3)
    k.clip(M, 'Great Sword Jump Attack', (9.6, 20), (10.3, 25), (10.7, 30), blend=0.3)
    k.pose(M, 8.3, Spine=0)
    k.pose(M, 9.5, Spine=20, Hips=0)
    k.pose(M, 10.3, Hips=-110, Spine=0)
    k.pose(M, 10.7, Hips=-150)
    k.pose(M, 11.2, Hips=0)
    k.clip(H, 'Backflip', (8.2, 6), (8.5, 16), (9.5, 44), (9.8, 54), blend=0.2)
    k.leap(H, 8.5, 9.5, (3.5, -13), (0, -16), 1.1, look=(0, 0))
    sword(H, 'Great Sword Idle', (9.8, 1), (12.0, 54), blend=0.3)
    # 10.7-12.3 the scarlet bloom erupts; 16.0-16.8 it collapses when the third moon breaks it
    bloom = glow('Bloom', PINK, 1.0, emit=1.2)
    k.key(bloom, 10.7, scale=0)
    k.key(bloom, 11.4, scale=(8, 8, 5))
    k.key(bloom, 12.3, scale=(11, 11, 7))
    k.key(bloom, 16.0, scale=(11, 11, 7))
    k.key(bloom, 16.8, scale=0)
    k.place(M, 16.0, (0, 0), yaw=1620)
    kneel(M, 16.05, (0, 0))                                # same heading as 1620, unwound, hidden in the bloom
    k.key(M['wings'], 16.0, scale=1)
    k.key(M['wings'], 17.5, scale=0.6)
    # 12-17.3 the hero raises her staff and rises to hover; three moons form on its tip and are thrown down
    # into the bloom in one flowing rhythm; she sinks back to the ground. Her sword hand stays low.
    k.place(H, 12.0, (0, -16), yaw=0)
    k.clip(H, 'Standing 2H Cast Spell 01', (11.9, 34), (12.5, 44), blend=0.25)
    k.clip(H, 'Standing Death Forward 01', (11.9, 1), blend=0.25, bones=k.ARM_R)
    k.place(H, 12.2, (0, -16), yaw=0)
    k.place(H, 12.9, (0, -16, 3.5), yaw=0)
    k.place(H, 13.9, (0, -16, 3.7), yaw=0)
    k.place(H, 15.0, (0, -16, 3.45), yaw=0)
    k.place(H, 16.3, (0, -16, 3.5), yaw=0)
    k.place(H, 17.3, (0, -16), yaw=0)
    k.clip(H, 'Standing Death Forward 01', (12.5, 1), blend=0.5)               # long body for the hover
    legs = dict(LeftUpLeg=14, LeftLeg=-30, RightUpLeg=-4, RightLeg=-14, LeftFoot=-30, RightFoot=-25)
    k.pose(H, 12.4, Spine=0, **{b: 0 for b in legs})
    k.pose(H, 12.9, **legs)
    k.pose(H, 16.6, **legs)
    k.pose(H, 17.2, **{b: 0 for b in legs})
    for i, s in enumerate(MOONS):
        k.clip(H, 'Standing 2H Cast Spell 01', (s, 38), (s + 0.55, 48), (s + 0.95, 61), blend=0.3,
               bones=('Spine', 'Neck', 'Head') + k.ARM_L)
        k.pose(H, s + 0.55, Spine=8)
        k.pose(H, s + 0.95, Spine=-18)
        moon = glow(f'Moon{i + 1}', WHITE, 0.7, emit=10)
        top = k.where(H['staff'], s + 0.5) + Vector((0, 0, 0.6))
        k.key(moon, s, loc=top - Vector((0, 0.1, 0.1)), scale=0)
        k.key(moon, s + 0.5, loc=top, scale=1)
        k.key(moon, s + 0.62, loc=top + Vector((0, 0.2, -0.2)))
        k.key(moon, s + 1.1, loc=(0, -8, 1.6), scale=1)
        k.key(moon, s + 1.15, scale=0)
    k.pose(H, 16.2, Spine=0)
    sword(H, 'Great Sword Idle', (17.0, 1), (19, 48), blend=0.4)
    flash = glow('Flash', WHITE, 1.0, emit=20)
    flash.location = (0, -8, 1.8)
    k.pop(flash, 16.0, 16.15, 16.5, 3.5)
    break_ceiling(c, 16.05)


def p1(c):
    """Continues the look-down: drops and pulls back in an arc, tilting up as she rises."""
    k.START = 0.0
    phase2(c)
    hip = ride(c.M['hips'])
    k.shoot(c, k.path([
        (-0.3, (1.28, -3.7, 3.38), (0.7, 0.7, 0.6), 38),
        (0.0, (1.2, -3.9, 3.4), (0.7, 0.7, 0.6), 38),
        (1.2, (1.6, -5.5, 2.4), hip, 32),
        (2.5, (2.4, -7.4, 1.2), (0.6, -0.6, 3.4), 24),
        (3.75, (2.6, -8.6, 1.0), (0.5, -1.0, 3.2), 22),
        (4.05, (2.65, -8.95, 0.97), (0.5, -1.3, 3.1), 22),
    ]), shakes=[(1.0, 0.08, 0.8)])


def p2(c):
    """Cut on the vanish. Wide handheld orbit of the flurry; whip-pans to the hero as she reappears and tracks her roll."""
    k.START = 3.75
    phase2(c)
    k.shoot(c, k.path([
        (3.45, (9.6, -11.2, 1.65), (0.3, -3.5, 2.6), 22),
        (3.75, (9.4, -11.6, 1.6), (0.3, -3.8, 2.4), 22),
        (4.7, (7.9, -14.8, 1.7), (0.0, -4.8, 1.5), 22),
        (5.7, (6.8, -17.4, 1.9), (0.0, -4.6, 1.5), 22),
        (6.55, (6.0, -19.0, 1.9), (0.3, -5.0, 1.2), 22),
        (6.8, (6.0, -19.6, 1.8), (7, -11, 1.1), 26),
        (7.6, (6.6, -21.4, 1.6), (6.0, -11.6, 1.0), 26),
        (8.5, (6.6, -22.6, 1.4), (6.4, -13.4, 1.0), 26),
        (8.8, (6.4, -22.9, 1.35), (6.3, -13.6, 1.0), 26),
    ]), hand=3, shakes=[(s, 0.04, 0.25) for s, _ in FLURRY[:7]])


def p3(c):
    """Cut on her climb. Low behind the hero, tilting up after her; crashes down with the dive, driven back by the bloom."""
    k.START = 8.5
    phase2(c)
    hip = ride(c.M['hips'])
    k.shoot(c, k.path([
        (8.2, (5.6, -21.4, 0.52), hip, 20),
        (8.5, (5.2, -21.5, 0.5), hip, 20),
        (9.6, (2.8, -23.3, 0.6), (0, -2, 8), 18),
        (10.3, (2.2, -22.8, 0.9), (0, -1, 9), 18),
        (10.7, (1.6, -19.8, 0.45), (0, 0, 1.2), 20),
        (11.3, (2.4, -22.8, 1.0), (0, 0, 3), 22),
        (12.0, (3.2, -24.2, 1.3), (0, -1, 3.5), 24),
        (12.3, (3.3, -24.5, 1.35), (0, -1, 3.5), 24),
    ]), shakes=[(10.7, 0.18, 0.9)])


def p4(c):
    """Cut on her arm raise. Rises with her, orbiting from front-low round to behind-high as the moons fall into the bloom."""
    k.START = 12.0
    phase2(c)
    H = c.H
    k.shoot(c, k.path([
        (11.7, (1.85, -13.15, 0.62), (0, -16, 1.6), 28),
        (12.0, (1.9, -13.3, 0.7), (0, -16, 1.6), 28),
        (12.9, (5.2, -12.2, 3.0), ride(H['hips'], 0, 0.6, 0.4), 28),
        (13.9, (4.6, -16.6, 4.4), ride(H['hips'], 0, 1.5, 0.3), 28),
        (15.1, (2.5, -19.8, 6.0), (0, -12, 4.2), 30),
        (16.3, (1.8, -21.0, 6.0), (0, -9, 3.2), 30),
        (18.5, (1.6, -22.0, 4.2), (0, -13, 1.2), 30),
        (18.8, (1.58, -22.1, 4.0), (0, -13, 1.1), 30),
    ]), shakes=[(s + 1.1, 0.03, 0.3) for s in MOONS[:2]] + [(16.0, 0.12, 0.8)])


# ---------- ending: one action, three takes ----------

GRACE, SEAT = (0, -0.9), (1.25, -1.9)


def ending(c):
    """She falls and comes apart into light; a grace kindles where she lay; the hero walks to it and sits to rest."""
    H, M = c.H, c.M
    break_ceiling(c, -10)                                  # the roof is already open
    # 0-3.8 she topples forward and dissolves
    kneel(M, 0, (0, 0))
    k.clip(M, 'Standing Death Forward 01', (0.3, 44), (2.6, 96), blend=0.2)
    k.key(M['wings'], 0, scale=0.5)
    k.key(M['wings'], 2.0, scale=0.2)
    k.key(M['root'], 1.5, scale=1)
    k.key(M['root'], 3.8, scale=0)
    mote = k.mat('mote', PINK, emit=10)
    rng = random.Random(3)
    for i in range(50):
        s = rng.uniform(0.3, 2.6)
        x, y = rng.uniform(-0.8, 0.8), rng.uniform(-1.4, 0.4)
        p = k.box(f'Mote{i}', (0.1, 0.1, 0.1), mote)
        k.key(p, s, loc=(x, y, rng.uniform(0.2, 1.2)), scale=0)
        k.key(p, s + 0.4, scale=1)
        k.key(p, s + 1.6, loc=(x + rng.uniform(-2, 2), y + rng.uniform(-1, 2), rng.uniform(3, 8)), scale=0)
    # 3.6-4.4 a grace kindles where she lay
    flame = k.cone('Grace', 0.16, 0.0, 0.5, k.mat('grace', GOLD, emit=2.5), loc=(*GRACE, 0))
    ember = glow('GraceGlow', GOLD, 0.2, emit=2)
    ember.location = (*GRACE, 0.1)
    for ob in (flame, ember):
        k.key(ob, 3.6, scale=0)
        k.key(ob, 4.4, scale=1)
    for i in range(44):                                    # flicker
        k.key(flame, 4.6 + 0.25 * i, scale=(1, 1, rng.uniform(0.8, 1.2)))
    light = k.lamp('GraceLight', GOLD, 0, (*GRACE, 0.5))
    light.data.keyframe_insert('energy', frame=k.F(3.6))
    light.data.energy = 120
    light.data.keyframe_insert('energy', frame=k.F(4.4))
    seat = k.cone('Seat', 0.3, 0.24, 0.42, k.clay(0.4))   # a resting stone rises beside it
    k.key(seat, 3.8, loc=(*SEAT, -0.45))
    k.key(seat, 4.6, loc=(*SEAT, 0))
    # 0-8.2 the hero watches, then walks to the grace; 8.2-10 she turns and sits on the stone beside it
    stand = Vector(SEAT) + 0.45 * (Vector(GRACE) - Vector(SEAT)).normalized()
    face = k.yaw_to(stand, GRACE)
    k.place(H, 0, (0, -5.5), yaw=0)
    k.place(H, 4.4, (0, -5.5), yaw=k.yaw_to((0, -5.5), stand))
    sword(H, 'Great Sword Idle', (0, 1), (4.6, 110))
    k.walk(H, 4.4, 8.2, (0, -5.5), stand)
    blades_down(H, 4.4, 0)
    blades_down(H, 4.9)
    blades_down(H, 8.6, 0)
    k.place(H, 8.6, stand, yaw=face)
    k.clip(H, 'Stand To Sit', (8.3, 1), (8.6, 8), (10.0, 68), blend=0.25)
    k.place(H, 9.0, stand, yaw=face)
    k.place(H, 9.8, SEAT, yaw=face)                        # the clip sits back onto the seat; the root follows
    k.clip(H, 'Female Sitting Pose', (10.0, 1), blend=0.8, turn=-96)


def e1(c):
    """She comes apart into drifting light. Drifting across and lifting with the motes."""
    k.START = 0.0
    ending(c)
    k.shoot(c, k.path([
        (-0.3, (2.75, -8.5, 1.35), (0, 0, 0.9), 42),
        (0.0, (2.6, -8.45, 1.4), (0, 0, 0.9), 42),
        (1.8, (2.0, -8.0, 1.5), (0, -0.5, 0.9), 41),
        (4.0, (1.35, -7.5, 1.6), (0, -0.5, 1.6), 40),
        (4.3, (1.25, -7.42, 1.62), (0, -0.5, 1.7), 40),
    ]))


def e2(c):
    """A grace kindles; tracks beside the hero as she walks to it, settling as she sits."""
    k.START = 4.0
    ending(c)
    k.shoot(c, k.path([
        (3.7, (3.3, -6.6, 1.15), (0.2, -3.0, 0.7), 30),
        (4.0, (3.3, -6.4, 1.15), (0.2, -2.8, 0.7), 30),
        (6.2, (3.4, -4.6, 1.2), ride(c.H['hips'], 0, 1.0, -0.1), 32),
        (8.2, (3.3, -3.1, 1.15), (0.7, -1.2, 0.7), 34),
        (9.0, (3.25, -2.9, 1.1), (0.75, -1.25, 0.65), 35),
        (9.3, (3.22, -2.85, 1.08), (0.75, -1.25, 0.64), 35),
    ]))


def e3(c):
    """She rests by the grace. A slow pull back and up from her, the aim rising through the broken roof to the great tree."""
    k.START = 9.0
    ending(c)
    k.shoot(c, k.path([
        (8.7, (2.75, -3.3, 1.05), (0.8, -1.2, 0.7), 34),
        (9.0, (2.7, -3.4, 1.08), (0.8, -1.2, 0.72), 34),
        (11.5, (2.2, -6.8, 2.1), (0.5, -1.0, 1.0), 28),
        (15.0, (0.6, -15.5, 5.0), (0, 420, 60), 18),
        (15.3, (0.55, -15.8, 5.1), (0, 420, 61), 17.6),
    ]))


SHOTS = [
    ('s01', 'fog gate', 4.0, s01),
    ('s02', 'reveal', 4.0, s02),
    ('s03', 'her line', 5.0, s03),
    ('f1', 'foot to lunge', 3.0, f1),
    ('f2', 'backflip to draw', 2.25, f2),
    ('f3', 'dash parry riposte', 5.75, f3),
    ('p1', 'rise', 3.75, p1),
    ('p2', 'waterfowl and teleport', 4.75, p2),
    ('p3', 'bloom', 3.5, p3),
    ('p4', 'three moons', 6.5, p4),
    ('e1', 'her fall', 4.0, e1),
    ('e2', 'grace', 5.0, e2),
    ('e3', 'the tree', 6.0, e3),
]
