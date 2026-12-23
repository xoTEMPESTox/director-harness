# kit.py cheat-sheet

`harness/kit.py` is the authority; read a function's docstring there when this is not enough.

Contents: conventions, shot file, figures, motion, joints and signs, camera, set and effects, pitfalls.

## Conventions

Metres, Z up, 24 fps. A figure faces +Y at yaw 0; positive yaw turns left; right is +X. All times are seconds of
*sequence time*. `k.START` is the sequence time of a shot's first frame.

## Shot file

```python
import kit as k                       # harness/ is on the path inside Blender

def build_set(c):                     # called first for every shot, in a fresh scene
    k.box('Ground', (400, 400, 0.1), k.clay(0.3), loc=(0, 0, -0.05))
    c.S = k.mannequin('Swordsman', (1.0, 0.35, 0.05), height=1.9)

def action(c):                        # the whole performance, on sequence time
    k.walk(c.S, 0, 2.5, (0, -9), (0, -6))

def d1(c):
    """The camera idea in one line."""
    k.START = 0.0                     # set it before keying anything
    action(c)
    k.shoot(c, k.path([...]))         # last, once the figures are keyed

SHOTS = [('d1', 'walk in', 3.0, d1)]  # id, title, seconds, function; in cut order
```

`c` also carries `c.N` (frames), `c.dur` (seconds) and `c.cam`. The first three `SHOTS` fields must be literals, because
`run.py` reads them without running the file. Titles are burned into the frame by ffmpeg: letters, digits and spaces only (an apostrophe or a
colon breaks the encode).

## Figures

| Call | Notes |
|---|---|
| `mannequin(name, color, height=1.8, caster=False)` | No asset files. Swordsman, or with `caster=True` a robe, a hat and a staff. No `clip()`. |
| `figure(name, color, height=1.8, wings=False, blade=1.1)` | Mixamo X Bot from `assets/mixamo/`. Default: witch hat, robe, staff. `wings=True`: winged helm, hair, wings. |

Both return a dict. `fig['root']` moves it. `fig['hips']`, `['head']`, `['sword']`, `['offhand']` and, on staff carriers,
`['staff']` (the tip) are points for `where()`. `fig['wings']` exists with `wings=True`, starts at scale 0; key its scale to open them.

## Motion

| Call | Notes |
|---|---|
| `place(fig, sec, pos, yaw=None, look=None)` | Key the position; aim with a yaw in degrees or a point to `look` at |
| `walk(fig, s0, s1, p0, p1)` | Straight line, step cycle fitted to the distance. Overwrites leg and arm poses in that span on a mannequin |
| `leap(fig, s0, s1, p0, p1, height, look=None)` | Parabola, root only: pose the body yourself |
| `pose(fig, sec, **bones)` | `pose(S, 3.5, Spine=(-14, 0, -30), LeftLeg=-62)`. Eases between keys, holds after the last |
| `clip(fig, name, *keys, blend=0.25, bones=None, turn=0)` | `figure()` only. `name` is the FBX file name without `.fbx`. Keys are `(sec, clip frame)`; `bones=k.UPPER`, `k.ARM_L` or `k.ARM_R` limits it |
| `key(ob, sec, loc=None, rot=None, scale=None)` | Any object; `rot` in degrees |
| `pop(ob, s0, s_peak, s1, scale)` | Appear, peak, vanish: sparks and blasts |
| `where(ob, sec=None)` | World position now, or at `sec`. Key the figure first |
| `yaw_to(src, dst)` | Yaw in degrees that faces `dst` from `src` |

## Joints and signs

- `mannequin()`: `Hips Spine Head`, and with `Left` or `Right` in front: `Arm ForeArm Hand UpLeg Leg Foot`. No other names.
- `figure()`: the Mixamo bones without their prefix, so also `Spine1 Spine2 Neck LeftShoulder` and so on.
- A number is a rotation about X; a tuple is (X, Y, Z) degrees in the figure's axes (X right, Y forward, Z up), carried
  by the parent joint. On a `figure()` these are offsets on top of the playing clip; on a mannequin they are the pose.

| Want | Use |
|---|---|
| Lean forward | `Spine` negative (`-20`) |
| Head up from a bow | `Head` from `-14` to `0` |
| Arm or thigh forward | `Arm`, `UpLeg` positive; `RightArm=150` is overhead |
| Bend an elbow | `ForeArm` positive (`65`) |
| Bend a knee | `Leg` negative (`-60`), with the thigh forward |
| Lean to its right | `Spine` Y positive: `Spine=(0, 15, 0)` |
| Twist left, or swing a raised arm left | Z positive: `Spine=(0, 0, 25)` |
| Hanging arm out to the side | Y: `LeftArm=(0, 30, 0)`, `RightArm=(0, -30, 0)` |
| Blade tip up | `RightHand` positive. At rest the blade points forward, square to the forearm |
| Toes up | `Foot` positive |

A tuple turns about X first, then Y, then Z.

Bending the knees does not lower the body: lower the figure with a negative Z in `place()` until the feet touch. On a
1.8 m mannequin the hip joint is 0.92 up, thigh and shin are 0.42 each and the sole is 0.08 below the ankle; everything
scales with `height / 1.8`. A knee on the floor therefore needs the root about 0.45 lower: see the end of `duel` in the demo
(`place` at -0.45, `LeftUpLeg=80, LeftLeg=-85, RightUpLeg=0, RightLeg=-88`).

## Camera

| Call | Notes |
|---|---|
| `shoot(ctx, fn, hand=1.0, shakes=())` | `fn(t)` returns `(eye, target, lens_mm[, roll])`. `hand` scales the handheld drift; `shakes` are `(t0, amp[, dur])` |
| `path(points)` | A smooth `fn` through waypoints `(t, eye, target, lens[, roll])` |
| `mix(a, b, u)`, `seg(t, t0, t1)` | Blend points; eased 0 to 1 progress. For a hand-written `fn` |
| `shake(t, t0, amp, dur=0.5)` | What `shakes` uses |

- `eye` and `target` may be functions of `t`, to travel with a figure. Both project files define this helper:
  `def ride(part, dx=0, dy=0, dz=0): return lambda t: k.where(part) + Vector((dx, dy, dz))`
- Put the first waypoint about 0.3 s before the shot and the last about 0.3 s after it, or the camera eases to a stop
  at both cuts.
- A low camera close to a figure crops its head, and hats first. Step back or aim higher, then check the first frames.
- Lens: 20-28 wide and close, 35-50 neutral, 65 and up tight.

## Set and effects

| Call | Notes |
|---|---|
| `clay(shade=0.5)`, `mat(name, color, emit=0.0)` | Shared grey; a coloured or glowing material |
| `box(name, size, material, parent=None, loc=(0, 0, 0), offset=(0, 0, 0))` | Centred on `loc`; `offset` moves the mesh off its origin |
| `ball(name, radius, material, parent=None, loc=(0, 0, 0))` | |
| `cone(name, r1, r2, depth, material, parent=None, loc=(0, 0, 0))` | Stands on `loc`; equal radii make a cylinder |
| `limb(name, r1, r2, length, material, parent, loc=(0, 0, 0))` | Capsule hanging from its joint |
| `rod(name, p, q, r1, r2, material)` | Tapered cylinder between two points: roots, beams |
| `ring(name, radius, width, material, loc=(0, 0, 0))` | Flat, facing +Y: shockwaves, parry bursts |
| `dome(name, radii, material, holes=(), loose=None)` | Cavern shell; returns the `loose` chunks to key away |
| `empty(name, parent=None, loc=(0, 0, 0))` | A joint or marker |
| `lamp(name, color, energy, loc)`, `sun(toward, energy)` | Point light; aims the one sun |
| `flowers(name, radius, material, size=0.3, density=0.2)`, `foliage(obs, leaf, density)` | Skipped with a NOTE unless `VIDEO_TO_BLENDER` points at a clone of the node library |

## Pitfalls

- Fog cards and other see-through helpers block the depth pass. Name them, and list part of the name in `depth_hide` in
  `reskin.json`.
- Use a seeded `random.Random(n)`. `build_set` runs once per shot, and an unseeded set would differ between cuts.
- An object that should appear mid-shot needs a scale-0 key before it, or it is visible from the first frame.

## Measuring

Each render saves its scene as `out/<p>/blend/<shot>.blend`. To find feet or blades under the floor, save this outside the repo
and run `blender -b out/<p>/blend/d3.blend -P low.py` (or the executable in `BLENDER`):

```python
import bpy
s = bpy.context.scene
for f in range(1, s.frame_end + 1, 4):
    s.frame_set(f)
    print('LOW', f, {o.name: round(min((o.matrix_world @ v.co).z for v in o.data.vertices), 2)
                     for o in s.objects if 'Boot' in o.name or 'blade' in o.name})
```

It prints the lowest point of each boot and blade; the demo's floor is at 0. `Boot` is a mannequin part. On a `figure()` the feet
belong to the skinned mesh, so only the blade can be measured this way.
