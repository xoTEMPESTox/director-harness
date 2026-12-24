"""Optional last step for a generated clip: upscale it, then raise its frame rate. Free and local, through ComfyUI.

Upscaling is SeedVR2 7B. The new frames are RIFE 4.26 midpoints, taken repeatedly: asked for any other moment, RIFE bunches
its frames around the real ones and the motion stutters. Neither step works across a cut, so a clip is split at its cuts.
"""
import copy
import json
import re
import subprocess
import tempfile
from fractions import Fraction
from pathlib import Path

from harness import pipeline
from harness.pipeline import Problem
from harness.providers import comfyui

UPSCALE = comfyui.GRAPH.with_name('seedvr2_upscale.json')
INTERPOLATE = comfyui.GRAPH.with_name('rife_interpolate.json')
SOURCES = 'https://huggingface.co/Comfy-Org/SeedVR2 and https://huggingface.co/Comfy-Org/frame_interpolation'
NTSC = {'23.98': Fraction(24000, 1001), '29.97': Fraction(30000, 1001), '59.94': Fraction(60000, 1001)}      # as ffmpeg prints them
BATCH = 192                                                   # interpolated frames per job; at 1080p that is 5 GB of RAM


def probe(clip):
    """(width, height, fps) of a video, from what ffmpeg prints about it."""
    if not pipeline.FFMPEG:
        raise Problem('Set FFMPEG, or put ffmpeg on PATH.')
    text = subprocess.run([pipeline.FFMPEG, '-hide_banner', '-i', str(clip)], capture_output=True, text=True, errors='replace').stderr
    found = re.search(r'Video:.*?, (\d+)x(\d+).*?, ([\d.]+) fps', text)
    if not found:
        raise Problem(f'{clip} is not a video ffmpeg can read.')
    return int(found[1]), int(found[2]), NTSC.get(found[3]) or Fraction(found[3])


def segments(clip, fps, frames):
    """(first frame, length) between hard cuts. The threshold sits between the softest cut in this repo's clips (0.19) and
    their fastest motion (0.14); a false cut only holds a frame for a moment."""
    out = subprocess.run([pipeline.FFMPEG, '-loglevel', 'error', '-i', str(clip), '-vf', "select='gt(scene,0.17)',metadata=print:file=-",
                          '-f', 'null', '-'], capture_output=True, text=True, check=True).stdout
    starts = [0]
    for t in re.findall(r'pts_time:([\d.]+)', out):
        cut = round(float(t) * fps)
        if cut - starts[-1] > 1 and frames - cut > 1:         # a single frame has nothing to interpolate with
            starts.append(cut)
    return [(a, b - a) for a, b in zip(starts, starts[1:] + [frames])]


def batches(first, length, size):
    """(first frame, new frames, frames to load) for the jobs of one segment. A job also loads the next one's first
    frame, so the motion has no gap between jobs; nothing follows the last one."""
    starts = list(range(first, first + length, size))
    if first + length - starts[-1] == 1 and len(starts) > 1:
        starts.pop()
    ends = starts[1:] + [first + length]
    return [(a, b - a, b - a + (b != ends[-1])) for a, b in zip(starts, ends)]


def doublings(fps, target):
    """How often to double the frame rate, so that picking the nearest frame is off by at most a sixth of a target frame."""
    n = 1
    while fps * 2 ** n < 3 * target:
        n += 1
    return n


def upscale_graph(file, first, length, size):
    g = json.loads(UPSCALE.read_text(encoding='utf-8'))
    g['load']['inputs']['file'] = file
    g['cut']['inputs'].update(batch_index=first, length=length)
    g['resize']['inputs'].update({'resize_type.width': size[0], 'resize_type.height': size[1]})
    return g


def interpolate_graph(file, first, length, times):
    g = json.loads(INTERPOLATE.read_text(encoding='utf-8'))
    g['load']['inputs']['file'] = file
    g['cut']['inputs'].update(batch_index=first, length=length)
    last = 'double'
    for i in range(1, times):
        g[f'double{i}'] = copy.deepcopy(g['double'])
        g[f'double{i}']['inputs']['images'] = [last, 0]
        last = f'double{i}'
    g['vid']['inputs']['images'] = [last, 0]
    return g


def plan(clip, height=1080, fps=60):
    """What there is to do for a clip: {'size': (w, h) or None, 'doublings': n or 0, 'name': suffix, 'settings': text}.
    A height or fps of 0 leaves that step out, and so does a clip that already has it."""
    w, h, rate = probe(clip)
    size = (round(w * height / h / 2) * 2, height) if height > h else None
    times = doublings(rate, fps) if fps > rate else 0
    if not size and not times:
        raise Problem(f'Nothing to do: the clip is {w}x{h} at {float(rate):g} fps.')
    steps = ([f'SeedVR2 7B, {w}x{h} to {size[0]}x{size[1]}'] if size else []) + (
        [f'RIFE 4.26, {float(rate):g} to {fps} fps'] if times else [])
    lacks = (comfyui.missing(UPSCALE) if size else []) + (comfyui.missing(INTERPOLATE) if times else [])
    if lacks:
        raise Problem(f'ComfyUI lacks: {", ".join(dict.fromkeys(lacks))}. The model files are at {SOURCES}; the nodes are '
                      "part of ComfyUI itself, tested with 0.49.3.")
    return {'size': size, 'doublings': times, 'rate': rate, 'fps': fps if times else rate, 'settings': '; '.join(steps),
            'name': '_'.join(([f'{height}p'] if size else []) + ([f'{fps}fps'] if times else []))}


def enhance(clip, dest, todo, say):
    """Carry out a plan() and write the result to `dest`. Calls say(stage, message, done, total)."""
    frames = pipeline.frame_count(clip)
    parts = segments(clip, todo['rate'], frames)
    m = 2 ** todo['doublings']
    pieces = [b for first, length in parts for b in batches(first, length, max(2, BATCH // m))] if todo['doublings'] else []
    total, done = len(parts) * bool(todo['size']) + len(pieces) + 1, 0

    def run(stage, graphs, folder):
        nonlocal done
        jobs = [(comfyui.submit(g), g) for g in graphs]
        say('queued', f'{len(jobs)} {stage} jobs queued in ComfyUI', done, total)
        files = []
        for i, (job, graph) in enumerate(jobs, 1):
            files.append(folder / f'{stage}{i}.mp4')
            comfyui.fetch(job, graph, files[-1], lambda: say(stage, f'{stage} {i} of {len(jobs)}', done, total))
            done += 1
        return files

    with tempfile.TemporaryDirectory() as tmp:
        tmp, source = Path(tmp), clip
        if todo['size']:
            name = comfyui.upload(clip)
            files = run('upscaling', [upscale_graph(name, *part, todo['size']) for part in parts], tmp)
            source = tmp / 'upscaled.mp4'
            join(files, [length for _, length in parts], todo['rate'], source)
        rate = todo['rate']
        if pieces:
            name, rate = comfyui.upload(source), rate * m
            files = run('interpolating', [interpolate_graph(name, first, load, todo['doublings']) for first, _, load in pieces], tmp)
            source = tmp / 'interpolated.mp4'
            join(files, [new * m for _, new, _ in pieces], rate, source, todo['fps'])
        say('saving', 'encoding the clip', done, total)
        pipeline.ffmpeg('-i', source, '-i', clip, '-map', '0:v', '-map', '1:a?', *pipeline.X264, '-c:a', 'aac', '-movflags', '+faststart', dest)
    return dest


def join(files, lengths, rate, dest, fps=None):
    """Put the pieces back together at `rate`, or resampled from it to `fps`. Each gives exactly its length: a surplus frame is the next piece's first, and
    where a cut leaves the last moments without a next frame, the last one is held."""
    chains = [f'[{i}:v]setpts=N/({rate})/TB,tpad=stop=-1:stop_mode=clone,trim=end_frame={n},setpts=N/({rate})/TB[p{i}]'
              for i, n in enumerate(lengths)]
    pipeline.ffmpeg(*[a for f in files for a in ('-r', rate, '-i', f)], '-filter_complex',
                    ';'.join(chains) + ';' + ''.join(f'[p{i}]' for i in range(len(files)))
                    + f'concat=n={len(files)}' + (f',fps={fps}' if fps else ''), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', 8, dest)
