# director-harness

**An end-to-end, agent-run video-to-video harness.** Reference video and director's notes in, reskinned video out. Agents break the
reference into shots, write the scene as Python and render it in Blender, and a video model reskins it. Each result is compared with its
blockout and logged, and the lesson feeds the next pass.

![Grey blockout on the left, the same shot reskinned as a finished scene on the right](docs/assets/img/cycle.webp)

*Left: the scene as code. Right: the reskin. The blockout set the reveal and who stands where, my look sheets set the costumes and the
cavern. I ran this Gemini clip by hand from a handoff package.*

## Two outputs

| | Code video | Blockout and reskin |
|---|---|---|
| For | Simple scenes | Full scenes |
| The final video is | The Blender render itself | The clip a video model paints over the render |
| Example | [`demo`](projects/demo): ten seconds, four shots, no asset files | [`malenia`](projects/malenia): a fan-made boss duel, 13 shots, about a minute |

![The demo duel, rendered entirely from code](docs/assets/img/demo.webp)

*The `demo` project. Every frame comes from Python, and one command renders it.*

## How it works

1. **Break down** the reference into a timed shot list, from extracted frames.
2. **Block out** the shots in Python against a small Blender DSL ([harness/kit.py](harness/kit.py)). Render, look at a contact sheet, take
   notes, repeat. This loop costs nothing, and a simple scene is finished here.
3. **Lock** the blockout once I approve it.
4. **Reskin** it with a video model. The harness renders a depth pass or a clean clip, picks the reference images, writes the prompt, runs the
   model and saves the clip.
5. **Enhance**, optionally: upscale the clip to 1080p and 60 fps in ComfyUI. The raw clip stays next to it.
6. **Compare** the clip with its blockout and **log** the run. The next pass starts from what it taught.

![Code render, depth pass and the Wan 2.2 reskin of the same lunge](docs/assets/img/auto_d2.webp)

*Step 4 with no manual work: code render, depth pass, and the clip Wan 2.2 returned through local ComfyUI. No reference image was used here.*

### Reskin routes

| Route | How it runs | Cost | Status |
|---|---|---|---|
| ComfyUI, Wan 2.2 Fun Control 14B | Automatic, on your GPU | Free | **Run end to end** through the harness API. Shot s02 of the duel took 52 seconds on my machine |
| fal.ai, Seedance 2.6 | Automatic, hosted | Paid per clip | Wired in, **not yet run live**. Written from its docs; the request format is tested |
| Web tools such as Gemini or Dreamina | By hand, from a generated package | Whatever the tool costs | The Gemini clips were made by hand from an early version of this package. Dreamina has not been run |

### Enhance a clip

```bash
python run.py enhance path/to/clip.mp4      # writes clip_1080p_60fps.mp4 beside it
```

Or press **Upscale to 1080p, 60 fps** on a clip in the Studio. SeedVR2 7B upscales, RIFE 4.26 adds the frames in between, and both run free
in your own ComfyUI. `--height 0` or `--fps 0` leaves a step out. Put these files in ComfyUI's `models/` folder; the command names any that
are missing:

| File | Folder | From |
|---|---|---|
| `seedvr2_7b_int8_convrot.safetensors` | `diffusion_models` | [Comfy-Org/SeedVR2](https://huggingface.co/Comfy-Org/SeedVR2) |
| `seedvr2_ema_vae_fp16.safetensors` | `vae` | [Comfy-Org/SeedVR2](https://huggingface.co/Comfy-Org/SeedVR2) |
| `rife_v4.26.safetensors` | `frame_interpolation` | [Comfy-Org/frame_interpolation](https://huggingface.co/Comfy-Org/frame_interpolation) |

It sharpens what is there, texture noise included, so models are judged on their raw clips. Blockouts are not upscaled but rendered again
larger: `python run.py animatic --project demo --width 1920 --height 1080 --out out/demo/hd`.

## What the runs taught me

![The same opening three ways: blockout, Gemini, Wan 2.2](docs/assets/img/compare_mannequin.webp)

*Blockout, Gemini, Wan 2.2. Gemini was given the first eight seconds, so its last two are its own.*

- **Reference images control the look.** Gemini kept both character designs close to their sheets, and followed my camera only loosely.
- **A depth pass locks the camera.** Wan followed the camera path and the poses almost exactly from depth alone.
- **Blockout detail sets the ceiling.** With depth control the model copies geometry: boxes came out as boxes, mannequins came out better.
- **Next:** Seedance takes a reference video and reference images together, so it can be tested on both halves in one clip.

Clips, settings and lessons are on the [trials page](docs/trials.html). The unedited log is [projects/malenia/TRIALS.md](projects/malenia/TRIALS.md).

## The agent harness

The engineering is here: which agent does which job, what it may touch, and what it has to show before the next step starts.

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

**Independent review.** Before anything is paid for, the prompt reviewer reads the package cold and checks it against the provider's docs.

**Trial log.** Inputs, settings, output, my verdict, one takeaway. Agents read it before they propose another run.

**Cost discipline.** Whatever can be settled in free renders is settled there. Model tests use short slices, and nothing paid starts
without my yes.

![Contact sheet of nine blockout frames, each labelled with its shot](docs/assets/img/contact_sheet.webp)

*The contact sheet an agent has to open before it may report a shot as done.*

## Quickstart

### Docker

```bash
docker run --rm --name director-harness -p 127.0.0.1:8000:8000 -v director-projects:/app/projects -v director-out:/app/out -v director-settings:/app/.studio ghcr.io/xotempestox/director-harness
```

Open <http://localhost:8000>. The image is about 1 GB to download and brings Blender, ffmpeg and the web app (Intel/AMD; Blender has no
Linux build for ARM). It renders on the CPU with Cycles: the ten-second demo took 80 seconds on my 32-thread machine, so expect minutes on
a laptop. No keys are needed to render the demo and build handoff packages.

- **Your work** is in three Docker volumes and survives the container: `director-projects` (starts with the bundled projects),
  `director-out` (renders, uploads, clips) and `director-settings` (settings and keys saved in the Studio).
  `docker cp director-harness:/app/out .` copies the renders out while it runs.
- **Keys and ComfyUI** go in the Studio's settings, or before the image name as `-e ANTHROPIC_API_KEY=...`, `-e FAL_KEY=...` and
  `-e COMFY_URL=...`. ComfyUI on the same machine is found by default; on Linux also add `--add-host host.docker.internal:host-gateway`.
- **To update**, run `docker pull ghcr.io/xotempestox/director-harness` and start it again. The projects volume keeps its own copies.

To build it yourself, with `projects/` and `out/` as plain folders you can edit:

```bash
git clone https://github.com/xoTEMPESTox/director-harness.git
cd director-harness
docker compose up --build
```

The Studio at <https://director-harness.priyanshusah.com/studio/> can connect to this backend too, with nothing to configure. If you
host your own copy of the page, pass its address as `-e STUDIO_ORIGINS=...`, or put it in `.env` in a clone.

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

A web workspace over the same harness: references on the left, blockout, lock and clips in the middle, the agent on the right. It can be
explored in the browser with a saved example, and becomes fully operational when it connects to a backend on your machine.
Built with React, [assistant-ui](https://github.com/assistant-ui/assistant-ui) and [shadcn/ui](https://ui.shadcn.com/). More in
[studio/README.md](studio/README.md).

![The Studio: references, a locked blockout next to a generated clip, and the agent chat](docs/assets/studio-desktop.png)

*Screenshot taken against the mock backend. The chat exchange in it is scripted.*

The chat agent uses the Claude Agent SDK and needs an Anthropic API key, which is billed per use. Everything else works without one.

### Choosing a reskin route

The Studio offers the three [routes above](#reskin-routes). Pick one in the settings. Keys entered there are stored
in plain text in `.studio/settings.json` on your machine, which is git-ignored.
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

- **The reskins are test takes, not finished footage.** No single model has kept both the look and the camera yet. That is what the next
  runs are for.
- **Seedance has not been run live.** It is the next test.
- **The chat agent has never run against a real Claude model.** Against a mock API, the lock, blocked tools and resuming a conversation
  worked.
- **A hosted Studio page calling a backend on your machine** is supported in code and untested in a real browser. Use
  `http://localhost:8000`.
- The prompt rules come from these runs and from reviews. I have not tested them one at a time.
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
run.py                            command line: animatic, sheet, depth, handoff, compare, enhance, serve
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
- [ComfyUI](https://github.com/comfyanonymous/ComfyUI) and [Wan 2.2](https://github.com/Wan-Video/Wan2.2) are the local reskin.
- Some images and clips in `docs/` were generated with Google Gemini and carry its watermark.

The code is under the [MIT License](LICENSE). The licence does not cover the pictures and videos in `docs/assets`.
