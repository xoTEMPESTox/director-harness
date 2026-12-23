"""Handoff packages: everything one video model needs to reskin some shots, in out/<project>/handoff/<model>_<shots>/.

The prompt is assembled from projects/<project>/reskin.json. Its wording carries what the trials taught (TRIALS.md):
every reference gets one explicit job, looks are described as what they are, references show a single view, and the
blockout is named a layout and camera plan. It locks staging, camera path, shot length and events; the model owns body
mechanics, cloth and hair, small camera life and lighting.
"""
import json
import shutil

from harness import pipeline

# how each model's prompt refers to its inputs
MODELS = {'seedance': ('@Video 1', '@Image {}'), 'gemini': ('the attached video', 'attached image {}'),
          'wan': ('the control video', 'the reference image')}


def reskin(project):
    path = pipeline.ROOT / 'projects' / project / 'reskin.json'
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}


def cast(data, sid):
    """{character id: the view of it the shot sees}, most prominent first. A shot without an entry shows everyone."""
    return data.get('shots', {}).get(sid, {}).get('cast', dict.fromkeys(data.get('characters', {})))


def references(data, sids):
    """The images to attach: one per character and view, then the setting. Each is (kind, id, image entry)."""
    refs = []
    for sid in sids:
        for cid, view in cast(data, sid).items():
            images = data['characters'][cid].get('images')
            if images:
                refs.append(('characters', cid, next((i for i in images if i.get('view') == view), images[0])))
    for eid in settings(data, sids):
        refs += [('environments', eid, i) for i in data['environments'][eid].get('images', [])[:1]]
    refs = [r for i, r in enumerate(refs) if r not in refs[:i]]
    for _, _, image in refs:
        if not (pipeline.ROOT / image['path']).exists():
            print('NOTE reference image missing, described in words only:', image['path'])
    return [r for r in refs if (pipeline.ROOT / r[2]['path']).exists()]


def settings(data, sids):
    """Environment ids of the shots; the project's first one unless a shot names another."""
    first = next(iter(data.get('environments', {})), None)
    ids = [data.get('shots', {}).get(sid, {}).get('environment', first) for sid in sids]
    return [e for e in dict.fromkeys(ids) if e]


def sentence(text):
    text = text.strip()
    return text[:1].upper() + text[1:] + ('' if text.endswith(('.', '!', '?')) else '.') if text else ''


def prompt_text(data, sids, model, refs):
    """The prompt for `sids`; refs are the attached images in order."""
    video, image = MODELS[model]
    shots = [data.get('shots', {}).get(sid, {}) for sid in sids]
    camera = '; then '.join(s['camera'] for s in shots if s.get('camera'))
    action = ' Then: '.join(sentence(s['action']) for s in shots if s.get('action'))
    people = dict.fromkeys(cid for sid in sids for cid in cast(data, sid))

    if model == 'wan':      # follows depth to the letter and reads the text as a plain scene description
        parts = [sentence('Cinematic shot, ' + camera) if camera else '', action]
        parts += [sentence(f'{data["characters"][c]["name"]} is {data["characters"][c]["description"]}') for c in people]
        parts += [sentence('The setting is ' + data['environments'][e]['description']) for e in settings(data, sids)]
        return ' '.join(p for p in parts + [data.get('motion', ''), data.get('style', '')] if p)

    def seen(kind, wanted):
        return ' and '.join(image.format(n) + (f', {i["view"]},' if i.get('view') else '')
                            for n, (k, rid, i) in enumerate(refs, 1) if (k, rid) == (kind, wanted)).rstrip(',')
    one = len(sids) == 1
    parts = [f'Use {video} as the layout and camera plan for '
             + ('one continuous shot' if one else f'{len(sids)} shots cut together in the same order')
             + ': keep its composition, character positions, shot length, order of events and overall camera path'
             + (f' ({camera})' if camera else '') + ', but treat it as a rough animatic, not as final animation. '
             + ('Take all appearance, materials and lighting from the images.' if refs else
                'Take all appearance, materials and lighting from this description.')]
    for cid in people:
        c = data['characters'][cid]
        who, ref = c.get('blockout') or c['name'], seen('characters', cid)
        parts.append(sentence(f'{who} is the character in {ref}: {c["description"]}' if ref else f'{who} is {c["description"]}'))
    for eid in settings(data, sids):
        text, ref = data['environments'][eid]['description'], seen('environments', eid)
        parts.append(sentence(f'The setting is {ref}: {text}' if ref else f'The setting is {text}'))
    if action:
        parts.append('What happens: ' + action)
    parts.append('Improve on the animatic: natural, weighted human movement, a cinematic camera with gentle handheld drift. '
                 + data.get('motion', ''))
    parts.append(data.get('style', '') + ' No subtitles or on-screen text.')
    return '\n\n'.join(p.strip() for p in parts)


def handoff(project, sids, model):
    """Write the package; returns (folder, prompt text)."""
    shots, data = pipeline.pick(project, sids), reskin(project)
    sids = [s[0] for s in shots]
    pipeline.need_render(project, shots, 'frames', '')
    out = pipeline.OUT / project
    refs = references(data, sids)
    dest = out / 'handoff' / f'{model}_{"_".join(sids)}'
    shutil.rmtree(dest, ignore_errors=True)
    dest.mkdir(parents=True)
    video, image = MODELS[model]
    if model == 'wan':
        refs = refs[:1]                                       # it takes a single reference image
        pipeline.depth(project, sids)
        wan = dict(size=(832, 480), fps=16, extra=1)          # its native size and rate, and the 4n+1 frames it wants
        pipeline.clean_clip([out / 'depth' / s for s in sids], dest / '1_control_depth.mp4', **wan)
        pipeline.clean_clip([out / 'frames' / s for s in sids], dest / 'blockout_for_comparison.mp4', **wan)
        files = ['`1_control_depth.mp4`, the control video: locks staging, camera path, shot length and motion']
    else:
        pipeline.clean_clip([out / 'frames' / s for s in sids], dest / '1_video_blockout.mp4')
        files = [f'`1_video_blockout.mp4`, {video}: the layout and camera plan']
    for n, (kind, rid, img) in enumerate(refs, 1):
        name = f'{n + 1}_image{n}_{rid}.png'
        x, y, w, h = img.get('crop', (0, 0, 'iw', 'ih'))      # reference sheets are cut down to the one view needed
        view = f'crop={w}:{h}:{x}:{y}'
        if model == 'wan':                                    # it crops to its frame, which would cut a standing figure
            view += ',scale=832:480:force_original_aspect_ratio=decrease,pad=832:480:-1:-1:color=0x2c2c2c'
        pipeline.ffmpeg('-i', pipeline.ROOT / img['path'], '-vf', view, '-frames:v', 1, dest / name)
        job = 'the look of ' + data[kind][rid]['name'] if kind == 'characters' else 'the look of the setting'
        files.append(f'`{name}`, {image.format(n)}: {job}' + (f', {img["view"]}' if img.get('view') else ''))
    text = prompt_text(data, sids, model, refs)
    (dest / 'prompt.md').write_text(
        f'# {project} {", ".join(sids)} for {model}\n\nAttach in this order, each with one job:\n\n'
        + ''.join(f'{n}. {f}\n' for n, f in enumerate(files, 1))
        + '\nLocked by the blockout: staging, camera path, shot length, events.\n'
          'Left to the model: body mechanics, cloth and hair, small camera life, lighting.\n'
          f'\n## Prompt\n\n{text}\n', encoding='utf-8')
    print(dest)
    return dest, text
