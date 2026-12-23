"""Video providers. Each takes a handoff package and leaves one generated clip at `dest`.

    generate(folder, prompt, dest, say)    folder is the package handoff() wrote for the provider's `model`; it calls
                                           say(stage, message) as it moves through STAGES
    test() -> message                      raises Problem when the provider cannot be used; never generates anything
"""
from harness.providers import comfyui, fal

STAGES = ('package', 'queued', 'sampling', 'saving')          # of one generation; 'package' is the server's own

PROVIDERS = {
    'manual': {'label': 'Manual handoff', 'kind': 'manual', 'model': None, 'fields': [], 'test': lambda: 'Nothing to connect.'},
    'comfyui': {'label': 'ComfyUI, Wan 2.2 Fun Control', 'kind': 'local', 'model': 'wan',
                'fields': [('COMFY_URL', 'ComfyUI address', False)], 'generate': comfyui.generate, 'test': comfyui.test},
    'fal': {'label': 'fal.ai, Seedance 2.6 (paid)', 'kind': 'api', 'model': 'seedance',
            'fields': [('FAL_KEY', 'fal.ai API key', True)], 'generate': fal.generate, 'test': fal.test},
}
