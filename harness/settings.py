"""Settings of the local studio: the chosen video provider and its keys, in one git-ignored file, .studio/settings.json.

A value saved from the UI wins; an environment variable of the same name is the default. The folder is kept out of out/,
because everything under out/ is served to the browser.
"""
import json
import os

from harness import pipeline

HOME = pipeline.ROOT / '.studio'
KEYS = {'ANTHROPIC_API_KEY': '', 'COMFY_URL': 'http://127.0.0.1:8188', 'FAL_KEY': ''}      # and their defaults


def load():
    path = HOME / 'settings.json'
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else {'video_provider': 'manual', 'values': {}}


def get(key):
    return load()['values'].get(key) or os.environ.get(key) or KEYS[key]


def source(key):
    """Where the value comes from: 'file' (saved in the UI), 'env', or None for unset or the built-in default."""
    return 'file' if load()['values'].get(key) else 'env' if os.environ.get(key) else None


def save(video_provider=None, values=None):
    data = load()
    data['video_provider'] = video_provider or data['video_provider']
    data['values'] = {k: v.strip() for k, v in {**data['values'], **(values or {})}.items() if v.strip()}
    HOME.mkdir(exist_ok=True)
    path = HOME / 'settings.json'
    path.touch(mode=0o600)
    path.write_text(json.dumps(data, indent=2), encoding='utf-8')
