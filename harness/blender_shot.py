"""Builds and renders one shot. Run by run.py:

    blender -b --factory-startup -P harness/blender_shot.py -- <project> <shot id> <out dir> <width> <height>
"""
import importlib
import sys
from pathlib import Path
from types import SimpleNamespace

import bpy

ROOT = Path(__file__).resolve().parent.parent
project, sid, out, width, height = sys.argv[sys.argv.index('--') + 1:]
sys.path[:0] = [str(ROOT / 'harness'), str(ROOT / 'projects' / project)]

import kit  # noqa: E402

shots = importlib.import_module('shots')
title, seconds, fn = next(s[1:] for s in shots.SHOTS if s[0] == sid)

ctx = SimpleNamespace(cam=kit.new_scene(int(width), int(height)), N=int(round(seconds * kit.FPS)), dur=seconds)
shots.build_set(ctx)
fn(ctx)

sc = bpy.context.scene
sc.frame_start, sc.frame_end = 1, ctx.N
out = Path(out)
(out / 'blend').mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'blend' / f'{sid}.blend'))
sc.render.filepath = str(out / 'frames' / sid) + '/'
bpy.ops.render.render(animation=True)
