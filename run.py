"""Driver. Rendering and review need only the Python standard library; `serve` needs requirements.txt.

    python run.py animatic --project demo              build and render every shot, cut them into out/<project>/animatic.mp4
    python run.py animatic --project demo --shots d2   re-render only those shots, then recut
    python run.py sheet --project demo                 contact sheet of the rendered shots, one frame per second
    python run.py depth --project demo --shots d2      depth control clip per shot
    python run.py handoff --project demo --shots d2 --model seedance    clean clip, reference images and prompt.md
    python run.py compare --inputs a.mp4 b.mp4 --labels Blockout "Model A" --out x.mp4
    python run.py serve                                studio and local API on http://localhost:8000

Set BLENDER and FFMPEG if they are not on PATH.
"""
import argparse
import sys

from harness import handoff, pipeline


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
    p = sub.add_parser('serve')
    p.add_argument('--host', default='127.0.0.1')
    p.add_argument('--port', type=int, default=8000)
    p.add_argument('--jobs', type=int, default=4)
    return ap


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
    else:
        from harness import server
        server.serve(a.host, a.port, a.jobs)


if __name__ == '__main__':
    try:
        main(parser().parse_args())
    except pipeline.Problem as e:
        sys.exit(str(e))
