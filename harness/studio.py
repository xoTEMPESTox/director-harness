"""What the studio knows about a project: brief, lock, reference assets and generated clips.

Text that belongs to the project is in projects/<p>/ (BRIEF.md, shots.py, reskin.json, TRIALS.md, project.json).
Uploads and generated clips are the user's data and stay in the git-ignored out/<p>/ (assets/, clips/).
"""
import json
import re
import shutil
import threading
import uuid
from datetime import datetime
from pathlib import Path

from harness import handoff, pipeline
from harness.pipeline import Problem

GROUPS = {'character': 'characters', 'environment': 'environments'}
IMAGES = {'.png', '.jpg', '.jpeg', '.webp'}
VIDEOS = {'.mp4', '.mov', '.webm'}
MAX_MB = {'image': 30, 'video': 300}
WRITING = threading.Lock()                                    # the JSON files are read, changed and written back


def folder(project):
    path = pipeline.ROOT / 'projects' / project
    if not re.fullmatch(r'[a-z0-9_-]+', project) or not (path / 'shots.py').exists():
        raise LookupError(f'No project {project}')
    return path


def read_json(path, default):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8', newline='\n')


def url(path):
    """Address of a file under out/. It changes with the file, so a browser never shows a stale render."""
    return f'/files/{path.relative_to(pipeline.OUT).as_posix()}?v={path.stat().st_mtime_ns // 10 ** 6}' if path.exists() else None


# ---------- projects ----------

def project_ids():
    return sorted(p.parent.name for p in (pipeline.ROOT / 'projects').glob('*/shots.py'))


def summary(project):
    title = read_json(folder(project) / 'project.json', {}).get('title', project)
    return {'id': project, 'title': title,
            'shots': [{'id': i, 'title': t, 'seconds': s} for i, t, s in pipeline.shot_table(project)]}


def create(project, title, brief):
    """A project that renders at once: the demo's shots, but no characters, settings or shot descriptions of its own."""
    path = pipeline.ROOT / 'projects' / project
    if not re.fullmatch(r'[a-z0-9_-]+', project):
        raise Problem('A project id may only use a-z, 0-9, _ and -.')
    if path.exists():
        raise Problem(f'Project {project} already exists.')
    path.mkdir()
    shutil.copy(pipeline.ROOT / 'projects' / 'demo' / 'shots.py', path / 'shots.py')
    write_json(path / 'reskin.json', {'style': '', 'motion': '', 'characters': {}, 'environments': {}, 'shots': {}})
    write_json(path / 'project.json', {'title': title or project, 'locked': False})
    save_brief(project, brief)
    return summary(project)


def save_brief(project, text):
    (folder(project) / 'BRIEF.md').write_text(text.rstrip() + '\n', encoding='utf-8', newline='\n')


def locked(project):
    return read_json(folder(project) / 'project.json', {}).get('locked', False)


def set_locked(project, value):
    path = folder(project) / 'project.json'
    write_json(path, {'title': project, **read_json(path, {}), 'locked': value})


def state(project):
    out, brief = pipeline.OUT / project, folder(project) / 'BRIEF.md'
    shots = [{**s, 'blockout': url(out / 'shots' / f'{s["id"]}.mp4'), 'clips': clips(project, s['id'])}
             for s in summary(project)['shots']]
    return {**summary(project), 'brief': brief.read_text(encoding='utf-8') if brief.exists() else '',
            'locked': locked(project), 'shots': shots, 'animatic': url(out / 'animatic.mp4'),
            'sheet': url(out / 'sheets' / 'all.png')}


# ---------- reference assets ----------

def assets(project):
    data = handoff.reskin(project)
    folder(project)

    def entries(kind):
        return [{'id': i, 'name': e['name'], 'description': e['description'],
                 'images': [{'name': n, 'url': f'/api/projects/{project}/assets/{kind}/{i}/{n}'}
                            for n in dict.fromkeys(Path(m['path']).name for m in e.get('images', []))]}
                for i, e in data.get(GROUPS[kind], {}).items()]
    videos = sorted((pipeline.OUT / project / 'assets' / 'reference_video').glob('*'))
    return {'characters': entries('character'), 'environments': entries('environment'),
            'reference_videos': [{'name': v.name, 'url': url(v)} for v in videos]}


def asset_file(project, kind, entry, name):
    folder(project)
    images = handoff.reskin(project).get(GROUPS.get(kind), {}).get(entry, {}).get('images', [])
    path = next((pipeline.ROOT / i['path'] for i in images if Path(i['path']).name == name), None)
    if not path or not path.exists():
        raise LookupError(f'No image {name}')
    return path


def store(upload, dest_dir, stem, accepted):
    """Save an uploaded file (Starlette UploadFile) under a free name; returns its path."""
    suffix = Path(upload.filename or '').suffix.lower()
    if suffix not in accepted:
        raise Problem(f'Only {", ".join(sorted(accepted))} files are accepted here.')
    limit = MAX_MB['video' if suffix in VIDEOS else 'image']
    if upload.size > limit * 2 ** 20:
        raise Problem(f'That file is larger than {limit} MB.')
    stem = re.sub(r'[^\w-]+', '_', stem).strip('_') or 'file'
    dest_dir.mkdir(parents=True, exist_ok=True)
    path = next(p for n in range(1, 10000) if not (p := dest_dir / f'{stem}{"" if n == 1 else f"-{n}"}{suffix}').exists())
    with path.open('wb') as fh:
        shutil.copyfileobj(upload.file, fh)
    return path


def add_asset(project, kind, entry, name, description, upload):
    base = pipeline.OUT / project / 'assets'
    path = folder(project) / 'reskin.json'
    stem = Path(upload.filename or '').stem
    if kind == 'reference_video':
        store(upload, base / kind, stem, VIDEOS)
        return
    if kind not in GROUPS:
        raise Problem(f'Unknown kind {kind}.')
    if not re.fullmatch(r'[a-z0-9_-]+', entry):
        raise Problem('An id may only use a-z, 0-9, _ and -.')
    with WRITING:
        data = read_json(path, {})
        e = data.setdefault(GROUPS[kind], {}).setdefault(entry, {'name': entry, 'description': '', 'images': []})
        e['name'], e['description'] = name.strip() or e['name'], description.strip() or e['description']
        file = store(upload, base / kind / entry, stem, IMAGES)
        e.setdefault('images', []).append({'path': file.relative_to(pipeline.ROOT).as_posix()})
        write_json(path, data)


def delete_asset(project, kind, entry, name):
    """Forget an asset. The file itself is deleted only when it was uploaded, not when the project points elsewhere."""
    uploads = pipeline.OUT / project / 'assets'
    path = folder(project) / 'reskin.json'
    if kind == 'reference_video':
        file = next((f for f in (uploads / kind).glob('*') if f.name == name), None)
        if not file:
            raise LookupError(f'No video {name}')
        file.unlink()
        return
    with WRITING:
        file, data = asset_file(project, kind, entry, name), read_json(path, {})
        e = data[GROUPS[kind]][entry]
        e['images'] = [i for i in e['images'] if Path(i['path']).name != name]
        write_json(path, data)
        if file.resolve().is_relative_to(uploads.resolve()):
            file.unlink()


def delete_entry(project, kind, entry):
    """Forget a character or environment: its description, its uploaded images and the shots' mentions of it."""
    path = folder(project) / 'reskin.json'
    with WRITING:
        data = read_json(path, {})
        if entry not in data.get(GROUPS.get(kind), {}) or not re.fullmatch(r'[a-z0-9_-]+', entry):
            raise LookupError(f'No {kind} {entry}')
        del data[GROUPS[kind]][entry]
        for shot in data.get('shots', {}).values():
            if kind == 'character':
                shot.get('cast', {}).pop(entry, None)
            elif shot.get('environment') == entry:
                del shot['environment']
        write_json(path, data)
        shutil.rmtree(pipeline.OUT / project / 'assets' / kind / entry, ignore_errors=True)


# ---------- generated clips ----------

def clip_dir(project, shot):
    folder(project)
    if shot not in [s[0] for s in pipeline.shot_table(project)]:
        raise LookupError(f'{project} has no shot {shot}')
    return pipeline.OUT / project / 'clips' / shot


def clips(project, shot):
    base = clip_dir(project, shot)
    return [{**{k: c[k] for k in ('id', 'model', 'verdict', 'note', 'created')}, 'enhanced': c.get('enhanced'), 'url': url(base / c['file'])}
            for c in read_json(base / 'clips.json', [])]


def clip_source(project, shot, clip_id):
    """(file, model) of a clip as the model made it, which is what can be enhanced."""
    base = clip_dir(project, shot)
    clip = next((c for c in read_json(base / 'clips.json', []) if c['id'] == clip_id), None)
    if not clip:
        raise LookupError(f'No clip {clip_id}')
    if clip.get('enhanced'):
        raise Problem('That clip is already enhanced. Enhance its source instead.')
    return base / clip['file'], clip['model']


def add_clip(project, shot, file, model, note='', enhanced=None):
    """Register a video that already lies in the shot's clip folder. `enhanced` marks a clip made by the enhance step:
    {'source': id of the clip it was made from, 'settings': what was done}."""
    base = clip_dir(project, shot)
    clip = {'id': uuid.uuid4().hex[:8], 'file': file.name, 'model': model, 'verdict': 'pending', 'note': note,
            **({'enhanced': enhanced} if enhanced else {}),
            'created': datetime.now().astimezone().isoformat(timespec='seconds')}
    with WRITING:
        write_json(base / 'clips.json', read_json(base / 'clips.json', []) + [clip])
    return next(c for c in clips(project, shot) if c['id'] == clip['id'])


def judge_clip(project, shot, clip_id, verdict, note):
    """Set a clip's verdict; a good or bad one is also logged in the project's TRIALS.md."""
    base = clip_dir(project, shot)
    with WRITING:
        data = read_json(base / 'clips.json', [])
        clip = next((c for c in data if c['id'] == clip_id), None)
        if not clip:
            raise LookupError(f'No clip {clip_id}')
        changed = (verdict, note) != (clip['verdict'], clip['note'])
        clip['verdict'], clip['note'] = verdict, note
        write_json(base / 'clips.json', data)
        if changed and verdict != 'pending':
            extra = f' (enhanced: {clip["enhanced"]["settings"]})' if clip.get('enhanced') else ''
            log_trial(project, f'{datetime.now():%Y-%m-%d}, {clip["model"]}{extra}, {shot}: {verdict}. {" ".join(note.split())}')
    return next(c for c in clips(project, shot) if c['id'] == clip_id)


def log_trial(project, line):
    path, heading = folder(project) / 'TRIALS.md', '## Clip verdicts'
    text = path.read_text(encoding='utf-8').rstrip() if path.exists() else '# Model trials'
    if heading not in text:
        text += f'\n\n{heading}\n'
    path.write_text(f'{text}\n- {line.strip()}\n', encoding='utf-8', newline='\n')
