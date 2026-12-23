"""A ten second duel that needs no asset files: mannequins and primitives only.
See BRIEF.md for the story, projects/malenia/shots.py for what the kit can do with Mixamo figures.

Layout: the swordsman (S, orange) walks in from -Y; the caster (C, teal) waits at the origin, facing him.
Every shot films a slice of the one choreography in duel(). Cameras stay on the +X side, so he is always screen left.
"""
import math
import random

from mathutils import Vector

import kit as k

ORANGE, TEAL, GOLD, WHITE = (1.0, 0.35, 0.05), (0.05, 0.75, 0.7), (1.0, 0.75, 0.3), (0.8, 0.95, 1.0)


def build_set(c):
    """A ring of broken columns on a round stone floor, open to the sky, with an arch behind each fighter."""
    k.box('Ground', (400, 400, 0.1), k.clay(0.3), loc=(0, 0, -0.25))
    for i, r in enumerate((11, 10.4, 5.2, 4.9)):            # a stepped dais with an inlaid ring
        k.cone(f'Floor{i}', r, r, 0.05, k.clay((0.38, 0.5, 0.36, 0.5)[i]), loc=(0, -3, -0.2 + 0.05 * i))
    k.sun((0.5, -0.45, 0.6), 3)
    rng = random.Random(4)
    for i in range(16):
        a = math.tau * (i + 0.5) / 16
        x, y, h = 10 * math.cos(a), -3 + 10 * math.sin(a), rng.choice((1.4, 3.2, 5.5, 5.5))
        k.box(f'Base{i}', (1.3, 1.3, 0.4), k.clay(0.42), loc=(x, y, 0))
        k.cone(f'Column{i}', 0.48, 0.4, h, k.clay(0.5), loc=(x, y, 0.1))
        if h > 5:
            k.box(f'Capital{i}', (1.2, 1.2, 0.35), k.clay(0.42), loc=(x, y, h + 0.2))
    for y in (10, -16):
        for x in (-2.4, 2.4):
            k.box('ArchPost', (1.3, 1.3, 6), k.clay(0.45), loc=(x, y, 0), offset=(0, 0, 3))
        k.box('ArchLintel', (7.2, 1.5, 1.1), k.clay(0.4), loc=(0, y, 6.4))
    c.S = k.mannequin('Swordsman', ORANGE, height=1.9)
    c.C = k.mannequin('Caster', TEAL, height=1.75, caster=True)


def guard(fig, sec):
    """Swordsman, knees soft, blade up in front of him."""
    k.pose(fig, sec, Spine=(-8, 0, 15), Head=(4, 0, -15), RightArm=35, RightForeArm=65, RightHand=-35,
           LeftArm=(25, -12, 0), LeftForeArm=50, LeftUpLeg=28, LeftLeg=-30, LeftFoot=2, RightUpLeg=-14, RightLeg=-22, RightFoot=36)


def duel(c):
    S, C = c.S, c.C
    # 0-3 he walks in, blade low, and settles into his guard; she waits, then lifts her head
    k.pose(S, 0, RightForeArm=12, LeftForeArm=14, RightHand=-50, Head=0)
    k.walk(S, -0.2, 2.5, (0, -9.6), (0, -6.0))
    k.pose(S, 2.5, RightForeArm=12, LeftForeArm=14, RightHand=-50, Head=0)
    guard(S, 3.0)
    k.place(S, 3.0, (0, -5.8, -0.07), yaw=0)
    k.place(C, 0, (0, 0), yaw=180)
    k.pose(C, 0, Spine=0, Head=-14, RightArm=(12, 10, 0), RightForeArm=60, RightHand=18, LeftArm=(4, -8, 0), LeftForeArm=20)
    k.pose(C, 2.0, Head=-14)
    k.pose(C, 2.8, Head=0)
    # 3-4.3 he coils, then drives a long low lunge at her
    k.pose(S, 3.5, Spine=(-14, 0, -30), Head=(8, 0, 30), RightArm=-35, RightForeArm=80, RightHand=-45, LeftArm=55,
           LeftForeArm=25, LeftUpLeg=48, LeftLeg=-62, LeftFoot=14, RightUpLeg=-8, RightLeg=-50, RightFoot=40)
    k.place(S, 3.5, (0, -5.9, -0.2), yaw=0)
    k.pose(S, 3.95, LeftUpLeg=70, LeftLeg=-60, LeftFoot=5, RightUpLeg=-35, RightLeg=-10, RightFoot=-15)
    k.place(S, 3.95, (0, -3.6, -0.05), yaw=0)
    k.pose(S, 4.3, Spine=(-24, 0, 22), Head=(18, 0, -22), RightArm=100, RightForeArm=8, RightHand=-84, LeftArm=-45,
           LeftForeArm=20, LeftUpLeg=72, LeftLeg=-74, LeftFoot=2, RightUpLeg=-50, RightLeg=-8, RightFoot=20)
    k.place(S, 4.3, (0, -1.95, -0.33), yaw=0)
    # 4.0-4.5 she sweeps the staff across and turns the blade aside in a ring of sparks
    k.pose(C, 4.0, Spine=0, RightArm=(12, 10, 0), RightForeArm=60, RightHand=18, LeftArm=(4, -8, 0), LeftForeArm=20)
    k.pose(C, 4.3, Spine=(6, 0, 25), RightArm=(62, 0, 25), RightForeArm=35, RightHand=(-10, 0, 35), LeftArm=(60, 0, -20),
           LeftForeArm=35)
    k.place(C, 4.1, (0, 0), yaw=180)
    k.place(C, 4.55, (0.1, 0.35), yaw=172)
    k.pose(C, 5.0, Spine=(-4, 0, -20), RightArm=(55, 0, -10), RightForeArm=40, RightHand=(-10, 0, -25), LeftArm=35)
    # 4.5-6.4 the deflection swings his arm wide and stands him up off balance; he staggers back into guard
    k.pose(S, 4.7, Spine=(8, 0, -35), Head=(0, 0, 25), RightArm=(70, 0, -55), RightForeArm=15, RightHand=-50,
           LeftArm=(30, -45, 0), LeftForeArm=40, LeftUpLeg=40, LeftLeg=-45, LeftFoot=5, RightUpLeg=-30, RightLeg=-20, RightFoot=25)
    k.place(S, 4.75, (0, -2.5, -0.15), yaw=-8)
    k.pose(S, 5.3, LeftUpLeg=-15, LeftLeg=-20, LeftFoot=30, RightUpLeg=22, RightLeg=-20, RightFoot=0)
    k.place(S, 5.4, (0, -3.6, -0.05), yaw=-4)
    k.pose(S, 5.9, RightArm=(35, 0, -20))
    guard(S, 6.4)
    k.place(S, 6.4, (0, -4.6, -0.07), yaw=0)
    # 5.8-8.3 she steps back and lifts the staff overhead: an orb grows on its tip, and she casts it down at him
    k.place(C, 5.8, (0.1, 0.35), yaw=176)
    k.place(C, 6.6, (0, 1.2), yaw=180)
    k.pose(C, 6.0, Spine=0, Head=0, RightArm=40, RightForeArm=60, RightHand=0, LeftArm=20, LeftForeArm=30)
    k.pose(C, 7.1, Spine=14, Head=14, RightArm=(150, 0, 0), RightForeArm=15, RightHand=-80, LeftArm=(50, -50, 0), LeftForeArm=20)
    k.pose(C, 8.0, Spine=17, RightArm=158, RightHand=-85, RightForeArm=15, LeftArm=(55, -55, 0))
    k.pose(C, 8.3, Spine=-20, Head=0, RightArm=95, RightForeArm=10, RightHand=-70, LeftArm=(-20, -25, 0))
    # 8.6 it bursts on his crossed guard and throws him back down the floor onto one knee
    guard(S, 8.0)
    k.place(S, 8.0, (0, -4.6, -0.07), yaw=0)
    k.pose(S, 8.5, Spine=-20, Head=0, RightArm=(75, 0, 25), RightForeArm=70, RightHand=-60, LeftArm=(75, 0, -20),
           LeftForeArm=75, LeftUpLeg=45, LeftLeg=-50, LeftFoot=8, RightUpLeg=-14, RightLeg=-35, RightFoot=45)
    k.place(S, 8.55, (0, -4.6, -0.15), yaw=0)
    k.pose(S, 8.9, Spine=20, Head=-15, RightArm=(60, 0, -60), RightForeArm=30, LeftArm=(60, 0, 60), LeftForeArm=30,
           LeftUpLeg=50, LeftLeg=-30, RightUpLeg=30, RightLeg=-40)
    k.place(S, 8.95, (0, -6.6, 0.45), yaw=0)
    k.pose(S, 9.5, Spine=-35, Head=20, RightArm=(50, 0, -20), RightForeArm=20, RightHand=-60, LeftArm=(40, -25, 0),
           LeftUpLeg=80, LeftLeg=-85, LeftFoot=5, RightUpLeg=0, RightLeg=-88, RightFoot=-10)
    k.place(S, 9.4, (0, -8.4, -0.45), yaw=0)
    k.place(S, 10.0, (0, -8.8, -0.45), yaw=0)
    effects(c)


def effects(c):
    """Sparks, orb and blast, placed on the keyed action."""
    ring = k.ring('ParryRing', 1.0, 0.1, k.mat('Parry', GOLD, emit=1.5), loc=(0, -0.45, 1.3))
    ring.rotation_euler.z = math.radians(-60)
    k.key(ring, 4.27, scale=0)
    k.key(ring, 4.5, scale=0.75)
    k.key(ring, 4.6, scale=0)
    k.pop(k.ball('Spark', 0.16, k.mat('SparkCore', GOLD, emit=4), loc=(0, -0.45, 1.3)), 4.26, 4.33, 4.55, 1)
    orb = k.ball('Orb', 0.38, k.mat('OrbGlow', TEAL, emit=1.5))
    tip = k.where(c.C['staff'], 8.0) + Vector((0, 0, 0.45))
    k.key(orb, 6.7, loc=k.where(c.C['staff'], 6.7) + Vector((0, 0, 0.3)), scale=0)
    k.key(orb, 8.0, loc=tip, scale=1)
    k.key(orb, 8.2, loc=tip + Vector((0, -0.5, -0.2)))
    k.key(orb, 8.6, loc=(0, -4.0, 1.3), scale=1)
    k.key(orb, 8.65, scale=0)
    k.pop(k.ball('Blast', 1.0, k.mat('BlastCore', WHITE, emit=3), loc=(0, -4.0, 1.3)), 8.58, 8.7, 8.95, 1.1)
    wave = k.ring('Shockwave', 1.0, 0.08, k.mat('Wave', TEAL, emit=1.5), loc=(0, -4.0, 0.1))
    wave.rotation_euler.x = math.radians(90)
    k.key(wave, 8.6, scale=0)
    k.key(wave, 9.3, scale=4.5)
    k.key(wave, 9.6, scale=0)


def ride(part, dx=0, dy=0, dz=0):
    """A k.path() waypoint that follows a figure part."""
    return lambda t: k.where(part) + Vector((dx, dy, dz))


def d1(c):
    """Low behind his shoulder as he walks in, rising to find the caster across the floor."""
    k.START = 0.0
    duel(c)
    hip = c.S['hips']
    k.shoot(c, k.path([
        (-0.3, ride(hip, 1.3, -3.0, -0.5), ride(hip, 0.2, 3, 0.3), 28),
        (1.2, ride(hip, 1.2, -2.7, 0.1), ride(hip, 0.2, 3, 0.3), 30),
        (2.8, ride(hip, 0.95, -2.2, 0.85), (0.1, 0, 1.15), 36),
    ]))


def d2(c):
    """Side on and low, travelling with the lunge, closing in on the clash."""
    k.START = 2.5
    duel(c)
    k.shoot(c, k.path([
        (2.2, (4.6, -6.8, 0.55), (0, -5.0, 1.0), 28),
        (3.5, (4.5, -5.6, 0.55), (0, -4.6, 0.95), 28),
        (4.3, (3.6, -2.2, 0.95), (0, -1.0, 1.15), 28),
        (4.8, (3.3, -1.5, 1.1), (0, -0.9, 1.2), 30),
    ]), shakes=[(4.3, 0.05, 0.3)])


def d3(c):
    """Over her shoulder: he reels from the parry, she steps back and starts to raise the staff."""
    k.START = 4.5
    duel(c)
    k.shoot(c, k.path([
        (4.2, (1.35, 1.9, 1.75), (-0.1, -2.4, 1.0), 30),
        (5.4, (1.75, 2.6, 1.6), (-0.1, -2.6, 1.1), 28),
        (6.8, (2.6, 3.0, 1.2), (0, -1.6, 1.3), 25),
    ]))


def d4(c):
    """Low and wide: the orb grows overhead, falls, and the blast throws him back past the lens."""
    k.START = 6.5
    duel(c)
    k.shoot(c, k.path([
        (6.2, (5.8, -2.6, 0.5), (0, -1.2, 1.7), 21),
        (7.9, (6.2, -3.2, 0.5), (0, -1.6, 1.8), 21),
        (8.6, (6.2, -5.0, 0.6), (0, -3.6, 1.3), 22),
        (10.3, (4.6, -9.4, 0.7), (0, -7.6, 0.9), 24),
    ]), shakes=[(8.6, 0.12, 0.7)])


SHOTS = [
    ('d1', 'walk in', 2.5, d1),
    ('d2', 'lunge', 2.0, d2),
    ('d3', 'parry', 2.0, d3),
    ('d4', 'spell', 3.5, d4),
]
