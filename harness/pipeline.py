"""Host side of the harness: runs Blender and ffmpeg, one function per run.py step. Standard library only.

Everything lands in out/<project>/: log/, blend/ and frames/ per shot, shots/ (labelled clips), animatic.mp4,
sheets/, depth/ and handoff/.
"""
import ast
import concurrent.futures as futures
import math
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

VERSION = '0.1.0'
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'out'
BLENDER = os.environ.get('BLENDER') or shutil.which('blender')
FFMPEG = os.environ.get('FFMPEG') or shutil.which('ffmpeg')
FPS = 24
FONT = "fontfile='C\\:/Windows/Fonts/arialbd.ttf'" if os.name == 'nt' else "font='Sans Bold'"
X264 = ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18']


class Problem(Exception):
    """Something the person running the harness can fix; shown to them without a traceback."""


def shot_table(project):
    """Reads (id, title, seconds) from the project's SHOTS list without importing bpy code."""
    tree = ast.parse((ROOT / 'projects' / project / 'shots.py').read_text(encoding='utf-8'))
    for node in tree.body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], 'id', None) == 'SHOTS':
            return [tuple(ast.literal_eval(e) for e in row.elts[:3]) for row in node.value.elts]
    raise Problem('shots.py has no SHOTS list')


def pick(project, ids):
    """Rows of the shot table for a list of shot ids, in cut order; all of them when ids is empty."""
    table = shot_table(project)
    unknown = set(ids or ()) - {s[0] for s in table}
    if unknown:
        raise Problem(f'{project} has no shot {", ".join(sorted(unknown))}; it has {", ".join(s[0] for s in table)}')
    return [s for s in table if not ids or s[0] in ids]


def check_assets(project):
    """A project may list the files it needs, one path per line, in assets.txt."""
    listing = ROOT / 'projects' / project / 'assets.txt'
    lines = listing.read_text(encoding='utf-8').splitlines() if listing.exists() else []
    missing = [f for f in lines if f and not f.startswith('#') and not (ROOT / f).exists()]
    if missing:
        raise Problem(f'{project} needs files that are not in this repo (see {listing.relative_to(ROOT)}). Missing:\n  '
                         + '\n  '.join(missing))


def ffmpeg(*args, cwd=None):
    if not FFMPEG:
        raise Problem('Set FFMPEG, or put ffmpeg on PATH.')
    subprocess.run([FFMPEG, '-y', '-loglevel', 'error', *map(str, args)], check=True, cwd=cwd)


def blender(log, *args):
    """Run headless Blender with its output in `log`; lines a script starts with NOTE are passed on to the terminal."""
    if not BLENDER:
        raise Problem('Set BLENDER, or put blender on PATH.')
    log.parent.mkdir(parents=True, exist_ok=True)
    with log.open('w') as fh:
        rc = subprocess.run([BLENDER, '-b', *map(str, args)], stdout=fh, stderr=subprocess.STDOUT).returncode
    text = log.read_text(errors='replace')
    if rc:
        raise RuntimeError(f'{log.stem} failed, see {log}\n' + text[-1500:])
    for line in text.splitlines():
        if line.startswith('NOTE'):
            print(line, flush=True)


# ---------- animatic ----------

def render_shot(project, sid, size, out):
    shutil.rmtree(out / 'frames' / sid, ignore_errors=True)
    blender(out / 'log' / f'{sid}.log', '--factory-startup', '--python-exit-code', 1, '-P', ROOT / 'harness' / 'blender_shot.py',
            '--', project, sid, out, *size)
    print('rendered', sid, flush=True)


def encode_shot(out, sid, title, seconds):
    (out / 'shots').mkdir(exist_ok=True)                      # the label goes through a file, so any character is safe
    (out / 'shots' / f'{sid}.txt').write_text(f'{sid.upper()}  {title}  {seconds:g}s', encoding='utf-8')
    ffmpeg('-framerate', FPS, '-i', out / 'frames' / sid / '%04d.png',
           '-vf', f'drawtext={FONT}:textfile={sid}.txt:expansion=none:x=h*16/540:y=h-h*40/540:fontsize=h*24/540:fontcolor=white:'
                  'box=1:boxcolor=black@0.6', *X264, out / 'shots' / f'{sid}.mp4', cwd=out / 'shots')


def animatic(project, ids=None, size=(960, 540), jobs=4, rendered=lambda sid: None, out=None):
    """Render and label the shots, then recut every shot rendered so far. `rendered` is called after each one.
    `out` replaces out/<project>, for a second render at another size."""
    todo, out = pick(project, ids), Path(out or OUT / project).resolve()
    check_assets(project)

    def one(shot):
        render_shot(project, shot[0], size, out)
        encode_shot(out, *shot)
        rendered(shot[0])
    with futures.ThreadPoolExecutor(max_workers=jobs) as ex:
        list(ex.map(one, todo))
    cut = [s for s in shot_table(project) if (out / 'shots' / f'{s[0]}.mp4').exists()]
    # scaled, because shots left from an earlier run may have another size
    ffmpeg(*joined(out, cut), '-vf', f'scale={size[0]}:{size[1]}', *X264, out / 'animatic.mp4')
    print(out / 'animatic.mp4', f'{sum(s[2] for s in cut):g}s, {len(cut)} shots')
    return out / 'animatic.mp4'


def joined(out, shots):
    """ffmpeg input arguments that read the labelled clips of `shots` as one."""
    listing = out / 'cut.txt'
    listing.write_text(''.join(f"file 'shots/{s[0]}.mp4'\n" for s in shots))
    return '-f', 'concat', '-safe', '0', '-i', listing


# ---------- review and guide clips ----------

def need_render(project, shots, folder, suffix):
    missing = [s[0] for s in shots if not (OUT / project / folder / (s[0] + suffix)).exists()]
    if missing:
        raise Problem(f'Not rendered yet: {", ".join(missing)}. Run: '
                         f'python run.py animatic --project {project} --shots {",".join(missing)}')


def sheet(project, ids=None, name=None):
    """Contact sheet, one labelled frame per second, for reviewing motion and staging by eye."""
    shots, out = pick(project, ids), OUT / project
    need_render(project, shots, 'shots', '.mp4')
    png = out / 'sheets' / ((name or '_'.join(ids or ['all'])) + '.png')
    png.parent.mkdir(exist_ok=True)
    tiles = math.ceil(sum(round(s[2] * FPS) for s in shots) / FPS)
    cols = min(tiles, 5)
    ffmpeg(*joined(out, shots), '-frames:v', 1, '-vf',
           f"select='not(mod(n,{FPS}))',scale=480:270,tile={cols}x{math.ceil(tiles / cols)}:padding=4", png)
    print(png)
    return png


def depth(project, ids):
    """Depth control clip per shot (near white, far black) from the .blend its render saved. Objects whose names
    contain a string in reskin.json's depth_hide (fog cards) are left out."""
    from harness.handoff import reskin
    shots, out = pick(project, ids), OUT / project
    need_render(project, shots, 'blend', '.blend')
    hide = ','.join(reskin(project).get('depth_hide', []))
    clips = []
    for sid, _, _ in shots:
        frames = out / 'depth' / sid
        shutil.rmtree(frames, ignore_errors=True)
        blender(out / 'log' / f'{sid}_depth.log', out / 'blend' / f'{sid}.blend', '--python-exit-code', 1,
                '-P', ROOT / 'harness' / 'blender_depth.py', '--', frames, hide)
        clips.append(out / 'depth' / f'{sid}.mp4')
        ffmpeg('-framerate', FPS, '-i', frames / '%04d.png', *X264, clips[-1])
        print(clips[-1], flush=True)
    return clips


def clean_clip(frame_dirs, dest, size=(1280, 720), fps=FPS, extra=0):
    """Unlabelled clip of rendered frame folders, joined in order; `extra` repeats the last frame that many times."""
    scale = ''.join(f'[{i}]scale={size[0]}:{size[1]}:flags=lanczos,setsar=1[v{i}];' for i in range(len(frame_dirs)))
    ffmpeg(*[a for d in frame_dirs for a in ('-framerate', FPS, '-i', d / '%04d.png')], '-filter_complex',
           scale + ''.join(f'[v{i}]' for i in range(len(frame_dirs)))
           + f'concat=n={len(frame_dirs)},fps={fps},tpad=stop_mode=clone:stop={extra}', *X264, dest)


def frame_count(clip):
    """Frames in a clip, counted by decoding it: the harness needs ffmpeg but not ffprobe."""
    run = subprocess.run([FFMPEG, '-i', str(clip), '-map', '0:v:0', '-f', 'null', '-progress', '-', '-nostats', '-'],
                         capture_output=True, text=True, check=True)
    return int(re.findall(r'^frame=\s*(\d+)', run.stdout, re.M)[-1])


def compare(inputs, labels, dest):
    """Labelled side-by-side panels, 640x360 each, as long as the shortest input."""
    dest = Path(dest).resolve()
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:                # labels go through files, so any character is safe
        chains = []
        for i, label in enumerate(labels):
            Path(tmp, f'{i}.txt').write_text(label, encoding='utf-8')
            chains.append(f'[{i}:v]fps={FPS},scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:-1:-1,setsar=1,'
                          f'drawtext={FONT}:textfile={i}.txt:expansion=none:x=12:y=10:fontsize=22:fontcolor=white:'
                          f'box=1:boxcolor=black@0.6[p{i}]')
        panels = ''.join(f'[p{i}]' for i in range(len(labels)))
        ffmpeg(*[a for f in inputs for a in ('-i', Path(f).resolve())], '-filter_complex',
               ';'.join(chains) + f';{panels}hstack=inputs={len(labels)}:shortest=1', *X264, dest, cwd=tmp)
    print(dest)
    return dest
