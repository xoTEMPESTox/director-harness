"""Driver. Rendering and review need only the Python standard library; `serve` needs requirements.txt.

    python run.py animatic --project demo              build and render every shot, cut them into out/<project>/animatic.mp4
    python run.py animatic --project demo --shots d2   re-render only those shots, then recut
    python run.py sheet --project demo                 contact sheet of the rendered shots, one frame per second
    python run.py depth --project demo --shots d2      depth control clip per shot
    python run.py handoff --project demo --shots d2 --model seedance    clean clip, reference images and prompt.md
    python run.py compare --inputs a.mp4 b.mp4 --labels Blockout "Model A" --out x.mp4
    python run.py enhance out/demo/clips/d2/x.mp4       upscale a generated clip to 1080p and 60 fps, through ComfyUI
    python run.py enhance --project demo --shot d2 --clip 1a2b3c4d      the same for a clip in the Studio
    python run.py serve                                studio and local API on http://localhost:8000

Set BLENDER and FFMPEG if they are not on PATH.
"""
import argparse
import sys
from pathlib import Path

from harness import enhance, handoff, pipeline, studio


def parser():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='step', required=True)

    def per_shot(name, required):
        p = sub.add_parser(name)
        p.add_argument('--project', default='malenia')
        p.add_argument('--shots', type=lambda s: s.split(','), required=required, help='comma-separated shot ids')
        return p
    p = per_shot('animatic', required=False)
    p.add_argument('--jobs', type=int, default=4)
    p.add_argument('--width', type=int, default=960)
    p.add_argument('--height', type=int, default=540)
    p.add_argument('--out', help='folder for the render instead of out/<project>, for a second copy at another size')
    per_shot('sheet', required=False)
    per_shot('depth', required=True)
    per_shot('handoff', required=True).add_argument('--model', choices=list(handoff.MODELS), required=True)
    p = sub.add_parser('compare')
    p.add_argument('--inputs', nargs='+', required=True)
    p.add_argument('--labels', nargs='+', required=True)
    p.add_argument('--out', required=True)
    p = sub.add_parser('enhance')
    p.add_argument('input', nargs='?', help='a video file; or name a Studio clip with --project, --shot and --clip')
    p.add_argument('--project')
    p.add_argument('--shot')
    p.add_argument('--clip', help='id of the clip in out/<project>/clips/<shot>/clips.json')
    p.add_argument('--height', type=int, default=1080, help='0 leaves the upscale out')
    p.add_argument('--fps', type=int, default=60, help='0 leaves the interpolation out')
    p = sub.add_parser('serve')
    p.add_argument('--host', default='127.0.0.1')
    p.add_argument('--port', type=int, default=8000)
    p.add_argument('--jobs', type=int, default=4)
    return ap


def enhance_clip(a):
    named = a.project and a.shot and a.clip
    if bool(a.input) == bool(named) or not named and (a.project or a.shot or a.clip):
        raise pipeline.Problem('enhance needs either a video file, or --project, --shot and --clip together.')
    if a.height < 0 or a.height % 2 or a.fps < 0:
        raise pipeline.Problem('--height must be an even number and --fps a positive one; 0 leaves that step out.')
    source, model = studio.clip_source(a.project, a.shot, a.clip) if named else (Path(a.input), None)
    if not source.exists():
        raise pipeline.Problem(f'No file {source}')
    todo = enhance.plan(source, a.height, a.fps)
    dest = source.with_name(f'{source.stem}_{todo["name"]}.mp4')
    if dest.exists():
        raise pipeline.Problem(f'{dest} already exists.')
    enhance.enhance(source, dest, todo, lambda stage, message, done, total: print(f'[{done}/{total}] {message}', flush=True))
    if named:
        studio.add_clip(a.project, a.shot, dest, model, enhanced={'source': a.clip, 'settings': todo['settings']})
    print(dest, todo['settings'], sep='\n')


def main(a):
    if a.step == 'animatic':
        pipeline.animatic(a.project, a.shots, (a.width, a.height), a.jobs, out=a.out)
    elif a.step == 'sheet':
        pipeline.sheet(a.project, a.shots)
    elif a.step == 'depth':
        pipeline.depth(a.project, a.shots)
    elif a.step == 'handoff':
        handoff.handoff(a.project, a.shots, a.model)
    elif a.step == 'compare':
        if len(a.inputs) != len(a.labels) or len(a.inputs) < 2:
            raise pipeline.Problem('compare needs two or more --inputs and one label for each.')
        pipeline.compare(a.inputs, a.labels, a.out)
    elif a.step == 'enhance':
        enhance_clip(a)
    else:
        from harness import server
        server.serve(a.host, a.port, a.jobs)


if __name__ == '__main__':
    try:
        main(parser().parse_args())
    except (pipeline.Problem, LookupError) as e:
        sys.exit(str(e))
