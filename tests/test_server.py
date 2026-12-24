"""The studio API with rendering stubbed, the origin rules, and what the chat agent is allowed to do."""
import json
import time

import pytest
from fastapi.testclient import TestClient

from harness import agent, handoff, pipeline, server, settings, studio

MP4 = ('take.mp4', b'not really a video', 'video/mp4')
PNG = ('sheet.png', b'not really an image', 'image/png')


@pytest.fixture
def api(repo):
    return TestClient(server.app, base_url='http://localhost:8000')


def finished(api, job):
    for _ in range(100):
        status = api.get(f'/api/jobs/{job}').json()
        if status['status'] in ('done', 'error'):
            return status
        time.sleep(0.02)
    raise AssertionError('job never finished')


@pytest.fixture
def fake_render(monkeypatch, repo):
    def write(path):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b'x')
        return path

    def animatic(project, ids, size, jobs, rendered):
        for s in ids:
            write(pipeline.OUT / project / 'shots' / f'{s}.mp4')
            (pipeline.OUT / project / 'frames' / s).mkdir(parents=True, exist_ok=True)
            rendered(s)
        return write(pipeline.OUT / project / 'animatic.mp4')
    monkeypatch.setattr(pipeline, 'animatic', animatic)
    monkeypatch.setattr(pipeline, 'sheet', lambda p, ids=None, name=None: write(
        pipeline.OUT / p / 'sheets' / f'{name or "_".join(ids)}.png'))


def test_render_job(api, fake_render):
    assert api.get('/api/projects').json()[0]['shots'][0] == {'id': 'd1', 'title': 'walk in', 'seconds': 2.5}
    status = finished(api, api.post('/api/render', json={'project': 'demo', 'shots': ['d2', 'd1']}).json()['job'])
    assert status['status'] == 'done' and status['progress'] == {'done': 2, 'total': 2}
    assert [s['id'] for s in status['outputs']['shots']] == ['d1', 'd2']
    assert status['outputs']['animatic'].startswith('/files/demo/animatic.mp4')
    state = api.get('/api/projects/demo/state').json()
    assert [bool(s['blockout']) for s in state['shots']] == [True, True, False, False]
    assert state['animatic'] and state['sheet'] and not state['locked']


def test_a_locked_blockout_is_not_rendered_again(api, fake_render):
    api.post('/api/projects/demo/lock', json={'locked': True})
    refused = api.post('/api/render', json={'project': 'demo'})
    assert refused.status_code == 409 and 'locked' in refused.json()['detail']


def test_failed_render_reports_why(api, monkeypatch):
    def broken(*args):
        raise RuntimeError('d1 failed, see d1.log')
    monkeypatch.setattr(pipeline, 'animatic', broken)
    status = finished(api, api.post('/api/render', json={'project': 'demo'}).json()['job'])
    assert status['status'] == 'error' and 'd1 failed' in status['log_tail']


@pytest.mark.parametrize('body', [{'project': '../demo'}, {'project': 'nope'}, {'project': 'demo', 'shots': ['../d1']}])
def test_unknown_projects_and_shots_are_refused(api, body):
    assert api.post('/api/render', json=body).status_code in (400, 404)


def test_create_project_from_the_template(api):
    made = api.post('/api/projects', json={'id': 'duel-2', 'title': 'Duel', 'brief': 'A duel.'})
    assert made.json()['title'] == 'Duel' and len(made.json()['shots']) == 4
    assert made.json() in api.get('/api/projects').json()
    assert api.get('/api/projects/duel-2/assets').json() == {'characters': [], 'environments': [], 'reference_videos': []}
    assert api.get('/api/projects/duel-2/state').json()['brief'] == 'A duel.\n'
    for bad in ('duel-2', 'Duel', '../x', ''):
        assert api.post('/api/projects', json={'id': bad, 'title': '', 'brief': ''}).status_code == 400


def test_assets_are_stored_outside_tracked_folders_and_feed_the_handoff(api, repo):
    form = {'kind': 'character', 'id': 'rogue', 'name': 'The rogue', 'description': 'a thief in a green hood'}
    listed = api.post('/api/projects/demo/assets', data=form, files={'file': PNG}).json()
    rogue = next(c for c in listed['characters'] if c['id'] == 'rogue')
    assert rogue['description'] == 'a thief in a green hood'
    assert api.get(rogue['images'][0]['url']).content == PNG[1]
    entry = json.loads((repo / 'projects/demo/reskin.json').read_text(encoding='utf-8'))['characters']['rogue']
    assert entry['images'] == [{'path': 'out/demo/assets/character/rogue/sheet.png'}]
    after = api.delete('/api/projects/demo/assets/character/rogue/sheet.png').json()
    assert next(c for c in after['characters'] if c['id'] == 'rogue')['images'] == []
    assert not (repo / 'out/demo/assets/character/rogue/sheet.png').exists()


def test_deleting_a_character_or_environment_leaves_a_usable_project(api, repo):
    api.post('/api/projects/demo/assets', data={'kind': 'character', 'id': 'caster'}, files={'file': PNG})
    uploads = repo / 'out/demo/assets/character/caster'
    assert uploads.exists()
    after = api.delete('/api/projects/demo/assets/character/caster').json()
    assert [c['id'] for c in after['characters']] == ['swordsman'] and not uploads.exists()
    assert api.delete('/api/projects/demo/assets/environment/court').json()['environments'] == []
    data = handoff.reskin('demo')
    assert 'staff tipped' not in handoff.prompt_text(data, ['d2'], 'seedance', [])      # and no error from its cast
    for gone in ('character/caster', 'nonsense/x'):
        assert api.delete(f'/api/projects/demo/assets/{gone}').status_code == 404


@pytest.mark.parametrize('kind,file', [('character', ('x.html', b'<script>', 'image/png')), ('reference_video', PNG),
                                       ('nonsense', PNG)])
def test_other_uploads_are_refused(api, kind, file):
    form = {'kind': kind, 'id': 'x', 'name': 'x', 'description': 'x'}
    assert api.post('/api/projects/demo/assets', data=form, files={'file': file}).status_code == 400


def test_clip_verdicts_are_logged_once(api, repo):
    clip = api.post('/api/projects/demo/shots/d2/clips', data={'model': 'Seedance 2.6', 'note': ''}, files={'file': MP4}).json()
    assert clip['verdict'] == 'pending' and clip['url'].startswith('/files/demo/clips/d2/')
    for _ in range(2):
        api.patch(f'/api/projects/demo/shots/d2/clips/{clip["id"]}', json={'verdict': 'bad', 'note': 'cape is\na slab'})
    log = (repo / 'projects/demo/TRIALS.md').read_text(encoding='utf-8')
    assert log.count('Seedance 2.6, d2: bad. cape is a slab') == 1
    assert api.get('/api/projects/demo/state').json()['shots'][1]['clips'][0]['verdict'] == 'bad'


def test_secrets_are_write_only_and_can_be_cleared(api):
    saved = api.put('/api/settings', json={'video_provider': 'fal', 'values': {'FAL_KEY': 'sk-secret', 'COMFY_URL': 'http://gpu:1'}})
    assert 'sk-secret' not in saved.text
    fields = {f['key']: f for p in saved.json()['providers'] for f in p['fields']}
    assert fields['FAL_KEY'] == {'key': 'FAL_KEY', 'label': 'fal.ai API key', 'secret': True, 'value': None, 'set': True,
                                 'source': 'file'}
    assert fields['COMFY_URL']['value'] == 'http://gpu:1'
    cleared = api.put('/api/settings', json={'values': {'FAL_KEY': ''}}).json()
    assert cleared['video_provider'] == 'fal'
    assert not next(p for p in cleared['providers'] if p['id'] == 'fal')['configured']


def test_settings_say_where_a_value_comes_from(api, monkeypatch):
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'sk-env')
    api.put('/api/settings', json={'values': {'ANTHROPIC_API_KEY': 'sk-file'}})
    sources = []
    for _ in range(2):
        reply = api.get('/api/settings')
        assert 'sk-' not in reply.text
        sources += [(f['source'], f['set']) for f in reply.json()['agent']['fields']]
        api.put('/api/settings', json={'values': {'ANTHROPIC_API_KEY': ''}})
    assert sources == [('file', True), ('env', True)]
    assert {p['id']: p['model'] for p in reply.json()['providers']} == {'manual': None, 'comfyui': 'wan', 'fal': 'seedance'}


def test_generation_needs_a_provider_and_a_locked_blockout(api, fake_render, monkeypatch):
    finished(api, api.post('/api/render', json={'project': 'demo', 'shots': ['d2']}).json()['job'])
    address = '/api/projects/demo/shots/d2/generate'
    assert 'handoff' in api.post(address, json={}).json()['detail']
    assert 'Lock the blockout' in api.post(address, json={'provider': 'comfyui'}).json()['detail']
    api.post('/api/projects/demo/lock', json={'locked': True})
    monkeypatch.setattr(server.handoff, 'handoff', lambda *a: (None, 'assembled prompt'))
    seen = []
    monkeypatch.setitem(server.PROVIDERS['comfyui'], 'generate',
                        lambda folder, prompt, dest, say: (seen.append(prompt), say('saving', 'fetching'), dest.write_bytes(b'clip')))
    status = finished(api, api.post(address, json={'provider': 'comfyui'}).json()['job'])
    assert status['progress'] == {'done': 4, 'total': 4, 'stage': 'saving'}
    assert seen == ['assembled prompt'] and status['outputs']['clip']['verdict'] == 'pending'


def test_an_enhanced_clip_is_a_new_entry_linked_to_its_source(api, repo, monkeypatch):
    clips = '/api/projects/demo/shots/d2/clips'
    source = api.post(clips, data={'model': 'Wan'}, files={'file': ('a.mp4', b'raw')}).json()
    address = f'{clips}/{source["id"]}/enhance'

    def lacking(clip, height, fps):
        raise server.Problem('ComfyUI lacks: x.safetensors')
    monkeypatch.setattr(server.enhance, 'plan', lacking)
    refused = api.post(address, json={})
    assert refused.status_code == 400 and 'x.safetensors' in refused.json()['detail']

    asked = []
    monkeypatch.setattr(server.enhance, 'plan',
                        lambda clip, height, fps: asked.append((height, fps)) or {'name': '1080p_60fps', 'settings': 'SeedVR2; RIFE'})
    monkeypatch.setattr(server.enhance, 'enhance',
                        lambda clip, dest, todo, say: (say('upscaling', 'upscaling 1 of 1', 0, 3), dest.write_bytes(b'big')))
    status = finished(api, api.post(address, json={}).json()['job'])
    made = status['outputs']['clip']
    assert asked == [(1080, 60)] and status['progress'] == {'done': 3, 'total': 3, 'stage': 'upscaling'}
    assert made['enhanced'] == {'source': source['id'], 'settings': 'SeedVR2; RIFE'} and made['model'] == 'Wan'
    listed = [s for s in api.get('/api/projects/demo/state').json()['shots'] if s['id'] == 'd2'][0]['clips']
    assert [c['enhanced'] and c['enhanced']['source'] for c in listed] == [None, source['id']]
    assert sorted(f.read_bytes() for f in (repo / 'out/demo/clips/d2').glob('*.mp4')) == [b'big', b'raw']

    assert 'already enhanced' in api.post(f'{clips}/{made["id"]}/enhance', json={}).json()['detail']
    api.patch(f'{clips}/{made["id"]}', json={'verdict': 'good', 'note': 'crisp'})
    assert 'Wan (enhanced: SeedVR2; RIFE), d2: good. crisp' in (repo / 'projects/demo/TRIALS.md').read_text(encoding='utf-8')


def test_generation_with_nothing_to_say_is_refused(api, fake_render):
    api.post('/api/projects', json={'id': 'bare'})
    finished(api, api.post('/api/render', json={'project': 'bare', 'shots': ['d2']}).json()['job'])
    api.post('/api/projects/bare/lock', json={'locked': True})
    for prompt in (None, '', '  '):
        refused = api.post('/api/projects/bare/shots/d2/generate', json={'provider': 'comfyui', 'prompt': prompt})
        assert refused.status_code == 400 and 'Add references or write a prompt first' in refused.json()['detail']


def test_health_with_a_wrong_blender_path(api, monkeypatch, tmp_path):
    monkeypatch.setattr(pipeline, 'BLENDER', str(tmp_path / 'no-blender'))
    server.blender_version.cache_clear()
    health = api.get('/api/health')
    server.blender_version.cache_clear()
    assert health.status_code == 200 and health.json()['blender'] is None


def test_health_says_why_there_is_no_agent(api, monkeypatch):
    def reported():
        health = api.get('/api/health').json()
        return health['agent'], health['agent_reason']
    monkeypatch.setattr(agent.importlib.util, 'find_spec', lambda name: object())
    assert reported() == (False, 'no_key')
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'sk-env')
    assert reported() == (True, None)
    monkeypatch.setattr(agent.importlib.util, 'find_spec', lambda name: None)
    assert reported() == (False, 'sdk_missing')


@pytest.mark.parametrize('origin,allowed', [
    ('http://localhost:5173', True), ('http://127.0.0.1:8000', True), ('https://studio.example', True),
    ('https://director-harness.priyanshusah.com', True), ('https://director-harness.vercel.app', True),
    ('https://director-harness.priyanshusah.com.evil.example', False), ('http://director-harness.priyanshusah.com', False),
    ('https://evil-director-harness.vercel.app', False), ('https://other.priyanshusah.com', False),
    ('https://evil.example', False), ('http://localhost.evil.example', False), ('null', False)])
def test_origins(api, monkeypatch, origin, allowed):
    monkeypatch.setattr(server, 'EXTRA', ['https://studio.example'])
    sent = api.post('/api/projects/demo/lock', json={'locked': True}, headers={'Origin': origin})
    assert sent.status_code == (200 if allowed else 403)
    assert studio.locked('demo') == allowed


def test_private_network_preflight_only_for_allowed_origins(api):
    def ask(origin):
        return api.options('/api/render', headers={'Origin': origin, 'Access-Control-Request-Method': 'POST',
                                                   'Access-Control-Request-Private-Network': 'true'}).headers
    for origin in ('http://localhost:5173', 'https://director-harness.priyanshusah.com', 'https://director-harness.vercel.app'):
        assert ask(origin)['access-control-allow-private-network'] == 'true'
        assert ask(origin)['access-control-allow-origin'] == origin
    for origin in ('https://evil.example', 'https://director-harness.priyanshusah.com.evil.example',
                   'http://director-harness.priyanshusah.com'):
        assert 'access-control-allow-origin' not in ask(origin)


def test_a_foreign_host_name_is_refused(api):
    assert api.get('/api/projects', headers={'Host': 'evil.example:8000'}).status_code == 403


def test_chat_without_a_key_says_what_is_missing(api):
    assert api.get('/api/health').json()['agent'] is False
    events = [json.loads(line[6:]) for line in api.post('/api/projects/demo/chat', json={'message': 'hi'}).text.split('\n\n') if line]
    assert [e['type'] for e in events] == ['error', 'done'] and 'API key' in events[0]['message']


# ---------- the agent's permissions ----------

def write(path):
    return agent.guard('demo', 'Edit', {'file_path': str(path)})


def test_agent_writes_only_inside_its_project(repo):
    assert write(repo / 'projects/demo/shots.py') is None
    assert write('projects/demo/reskin.json') is None
    for path in ('harness/kit.py', 'run.py', 'projects/other/shots.py', 'projects/demo/../../run.py', '.env', 'C:/x.py', '/etc/x.py',
                 'projects/demo/shots.exe'):
        assert write(path), path


def test_lock_is_enforced_and_the_agent_cannot_lift_it(repo):
    studio.set_locked('demo', True)
    assert 'locked' in write('projects/demo/shots.py')
    for path in ('projects/demo/SHOTS.PY', 'projects/demo/random.py', 'projects/demo/shots.py::$DATA', 'projects/demo/shots.py.'):
        assert write(path), path                              # a module beside shots.py would be imported by it
    assert write('projects/demo/reskin.json') is None
    for path in ('projects/demo/project.json', 'projects/demo/Project.JSON'):
        assert write(path), path
    studio.set_locked('demo', False)
    assert write('projects/demo/shots.py') is None


@pytest.mark.parametrize('command,allowed', [
    ('python run.py animatic --project demo --shots d1,d2', True),
    ('python run.py handoff --project demo --shots d2 --model wan', True),
    ('python run.py compare --inputs out/demo/a.mp4 out/demo/b.mp4 --labels "Model A" B --out out/demo/c.mp4', True),
    ('python run.py compare --inputs a.mp4 b.mp4 --labels A B --out projects/demo/shots.py', False),
    ('python run.py compare --inputs a.mp4 b.mp4 --labels A B --ou projects/demo/shots.py', False),
    ('python run.py animatic --project other', False),
    ('python run.py animatic', False),
    ('python run.py serve --host 0.0.0.0', False),
    ('python run.py sheet --project demo; rm -rf out', False),
    ('python run.py sheet --project demo && ls', False),
    ('python run.py sheet --project demo > projects/demo/shots.py', False),
    ('python run.py sheet --project demo\nrm x', False),
    ('python run.py sheet --project $(id)', False),
    ('python -c "open(1)"', False),
    ('ls', False)])
def test_agent_commands(repo, command, allowed):
    assert (agent.guard('demo', 'Bash', {'command': command}) is None) == allowed


@pytest.mark.parametrize('tool,args,allowed', [
    ('Read', {'file_path': 'harness/kit.py'}, True),
    ('Read', {'file_path': '.env.example'}, True),
    ('Glob', {'pattern': 'projects/**/*.py'}, True),
    ('Grep', {'pattern': 'def path', 'path': 'harness'}, True),
    ('Read', {'file_path': '.studio/settings.json'}, False),
    ('Read', {'file_path': '.env'}, False),
    ('Read', {'file_path': '../secrets.txt'}, False),
    ('Glob', {'pattern': '../**'}, False),
    ('Grep', {'pattern': 'KEY', 'glob': '**/settings.json'}, False),
    ('WebFetch', {'url': 'https://example.com'}, False),
    ('Agent', {'prompt': 'x'}, False)])
def test_agent_reads(repo, tool, args, allowed):
    assert (agent.guard('demo', tool, args) is None) == allowed
