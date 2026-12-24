"""Wan 2.2 Fun Control 14B on a ComfyUI server: depth control clip, one reference image and a prompt.

The graph is ComfyUI's own template with the 4-step LoRAs, exported in API format; only its inputs are changed.
"""
import json
import random
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

from harness import settings
from harness.pipeline import Problem

GRAPH = Path(__file__).with_name('wan2_2_fun_control_4step.json')
FOLDERS = {'UNETLoader': 'diffusion_models', 'VAELoader': 'vae', 'CLIPLoader': 'text_encoders', 'LoraLoaderModelOnly': 'loras',
           'FrameInterpolationModelLoader': 'frame_interpolation'}      # where ComfyUI looks for each loader's files


def call(path, data=None, content_type='application/json'):
    req = urllib.request.Request(settings.get('COMFY_URL').rstrip('/') + path, data, {'Content-Type': content_type})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise Problem(f'ComfyUI refused {path}: {e.read().decode(errors="replace")[:600]}')
    except OSError as e:
        raise Problem(f'No ComfyUI at {settings.get("COMFY_URL")}: {e}')


def upload(path):
    """Put a file in ComfyUI's input folder; returns the name it is known by there."""
    name, edge = f'studio_{uuid.uuid4().hex[:12]}{path.suffix}', uuid.uuid4().hex
    body = (f'--{edge}\r\nContent-Disposition: form-data; name="image"; filename="{name}"\r\n'
            'Content-Type: application/octet-stream\r\n\r\n').encode() + path.read_bytes() + f'\r\n--{edge}--\r\n'.encode()
    return json.loads(call('/upload/image', body, f'multipart/form-data; boundary={edge}'))['name']


def build(prompt, control, ref, length, seed):
    """The template graph with this job's inputs. Without a reference image the model has only the prompt and control."""
    g = json.loads(GRAPH.read_text(encoding='utf-8'))

    def node(kind):
        return next(k for k, n in g.items() if n['class_type'] == kind)
    wan = g[node('Wan22FunControlToVideo')]['inputs']
    wan.update(width=832, height=480, length=length)
    g[wan['positive'][0]]['inputs']['text'] = prompt
    g[node('LoadVideo')]['inputs']['file'] = control
    if ref:
        g[node('LoadImage')]['inputs']['image'] = ref
    else:
        del wan['ref_image'], g[node('LoadImage')]
    for n in g.values():
        if n['inputs'].get('add_noise') == 'enable':
            n['inputs']['noise_seed'] = seed
    return g


def submit(graph):
    return json.loads(call('/prompt', json.dumps({'prompt': graph}).encode()))['prompt_id']


def fetch(job, graph, dest, started=lambda: None, saving=lambda: None):
    """Wait for a submitted graph and write the video it saved to `dest`."""
    sampling = False                                          # step counts are only sent over ComfyUI's websocket
    while job not in (done := json.loads(call(f'/history/{job}'))):
        if not sampling and any(job in entry for entry in json.loads(call('/queue'))['queue_running']):
            sampling = True
            started()
        time.sleep(3)
    if done[job]['status']['status_str'] != 'success':
        raise Problem('ComfyUI failed: ' + json.dumps(done[job]['status']['messages'])[-800:])
    # only SaveVideo's output: LoadVideo lists the control clip among the outputs too
    saved = done[job]['outputs'][next(k for k, n in graph.items() if n['class_type'] == 'SaveVideo')]
    video = next(f for files in saved.values() for f in files if isinstance(f, dict) and 'filename' in f)
    saving()
    query = urllib.parse.urlencode({k: video[k] for k in ('filename', 'subfolder', 'type')})
    dest.write_bytes(call('/view?' + query))


def generate(folder, prompt, dest, say):
    from harness.pipeline import frame_count
    control, ref = folder / '1_control_depth.mp4', next(folder.glob('2_image1_*.png'), None)
    graph = build(prompt, upload(control), ref and upload(ref), frame_count(control), random.randrange(2 ** 32))
    job = submit(graph)
    say('queued', f'queued in ComfyUI (job {job})')
    fetch(job, graph, dest, lambda: say('sampling', 'ComfyUI is sampling and encoding'),
          lambda: say('saving', 'fetching the clip'))


def missing(path):
    """What this ComfyUI lacks to run a graph file: nodes, and model files with the folder each belongs in."""
    lacks = []
    for n in json.loads(path.read_text(encoding='utf-8')).values():
        kind = n['class_type']
        info = json.loads(call('/object_info/' + kind)).get(kind)
        if not info:
            lacks.append(f'node {kind}')
            continue
        for field, value in n['inputs'].items():
            if str(value).endswith('.safetensors'):
                spec = info['input']['required'][field]       # [[names]] or, in newer nodes, ["COMBO", {"options": [names]}]
                if value not in (spec[0] if isinstance(spec[0], list) else spec[1]['options']):
                    lacks.append(f'{value} in models/{FOLDERS[kind]}' if kind in FOLDERS else value)
    return lacks


def test():
    """Every node of the graph exists, and every model file it names is installed."""
    system = json.loads(call('/system_stats'))['system']
    if lacks := missing(GRAPH):
        raise Problem('ComfyUI is running but lacks: ' + ', '.join(lacks))
    return f'ComfyUI {system.get("comfyui_version", "")} is ready, all models found.'
