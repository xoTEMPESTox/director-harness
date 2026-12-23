<!-- TODO: the project name (blockout-harness) and the GitHub address (xoTEMPESTox/REPO_NAME) are placeholders, as in docs/. -->

# blockout-harness

An agent harness for directing video models. A coding agent turns a reference video and my notes into a **blockout**: a grey 3D
rehearsal of the scene, written as Python and rendered in Blender. The approved blockout then goes to a video model, which
is asked to keep the camera and the staging and paint over the rest. Every attempt is logged, failures included.

![The same ten seconds three ways: grey blockout, Gemini result, Wan 2.2 result](docs/assets/img/compare_mannequin.gif)

*Left: my blockout. Middle: Gemini gets the costumes right and shoots its own scene. Right: local Wan 2.2 keeps my camera and
copies the mannequin's shapes. Neither is good enough yet, and the [trial log](projects/malenia/TRIALS.md) says so in plain words.*

Video is the worked example. What I am working on is the harness: which agent does which job, what it is allowed to touch, and
what it has to show before the next step starts.

## How it works

1. **Break down** the reference into a shot list, from extracted frames.
2. **Block out** the shots in Python against a small Blender DSL ([harness/kit.py](harness/kit.py)). Render, look at a contact sheet,
   take notes, repeat. This loop costs nothing.
3. **Lock** the blockout once I approve it.
4. **Hand off** a package to a video model: the clip or a depth pass, one reference image per job, and a generated prompt.
5. **Compare** the result with the blockout and **log** the run with my verdict.

![Contact sheet of nine blockout frames, each labelled with its shot](docs/assets/img/contact_sheet.webp)

## The harness

**Roles.** The lead session plans, writes briefs and reviews. It does not write Blender code. Three subagents in
[.claude/agents](.claude/agents) do the rest:

| Agent | Job | Limit |
|---|---|---|
| [blockout-coder](.claude/agents/blockout-coder.md) | Writes and renders shots from a brief | Has to open the renders before it reports |
| [model-operator](.claude/agents/model-operator.md) | Runs local models, records settings and seeds | Nothing paid without my yes |
| [prompt-reviewer](.claude/agents/prompt-reviewer.md) | Checks a package against the provider's current docs | Has no edit or shell tools, and is not told the reasoning |

**Skills.** Written procedures in [.claude/skills](.claude/skills), each ending in a check:
[reference-breakdown](.claude/skills/reference-breakdown/SKILL.md), [blockout](.claude/skills/blockout/SKILL.md),
[look-sheets](.claude/skills/look-sheets/SKILL.md), [reskin-handoff](.claude/skills/reskin-handoff/SKILL.md),
[compare](.claude/skills/compare/SKILL.md), [trial-log](.claude/skills/trial-log/SKILL.md). I built the project with this way of working
first and wrote it down as skills and agent files afterwards.

**Enforced lock.** In the Studio, a hook checks every tool call of the chat agent. It can write only inside its project folder, and Bash
runs only single `python run.py ...` commands. While the blockout is locked it cannot write any `.py` file there, and it can never
change the lock. This is a guard on tools, not a sandbox: `shots.py` is code the agent writes, and Blender runs it. In your own
Claude Code session the same rules are instructions in [CLAUDE.md](CLAUDE.md), not enforcement.

**Trial log.** Inputs, settings, output, my verdict in my words, one takeaway. Example: [projects/malenia/TRIALS.md](projects/malenia/TRIALS.md).

## Quickstart

### Docker

```bash
git clone https://github.com/xoTEMPESTox/REPO_NAME.git
cd REPO_NAME
docker compose up --build
```

Open <http://localhost:8000>. The image brings Blender, ffmpeg and the web app. It renders on the CPU, and the first build downloads
Blender, so give it a while. No keys are needed to render the demo and build handoff packages.

### Local render

You need Python 3.11 or newer, [Blender](https://www.blender.org/download/) 5.3 and ffmpeg. Rendering uses only the Python standard
library. If the programs are not on your PATH, set `BLENDER` and `FFMPEG` to the executables.

```bash
python run.py animatic --project demo                             # out/demo/animatic.mp4, a ten-second duel
python run.py sheet    --project demo                             # out/demo/sheets/all.png
python run.py handoff  --project demo --shots d2 --model gemini   # clip and prompt.md in out/demo/handoff/gemini_d2/
```

`--shots d2,d3` re-renders only those shots and recuts the film. `depth` makes a depth control clip, `compare` a labelled side-by-side;
`python run.py --help` lists everything. Pass `--project demo`: the default project needs files that are not in this repo.

### Studio without Docker

```bash
pip install -r requirements.txt
npm --prefix studio ci
npm --prefix studio run build      # Node 20.19 or newer
python run.py serve                # http://127.0.0.1:8000, API docs at /api/docs
```

### With Claude Code

Open the repo in Claude Code. `CLAUDE.md`, the skills and the agents load by themselves. Try: *"In the demo, make the lunge in d2 lower
and faster."*

## The Studio

A local web workspace over the same harness: references on the left, blockout, lock and clips in the middle, the agent on the right.
Built with React, [assistant-ui](https://github.com/assistant-ui/assistant-ui) and [shadcn/ui](https://ui.shadcn.com/). More in
[studio/README.md](studio/README.md).

![The Studio: references, a locked blockout next to a generated clip, and the agent chat](docs/assets/studio-desktop.png)

*Screenshot taken against the mock backend. The chat exchange in it is scripted.*

The chat agent uses the Claude Agent SDK and needs an Anthropic API key, which is billed per use. Everything else works without one.

### Where clips come from

| Provider | Cost | Status |
|---|---|---|
| Manual handoff | Whatever tool you use | Works. You download the package, run it anywhere, and add the result as a clip |
| Local ComfyUI, Wan 2.2 Fun Control 14B | Free, needs a GPU and the model files | Tested on my machine |
| fal.ai, Seedance 2.6 | Paid per clip | **Never run against the live API.** Written from its docs; only the request format is tested |

Choose one in the settings. Keys entered there are stored in plain text in `.studio/settings.json` on your machine, which is git-ignored.
You can set them as environment variables instead: see [.env.example](.env.example).

With Docker, start ComfyUI with `--listen 0.0.0.0` so that the container can reach it.

## Using your own Mixamo files

The `malenia` project is the one in the pictures. Mixamo files may not be redistributed, so its 16 FBX files are not here. Download them
from [mixamo.com](https://www.mixamo.com/) with a free Adobe account (FBX Binary, the X Bot character with skin) into `assets/mixamo/`,
under the names listed in [projects/malenia/assets.txt](projects/malenia/assets.txt). Then:

```bash
python run.py animatic --project malenia
```

A missing file is named before anything renders. Two more things are optional. The flowers and leaves need a clone of
[video-to-blender](https://github.com/gokayfem/video-to-blender), with `VIDEO_TO_BLENDER` set to its folder. My look sheets are not in the
repo either, so handoffs for this project describe the characters in words until you add your own images.

## Status and limits

- **No model has kept both the camera and the look.** Gemini video followed the look sheets but not the blockout camera. Local Wan 2.2 Fun
  Control with a depth pass followed the camera but copied the blockout's geometry literally. My verdicts were "generated slop" and "this is
  literal trash, what am I even seeing".
- **Seedance has not been run.** It is the next test.
- **The chat agent has never run against a real Claude model.** Against a mock API, the lock, blocked tools and resuming a conversation
  worked.
- **A hosted Studio page calling a backend on your machine** is supported in code and untested in a real browser. Use
  `http://localhost:8000`.
- The prompt rules come from failed runs and reviews. I have not tested them one at a time.
- Audio is planned and not built.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest -q
```

They stub rendering, so Blender and ffmpeg are not needed. They cover shot parsing, prompts, the API, and what the chat agent may do.

## Layout

```text
.claude/skills, .claude/agents    procedures and subagent roles
CLAUDE.md                         rules every agent session loads
run.py                            command line: animatic, sheet, depth, handoff, compare, serve
harness/                          the DSL (kit.py), pipeline, handoff, chat agent, API, providers
projects/demo                     ten-second duel, no assets needed
projects/malenia                  the worked example: brief, shots, looks, trial log
studio/                           the web workspace
docs/                             the project site, plain HTML
assets/, out/                     your files and everything generated; git-ignored
```

## Credits and notices

Fan-made and non-commercial. The worked example is inspired by a boss fight in *Elden Ring*. This project is not affiliated with or
endorsed by its developer or publisher.

- [Blender](https://www.blender.org/) and [ffmpeg](https://ffmpeg.org/) do the rendering and cutting.
- [Mixamo](https://www.mixamo.com/) supplies the mannequin and motion clips in `malenia`. They are not redistributed here.
- [video-to-blender](https://github.com/gokayfem/video-to-blender) by gokayfem (MIT) is the optional node library for flowers and leaves.
- [ComfyUI](https://github.com/comfyanonymous/ComfyUI) and [Wan 2.2](https://github.com/Wan-Video/Wan2.2) are the local video path.
- Some images and clips in `docs/` were generated with Google Gemini and carry its watermark.

The code is under the [MIT License](LICENSE). The licence does not cover the pictures and videos in `docs/assets`.
