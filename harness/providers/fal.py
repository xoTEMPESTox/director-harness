"""Seedance 2.6 reference-to-video on fal.ai: blockout clip, reference images and a prompt. PAID.

UNTESTED against the live API: written from these docs (read 24 Dec 2026), only the request building is unit-tested.
  model and fields: https://fal.ai/models/bytedance/seedance-2.6/reference-to-video/llms.txt
  queue:            https://fal.ai/docs/documentation/model-apis/inference/queue
  file inputs:      https://fal.ai/docs/documentation/model-apis/fal-cdn (data URIs; it advises its SDK's CDN upload for
                    large files, so switch to that if requests of a few MB turn out to be refused or slow)
  key check:        https://fal.ai/docs/platform-apis/v1/models/pricing.md
"""
import base64
import json
import math
import mimetypes
import time
import urllib.error
import urllib.request

from harness import settings
from harness.pipeline import FPS, Problem, frame_count

MODEL = 'bytedance/seedance-2.6/reference-to-video'


def call(url, body=None):
    req = urllib.request.Request(url, body and json.dumps(body).encode(), {
        'Authorization': 'Key ' + settings.get('FAL_KEY'), 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise Problem(f'fal.ai answered {e.code}: {e.read().decode(errors="replace")[:600]}')
    except OSError as e:
        raise Problem(f'fal.ai cannot be reached: {e}')


def data_uri(path):
    return f'data:{mimetypes.guess_type(path.name)[0]};base64,' + base64.b64encode(path.read_bytes()).decode()


def build(folder, prompt, seconds):
    """Request body. The model takes reference clips of 1.8 to 30.2 s and makes whole seconds from 4 to 30."""
    if not 1.8 <= seconds <= 30.2:
        raise Problem(f'Seedance takes reference clips of 1.8 to 30.2 s; this one is {seconds:g} s.')
    return {'prompt': prompt.replace('@Video ', '@Video').replace('@Image ', '@Image'),      # fal spells them @Image1
            'task': 'reference',
            'video_urls': [data_uri(folder / '1_video_blockout.mp4')],
            'image_urls': [data_uri(f) for f in sorted(folder.glob('*_image*.png'))],
            'duration': str(min(30, max(4, math.ceil(seconds)))),
            'resolution': '720p', 'aspect_ratio': '16:9', 'generate_audio': False}


def generate(folder, prompt, dest, say):
    if not settings.get('FAL_KEY'):
        raise Problem('Add a fal.ai API key in the settings first.')
    seconds = frame_count(folder / '1_video_blockout.mp4') / FPS
    job = call('https://queue.fal.run/' + MODEL, build(folder, prompt, seconds))
    say('queued', f'queued at fal.ai (request {job["request_id"]})')
    sampling = False
    while (status := call(job['status_url']))['status'] != 'COMPLETED':
        if not sampling and status['status'] == 'IN_PROGRESS':
            sampling = True
            say('sampling', 'fal.ai is generating')
        time.sleep(5)
    if status.get('error'):
        raise Problem(f'fal.ai failed: {status["error"]}')
    say('saving', 'fetching the clip')
    with urllib.request.urlopen(call(job['response_url'])['video']['url'], timeout=300) as r:
        dest.write_bytes(r.read())


def test():
    if not settings.get('FAL_KEY'):
        raise Problem('No fal.ai API key saved.')
    price = call('https://api.fal.ai/v1/models/pricing?endpoint_id=' + MODEL)['prices'][0]
    return f'The key works. {MODEL}: {price["unit_price"]} {price["currency"]} per {price["unit"]}.'
