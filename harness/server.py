"""The local studio API, and the built web app (studio/dist) when it exists. Started by `python run.py serve`.

Renders and generations run one at a time on a worker thread. The API can drive an agent and spend money, so only
local pages, the project's own site and the origins in STUDIO_ORIGINS may use it.
"""
import functools
import os
import queue
import re
import shutil
import subprocess
import threading
import time
import traceback
import uuid
from typing import Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from harness import agent, enhance, handoff, pipeline, settings, studio
from harness.pipeline import Problem
from harness.providers import PROVIDERS, STAGES

LOCAL = r'https?://(localhost|127\.0\.0\.1)(:\d+)?'
# The project's own site, trusted so that its Studio works with no setup. Exact matches; the same list is in studio/src/lib/api.ts.
OFFICIAL = ['https://director-harness.priyanshusah.com', 'https://director-harness.vercel.app']
EXTRA = [o.strip().rstrip('/') for o in os.environ.get('STUDIO_ORIGINS', '').split(',') if o.strip()]
DIST = pipeline.ROOT / 'studio' / 'dist'
RENDER_JOBS = 4                                               # Blender processes at once, set by serve()

app = FastAPI(title='video_gen studio', docs_url='/api/docs', redoc_url=None)


@app.middleware('http')
async def only_known_origins(request, call_next):
    """CORS alone hides replies from a foreign page but still runs its requests; this refuses them. The Host check
    stops a foreign domain that resolves to this machine."""
    origin, host = request.headers.get('origin'), request.headers.get('host', '')
    if not re.fullmatch(LOCAL, 'http://' + host) and host not in [urlsplit(o).netloc for o in EXTRA]:
        return JSONResponse({'detail': f'Host {host} is not allowed. Add its origin to STUDIO_ORIGINS.'}, 403)
    if (request.method not in ('GET', 'HEAD', 'OPTIONS') and origin and not re.fullmatch(LOCAL, origin)
            and origin not in OFFICIAL + EXTRA):
        return JSONResponse({'detail': f'Origin {origin} is not allowed. Add it to STUDIO_ORIGINS.'}, 403)
    return await call_next(request)


# Added last, so it is outermost and answers preflights, including Chrome's for a public page calling localhost.
app.add_middleware(CORSMiddleware, allow_origins=OFFICIAL + EXTRA, allow_origin_regex=LOCAL, allow_methods=['*'],
                   allow_headers=['*'], allow_private_network=True)


@app.exception_handler(Problem)
def problem(request, e):
    return JSONResponse({'detail': str(e)}, 400)


@app.exception_handler(LookupError)
def not_found(request, e):
    return JSONResponse({'detail': str(e)}, 404)


# ---------- jobs ----------

JOBS, QUEUE = {}, queue.Queue()
BUSY = threading.Lock()                                       # held while a job or a handoff uses a project's out/ folder


def enqueue(total, work):
    """Queue work(job); it returns the job's outputs."""
    job = {'status': 'queued', 'progress': {'done': 0, 'total': total}, 'log': [], 'logs': [], 'outputs': None, 'work': work}
    jid = uuid.uuid4().hex[:12]
    JOBS[jid] = job
    QUEUE.put(job)
    return {'job': jid}


def worker():
    while True:
        job = QUEUE.get()
        with BUSY:
            job['status'], job['started'] = 'running', time.time()
            try:
                job['outputs'] = job['work'](job)
                job['status'] = 'done'
            except Exception as e:
                job['log'].append(str(e) if isinstance(e, (Problem, RuntimeError)) else traceback.format_exc())
                job['status'] = 'error'


threading.Thread(target=worker, daemon=True).start()


def log_tail(job):
    """The job's own messages, or while it renders the end of the newest Blender log."""
    fresh = [p for p in job['logs'] if p.exists() and p.stat().st_mtime >= job.get('started', time.time())]
    if job['status'] == 'running' and fresh:
        return max(fresh, key=lambda p: p.stat().st_mtime).read_text(errors='replace')[-1500:]
    return '\n'.join(job['log'])[-3000:]


# ---------- health, projects, renders, handoff ----------

@functools.cache
def blender_version():
    if not pipeline.BLENDER:
        return None
    try:
        out = subprocess.run([pipeline.BLENDER, '--version'], capture_output=True, text=True).stdout
    except OSError:                                           # BLENDER points at nothing that runs
        return None
    return out.split('\n')[0].removeprefix('Blender ').strip() or None


@app.get('/api/health')
def health():
    return {'ok': True, 'blender': blender_version(), 'ffmpeg': bool(pipeline.FFMPEG), 'version': pipeline.VERSION,
            'agent': agent.available(), 'agent_reason': agent.missing()}


@app.get('/api/projects')
def projects():
    return [studio.summary(p) for p in studio.project_ids()]


class NewProject(BaseModel):
    id: str
    title: str = ''
    brief: str = ''


@app.post('/api/projects')
def create_project(body: NewProject):
    """Returns the new project in the shape of one GET /api/projects item: {id, title, shots: [{id, title, seconds}]}."""
    return studio.create(body.id, body.title, body.brief)


class Render(BaseModel):
    project: str
    shots: list[str] | None = None
    width: int = Field(960, ge=64, le=3840, multiple_of=2)
    height: int = Field(540, ge=64, le=2160, multiple_of=2)


@app.post('/api/render')
def render(body: Render):
    studio.folder(body.project)
    if studio.locked(body.project):
        raise HTTPException(409, 'The blockout is locked. Unlock it to render again.')
    shots = [s[0] for s in pipeline.pick(body.project, body.shots)]
    pipeline.check_assets(body.project)
    out = pipeline.OUT / body.project

    def work(job):
        job['logs'] = [out / 'log' / f'{s}.log' for s in shots]

        def rendered(sid):
            job['progress']['done'] += 1
            job['log'].append(f'rendered {sid}')
        movie = pipeline.animatic(body.project, shots, (body.width, body.height), RENDER_JOBS, rendered)
        done = [s[0] for s in pipeline.shot_table(body.project) if (out / 'shots' / f'{s[0]}.mp4').exists()]
        whole = pipeline.sheet(body.project, done, 'all')     # what the state shows: everything rendered so far
        part = whole if shots == done else pipeline.sheet(body.project, shots)
        return {'animatic': studio.url(movie), 'sheet': studio.url(part),
                'shots': [{'id': s, 'url': studio.url(out / 'shots' / f'{s}.mp4')} for s in shots]}
    return enqueue(len(shots), work)


@app.get('/api/jobs/{jid}')
def job_status(jid: str):
    job = JOBS.get(jid)
    if not job:
        raise HTTPException(404, 'No such job. Jobs are forgotten when the server restarts.')
    return {'status': job['status'], 'progress': job['progress'], 'log_tail': log_tail(job), 'outputs': job['outputs']}


class Handoff(BaseModel):
    project: str
    shots: list[str] = Field(min_length=1)
    model: Literal['seedance', 'gemini', 'wan']


@app.post('/api/handoff')
def make_handoff(body: Handoff):
    studio.folder(body.project)
    if not BUSY.acquire(blocking=False):
        raise HTTPException(409, 'A render is running. Try again when it is done.')
    try:
        dest, prompt = handoff.handoff(body.project, body.shots, body.model)
        archive = shutil.make_archive(str(dest), 'zip', dest)
    finally:
        BUSY.release()
    return {'prompt': prompt, 'files': [{'name': f.name, 'url': studio.url(f)} for f in sorted(dest.iterdir())],
            'zip': studio.url(dest.with_name(dest.name + '.zip')) if archive else None}


# ---------- workspace ----------

class Brief(BaseModel):
    brief: str


class Lock(BaseModel):
    locked: bool


class Judgement(BaseModel):
    verdict: Literal['pending', 'good', 'bad']
    note: str = ''


@app.get('/api/projects/{p}/state')
def state(p: str):
    return studio.state(p)


@app.put('/api/projects/{p}/brief')
def put_brief(p: str, body: Brief):
    studio.save_brief(p, body.brief)
    return studio.state(p)


@app.post('/api/projects/{p}/lock')
def lock(p: str, body: Lock):
    studio.set_locked(p, body.locked)
    return studio.state(p)


@app.get('/api/projects/{p}/assets')
def get_assets(p: str):
    return studio.assets(p)


@app.post('/api/projects/{p}/assets')
def post_asset(p: str, file: UploadFile, kind: str = Form(), id: str = Form(''), name: str = Form(''), description: str = Form('')):
    studio.add_asset(p, kind, id, name, description, file)
    return studio.assets(p)


@app.get('/api/projects/{p}/assets/{kind}/{id}/{name}')
def asset_image(p: str, kind: str, id: str, name: str):
    return FileResponse(studio.asset_file(p, kind, id, name))


@app.delete('/api/projects/{p}/assets/{kind}/{id}/{name}')
def delete_asset(p: str, kind: str, id: str, name: str):
    studio.delete_asset(p, kind, id, name)
    return studio.assets(p)


@app.delete('/api/projects/{p}/assets/{kind}/{id}')
def delete_entry(p: str, kind: str, id: str):
    studio.delete_entry(p, kind, id)
    return studio.assets(p)


@app.post('/api/projects/{p}/shots/{s}/clips')
def post_clip(p: str, s: str, file: UploadFile, model: str = Form(), note: str = Form('')):
    path = studio.store(file, studio.clip_dir(p, s), model, studio.VIDEOS)
    return studio.add_clip(p, s, path, model, note)


@app.patch('/api/projects/{p}/shots/{s}/clips/{clip}')
def patch_clip(p: str, s: str, clip: str, body: Judgement):
    return studio.judge_clip(p, s, clip, body.verdict, body.note)


# ---------- settings and generation ----------

def described(fields):
    return [{'key': key, 'label': label, 'secret': secret, 'value': None if secret else settings.get(key),
             'set': bool(settings.get(key)), 'source': settings.source(key)} for key, label, secret in fields]


@app.get('/api/settings')
def get_settings():
    providers = [{'id': pid, 'label': v['label'], 'kind': v['kind'], 'model': v['model'], 'fields': described(v['fields']),
                  'configured': all(settings.get(key) for key, _, _ in v['fields'])} for pid, v in PROVIDERS.items()]
    return {'video_provider': settings.load()['video_provider'], 'providers': providers,
            'agent': {'id': 'agent', 'label': 'Chat agent (Claude)', 'kind': 'agent', 'model': None,
                      'fields': described(agent.FIELDS), 'configured': agent.available()}}


class Settings(BaseModel):
    video_provider: Literal[*PROVIDERS] | None = None
    values: dict[Literal[*settings.KEYS], str] = {}


@app.put('/api/settings')
def put_settings(body: Settings):
    settings.save(body.video_provider, body.values)
    return get_settings()


@app.post('/api/providers/{pid}/test')
def test_provider(pid: str):
    if pid not in PROVIDERS:
        raise LookupError(f'No provider {pid}')
    try:
        return {'ok': True, 'message': PROVIDERS[pid]['test']()}
    except Problem as e:
        return {'ok': False, 'message': str(e)}


class Generate(BaseModel):
    provider: Literal[*PROVIDERS] | None = None
    prompt: str | None = None


@app.post('/api/projects/{p}/shots/{s}/generate')
def generate(p: str, s: str, body: Generate):
    clips = studio.clip_dir(p, s)
    pid = body.provider or settings.load()['video_provider']
    provider = PROVIDERS[pid]
    if 'generate' not in provider:
        raise Problem('The manual provider generates nothing here: build a handoff package, run it in the video model of '
                      'your choice and add the result as a clip.')
    if not studio.locked(p):
        raise Problem('Lock the blockout first: clips are made from a locked blockout.')
    pipeline.need_render(p, pipeline.pick(p, [s]), 'frames', '')
    written, data = (body.prompt or '').strip(), handoff.reskin(p)
    if not written and not handoff.prompt_text(data, [s], provider['model'], handoff.references(data, [s])):
        raise Problem('Add references or write a prompt first: there is nothing to tell the model.')

    def work(job):
        def say(stage, message):
            job['progress'].update(done=STAGES.index(stage), stage=stage)
            job['log'].append(message)
        say('package', 'building the depth control clip and reference' if provider['model'] == 'wan' else 'building the package')
        folder, prompt = handoff.handoff(p, [s], provider['model'])
        clips.mkdir(parents=True, exist_ok=True)
        dest = clips / f'{pid}-{uuid.uuid4().hex[:8]}.mp4'
        provider['generate'](folder, written or prompt, dest, say)
        job['progress']['done'] = len(STAGES)
        return {'clip': studio.add_clip(p, s, dest, pid)}
    return enqueue(len(STAGES), work)


class Enhance(BaseModel):
    height: int = Field(1080, ge=0, le=2160, multiple_of=2)   # 0 leaves the step out
    fps: int = Field(60, ge=0, le=120)


@app.post('/api/projects/{p}/shots/{s}/clips/{clip}/enhance')
def enhance_clip(p: str, s: str, clip: str, body: Enhance):
    source, model = studio.clip_source(p, s, clip)
    todo = enhance.plan(source, body.height, body.fps)        # before queueing, so a missing model is reported at once

    def work(job):
        def say(stage, message, done, total):
            job['progress'].update(done=done, total=total, stage=stage)
            job['log'].append(message)
        dest = source.with_name(f'{source.stem}_{todo["name"]}_{uuid.uuid4().hex[:4]}.mp4')
        enhance.enhance(source, dest, todo, say)
        job['progress']['done'] = job['progress']['total']
        return {'clip': studio.add_clip(p, s, dest, model, enhanced={'source': clip, 'settings': todo['settings']})}
    return enqueue(1, work)


# ---------- chat ----------

class Message(BaseModel):
    message: str = Field(min_length=1)


TALKING = set()                                               # projects with a turn in progress


@app.get('/api/projects/{p}/chat')
def get_chat(p: str):
    studio.folder(p)
    return agent.history(p)['messages']


@app.post('/api/projects/{p}/chat')
def post_chat(p: str, body: Message):
    studio.folder(p)

    async def events():
        if not agent.available():
            yield agent.sse({'type': 'error', 'message': 'The chat agent needs an Anthropic API key: add one in the settings, '
                             'or set ANTHROPIC_API_KEY (and install requirements.txt).'})
            yield agent.sse({'type': 'done'})
        elif p in TALKING:
            yield agent.sse({'type': 'error', 'message': 'The agent is still working on the previous message.'})
            yield agent.sse({'type': 'done'})
        else:
            TALKING.add(p)
            try:
                async for event in agent.chat(p, body.message):
                    yield agent.sse(event)
            finally:
                TALKING.discard(p)
    return StreamingResponse(events(), media_type='text/event-stream', headers={'Cache-Control': 'no-cache'})


# ---------- files and the web app ----------

pipeline.OUT.mkdir(exist_ok=True)
app.mount('/files', StaticFiles(directory=pipeline.OUT))


@app.get('/{path:path}')
def web_app(path: str):
    if path.startswith('api/'):
        raise HTTPException(404, 'No such endpoint.')
    if not (DIST / 'index.html').exists():
        return {'message': 'video_gen API. The web app is not built (npm run build in studio/); endpoints: /api/docs'}
    file = (DIST / path).resolve()
    if path and file.is_file() and file.is_relative_to(DIST):
        return FileResponse(file)
    return FileResponse(DIST / 'index.html', headers={'Cache-Control': 'no-cache'})


def serve(host, port, jobs):
    import uvicorn
    global RENDER_JOBS
    RENDER_JOBS = jobs
    uvicorn.run(app, host=host, port=port)
