"""The enhance step's planning and graphs: no ComfyUI, and ffmpeg is stubbed."""
import json
from fractions import Fraction

import pytest

import run
from harness import enhance, pipeline
from harness.providers import comfyui


def args(line):
    return run.parser().parse_args(['enhance', *line.split()])


@pytest.fixture
def wan_clip(monkeypatch):
    monkeypatch.setattr(enhance, 'probe', lambda clip: (832, 480, Fraction(16)))
    monkeypatch.setattr(comfyui, 'missing', lambda path: [])


@pytest.mark.parametrize('line', ['', 'a.mp4 --project demo --shot d2 --clip x', '--project demo --shot d2', 'a.mp4 --clip x',
                                  'a.mp4 --height 1081', 'a.mp4 --fps -1', 'no-such-file.mp4'])
def test_unusable_arguments_are_refused(line):
    with pytest.raises(pipeline.Problem):
        run.main(args(line))


def test_the_result_lands_beside_the_source_and_never_replaces_anything(tmp_path, wan_clip, monkeypatch):
    monkeypatch.setattr(enhance, 'enhance', lambda clip, dest, todo, say: dest.write_bytes(b'big'))
    source = tmp_path / 'take.mp4'
    source.write_bytes(b'raw')
    run.main(args(f'{source.as_posix()}'))
    assert source.read_bytes() == b'raw' and (tmp_path / 'take_1080p_60fps.mp4').read_bytes() == b'big'
    with pytest.raises(pipeline.Problem, match='already exists'):
        run.main(args(f'{source.as_posix()}'))


def test_each_step_can_be_left_out(wan_clip):
    both = enhance.plan('a.mp4')
    assert (both['size'], both['doublings'], both['name']) == ((1872, 1080), 4, '1080p_60fps')
    assert enhance.plan('a.mp4', fps=0)['doublings'] == 0
    assert enhance.plan('a.mp4', height=0)['size'] is None
    with pytest.raises(pipeline.Problem, match='832x480 at 16 fps'):
        enhance.plan('a.mp4', height=480, fps=12)


def test_missing_models_are_named_with_their_folders(monkeypatch):
    monkeypatch.setattr(enhance, 'probe', lambda clip: (832, 480, Fraction(16)))

    def server(path, data=None, content_type=''):
        kind = path.rsplit('/', 1)[1]
        field = {'UNETLoader': 'unet_name', 'VAELoader': 'vae_name'}.get(kind)
        if kind == 'FrameInterpolationModelLoader':
            return b'{}'
        return json.dumps({kind: {'input': {'required': {field: [['other.safetensors']]}}}}).encode()
    monkeypatch.setattr(comfyui, 'call', server)
    with pytest.raises(pipeline.Problem) as e:
        enhance.plan('a.mp4')
    for part in ('seedvr2_7b_int8_convrot.safetensors in models/diffusion_models', 'seedvr2_ema_vae_fp16.safetensors in models/vae',
                 'node FrameInterpolationModelLoader', 'huggingface.co'):
        assert part in str(e.value)


def test_jobs_cover_every_frame_once_and_overlap_only_inside_a_segment():
    assert enhance.batches(0, 81, 12)[:2] == [(0, 12, 13), (12, 12, 13)] and enhance.batches(0, 81, 12)[-1] == (72, 9, 9)
    assert enhance.batches(95, 25, 12) == [(95, 12, 13), (107, 13, 13)]      # never a single frame on its own


def test_graphs_take_the_job_inputs():
    up = enhance.upscale_graph('in.mp4', 95, 36, (1920, 1080))
    assert up['load']['inputs']['file'] == 'in.mp4' and up['cut']['inputs']['batch_index'] == 95 and up['cut']['inputs']['length'] == 36
    between = enhance.interpolate_graph('in.mp4', 0, 13, 3)
    chain, at = [], between['vid']['inputs']['images'][0]
    while between[at]['class_type'] == 'FrameInterpolate':
        chain.append(at)
        at = between[at]['inputs']['images'][0]
    assert len(chain) == 3 and at == 'cut'
