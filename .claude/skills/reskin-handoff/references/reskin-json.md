# reskin.json

One file per project. All of it is optional; an image that is missing on disk is described in words only.

| Key | What it is |
|---|---|
| `style` | One sentence on the look of the whole film, at the end of every prompt |
| `motion` | One sentence on cloth, hair and air movement |
| `depth_hide` | Parts of Blender object names left out of the depth pass: fog cards, glow sheets |
| `characters.<id>` | `name`, `blockout` (how to recognise them in the render, by shape), `description` (the look), `images` |
| `environments.<id>` | `name`, `description`, `images`. The first image is used |
| `images[]` | `path` from the repo root, `view` (text, such as `seen from behind`), `crop` as `[x, y, width, height]` |
| `shots.<id>.cast` | `{character id: view or null}`, most prominent first. A shot without an entry shows every character |
| `shots.<id>.environment` | Environment id; the project's first one by default |
| `shots.<id>.camera` | The move as a phrase without a capital: `low, arcing round her while pushing in` |
| `shots.<id>.action` | One full sentence, events in order |

`description` and `blockout` are inserted mid-sentence, so write them as phrases: `a tall knight in dark metal armour ...`,
`the figure in the winged helm`.

`projects/demo/reskin.json` is a complete example without images, `projects/malenia/reskin.json` one with crops. The wording
is assembled by `prompt_text` in `harness/handoff.py`, and `tests/test_pipeline.py` checks the malenia prompts against the
rules on timecodes, negatives and stand-in words. After changing that file, run `python -m pytest -q`.
