"""Shot parsing and handoff prompts: everything here runs without Blender or a network."""
import json
import re
from pathlib import Path

import pytest

from harness import handoff, pipeline
from harness.providers import comfyui, fal

DATA = json.loads((pipeline.ROOT / 'projects' / 'malenia' / 'reskin.json').read_text(encoding='utf-8'))
SHOTS = [s[0] for s in pipeline.shot_table('malenia')]


@pytest.fixture
def attached(monkeypatch):
    """Every image the shots ask for, whether or not the git-ignored file is on this machine."""
    monkeypatch.setattr(Path, 'exists', lambda self, **kw: True)
    return lambda sids: handoff.references(DATA, sids)


def test_shots_are_read_without_importing_blender_code():
    assert pipeline.shot_table('malenia')[0] == ('s01', 'fog gate', 4.0)
    assert [s[0] for s in pipeline.pick('demo', ['d3', 'd1'])] == ['d1', 'd3']      # cut order, not request order
    with pytest.raises(pipeline.Problem, match='no shot zz'):
        pipeline.pick('demo', ['d1', 'zz'])


def test_missing_assets_are_named_in_one_message(repo):
    (repo / 'projects' / 'demo' / 'assets.txt').write_text('# needed\nassets/a b.fbx\nassets/c.fbx\n')
    with pytest.raises(pipeline.Problem, match=r'assets/a b\.fbx\n  assets/c\.fbx'):
        pipeline.check_assets('demo')


TITLE = "it's 5%: a, b; [c] \\ d"


def test_a_shot_title_never_reaches_the_ffmpeg_filter(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(pipeline, 'ffmpeg', lambda *args, **kw: calls.append(args))
    pipeline.encode_shot(tmp_path, 'd1', TITLE, 2.0)
    assert "it's" not in ' '.join(map(str, calls[0]))
    assert (tmp_path / 'shots' / 'd1.txt').read_text(encoding='utf-8') == f'D1  {TITLE}  2s'


@pytest.mark.skipif(not pipeline.FFMPEG, reason='needs ffmpeg')
def test_a_shot_with_an_awkward_title_is_encoded(tmp_path):
    (tmp_path / 'frames' / 'd1').mkdir(parents=True)
    pipeline.ffmpeg('-f', 'lavfi', '-i', 'color=gray:s=320x180:r=24', '-frames:v', 3, tmp_path / 'frames' / 'd1' / '%04d.png')
    pipeline.encode_shot(tmp_path, 'd1', TITLE, 2.0)
    assert pipeline.frame_count(tmp_path / 'shots' / 'd1.mp4') == 3


def test_a_render_into_another_folder_leaves_the_project_output_alone(repo, tmp_path, monkeypatch):
    runs, cuts = [], []
    (tmp_path / 'hd').mkdir()                                 # Blender makes it when it saves the .blend
    monkeypatch.setattr(pipeline, 'blender', lambda log, *args: runs.append((log, args)))
    monkeypatch.setattr(pipeline, 'ffmpeg', lambda *args, **kw: cuts.append(args))
    pipeline.animatic('demo', ['d1'], (1920, 1080), 1, out=tmp_path / 'hd')
    log, args = runs[0]
    assert log.parent == tmp_path / 'hd' / 'log' and args[-3:] == (tmp_path / 'hd', 1920, 1080)
    assert all(tmp_path / 'hd' in cut[-1].parents for cut in cuts)
    assert not (pipeline.OUT / 'demo').exists()


@pytest.mark.parametrize('model', handoff.MODELS)
@pytest.mark.parametrize('sid', SHOTS)
def test_prompts_keep_the_lessons_of_the_trials(sid, model, attached):
    text = handoff.prompt_text(DATA, [sid], model, attached([sid]))
    assert not re.search(r'\d\s*(s|sec|seconds)\b|\d:\d\d', text), 'no timecodes'
    assert not re.search(r'mannequin|clay|grey|gray', text, re.I), 'naming the stand-in look makes models draw it'
    assert not re.search(r"\b(don't|do not|never|avoid|without)\b", text, re.I), 'describe what is wanted'
    if model != 'wan':
        assert 'layout and camera plan' in text and 'not as final animation' in text
        assert DATA['shots'][sid]['camera'] in text


def test_every_reference_has_one_job(attached):
    refs = attached(['s02'])
    text = handoff.prompt_text(DATA, ['s02'], 'seedance', refs)
    assert [r[1] for r in refs] == ['hero', 'boss', 'arena']
    assert 'The figure in the large pointed hat is the character in @Image 1, seen from behind:' in text
    assert 'The figure in the winged helm is the character in @Image 2, seen from the front:' in text
    assert 'The setting is @Image 3:' in text
    assert all(text.count(f'@Image {n}') == 1 for n in (1, 2, 3))


def test_a_reference_is_attached_once_for_shots_that_share_it(attached):
    refs = attached(['s01', 's02', 's03'])
    assert [(r[1], r[2].get('view')) for r in refs] == [
        ('hero', 'seen from behind'), ('boss', 'seen from the front'), ('arena', None)]


def test_project_without_images_is_described_in_words():
    data = handoff.reskin('demo')
    text = handoff.prompt_text(data, ['d2'], 'seedance', handoff.references(data, ['d2']))
    assert '@Image' not in text and 'the images' not in text
    assert data['characters']['swordsman']['description'] in text


def test_every_demo_shot_is_long_enough_for_the_paid_provider(tmp_path):
    (tmp_path / '1_video_blockout.mp4').write_bytes(b'video')
    for _, _, seconds in pipeline.shot_table('demo'):
        fal.build(tmp_path, '', seconds)


def test_comfyui_graph_takes_the_job_inputs():
    g = comfyui.build('a knight', 'control.mp4', 'ref.png', 81, 7)
    wan = next(n['inputs'] for n in g.values() if n['class_type'] == 'Wan22FunControlToVideo')
    assert (wan['width'], wan['height'], wan['length']) == (832, 480, 81)
    assert g[wan['positive'][0]]['inputs']['text'] == 'a knight'
    assert g[wan['ref_image'][0]]['inputs']['image'] == 'ref.png'
    bare = comfyui.build('a knight', 'control.mp4', None, 81, 7)
    links = {v[0] for n in bare.values() for v in n['inputs'].values() if isinstance(v, list)}
    assert links <= set(bare), 'no link to the dropped image node'


def test_comfyui_result_is_the_saved_video_not_the_control_clip(tmp_path, monkeypatch):
    (tmp_path / '1_control_depth.mp4').write_bytes(b'x')
    stages = []
    nodes = {n['class_type']: k for k, n in json.loads(comfyui.GRAPH.read_text(encoding='utf-8')).items()}

    def server(path, data=None, content_type=''):
        if path == '/upload/image':
            return b'{"name": "control.mp4"}'
        if path == '/prompt':
            return b'{"prompt_id": "j"}'
        if path == '/queue':
            return b'{"queue_running": [[0, "j", {}]], "queue_pending": []}'
        if path == '/history/j' and 'sampling' not in stages:
            return b'{}'
        if path == '/history/j':
            def files(name, kind):
                return {'images': [{'filename': name, 'subfolder': '', 'type': kind}], 'animated': [True]}
            return json.dumps({'j': {'status': {'status_str': 'success'}, 'outputs': {
                nodes['LoadVideo']: files('control.mp4', 'input'), nodes['SaveVideo']: files('made.mp4', 'output')}}}).encode()
        return path.encode()
    monkeypatch.setattr(comfyui, 'call', server)
    monkeypatch.setattr(comfyui.time, 'sleep', lambda s: None)
    monkeypatch.setattr(pipeline, 'frame_count', lambda clip: 25)
    comfyui.generate(tmp_path, 'a knight', tmp_path / 'clip.mp4', lambda stage, message: stages.append(stage))
    assert stages == ['queued', 'sampling', 'saving']
    assert b'filename=made.mp4' in (tmp_path / 'clip.mp4').read_bytes()


def test_fal_request_follows_the_documented_schema(tmp_path):
    (tmp_path / '1_video_blockout.mp4').write_bytes(b'video')
    for name in ('3_image2_boss.png', '2_image1_hero.png'):
        (tmp_path / name).write_bytes(name.encode())
    body = fal.build(tmp_path, 'Use @Video 1. The hat is @Image 1, the helm @Image 2.', 3.75)
    assert body['prompt'] == 'Use @Video1. The hat is @Image1, the helm @Image2.'
    assert body['video_urls'][0].startswith('data:video/mp4;base64,')
    assert body['image_urls'] == [fal.data_uri(tmp_path / '2_image1_hero.png'), fal.data_uri(tmp_path / '3_image2_boss.png')]
    assert (body['duration'], body['task']) == ('4', 'reference')
    with pytest.raises(pipeline.Problem, match='1.8'):
        fal.build(tmp_path, '', 1.5)
