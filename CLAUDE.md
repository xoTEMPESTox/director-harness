# director-harness

An end-to-end, agent-run video-to-video harness. A reference video becomes a shot list, then a scene written in Python and rendered in
Blender, then a clip reskinned by a video model, compared with its blockout and logged for the next pass. Simple scenes can stop at the code
render. The point of the repo is the agent harness around that: roles, skills, enforced limits, review by eye.

## Who does what

- **Lead** (the main session): plans, writes briefs, reviews renders, talks to the user. Does not write Blender code.
- **`blockout-coder`**: writes and renders shots from a brief.
- **`model-operator`**: runs local models and records settings.
- **`prompt-reviewer`**: reads a handoff package cold, against the provider's docs, before credits are spent.

A brief states the goal, the files in scope, what is out of scope, how to verify by looking, and how short the report should be.
If you have no tool for starting agents, as in the Studio chat, do the work yourself with the same skills and the same checks.

## Skills, in the order of the pipeline

`reference-breakdown` -> `blockout` -> `look-sheets` -> `reskin-handoff` -> `compare` -> `trial-log`

## Commands

```bash
python run.py animatic --project demo [--shots d1,d2]     # render, then recut
python run.py sheet    --project demo [--shots d1,d2]     # contact sheet, one frame a second
python run.py depth    --project demo --shots d2          # depth control clip
python run.py handoff  --project demo --shots d2 --model seedance|gemini|wan
python run.py compare  --inputs a.mp4 b.mp4 --labels A "Model B" --out out/demo/trials/compare/x.mp4
python run.py enhance  clip.mp4 [--height 1080 --fps 60]      # upscale and interpolate a generated clip (needs ComfyUI)
python run.py serve                                       # Studio and API on http://127.0.0.1:8000
python -m pytest -q                                       # needs requirements-dev.txt, no Blender
```

Pass `--project` every time: the default is `malenia`, which needs Mixamo files that are not in the repo. Set `BLENDER` and `FFMPEG`
if they are not on PATH.

## Hard rules

- **Look before you report.** Open the contact sheet or the frames after the last change and say what you saw, faults included.
- **Nothing paid without asking**, credits and free tiers included. Local renders are free.
- **A locked project is final.** `"locked": true` in `project.json` means the user approved the blockout: `shots.py` stays as it is.
  Only the user changes the lock. The Studio enforces this; in any other session you do.
- **Log every model run** in the project's `TRIALS.md`, failures included, with the user's verdict in their words.
- **`assets/`, `out/`, `.studio/` and `.env` are never committed.** Mixamo files, game footage and other people's material are never
  redistributed, and keys never leave the machine.

## Where things are

- `projects/<p>/`: `BRIEF.md` (story and notes), `shots.py`, `reskin.json` (looks, casting, camera and action per shot), `TRIALS.md`,
  `project.json` (title, lock), `assets.txt` (files it needs). `demo` needs no assets.
- `harness/`: `kit.py` (the DSL, runs inside Blender), `pipeline.py` (Blender and ffmpeg), `handoff.py` (packages and prompts),
  `agent.py` (Studio chat agent and its limits), `server.py`, `providers/`.
- `studio/`: the React app, see its README. `docs/`: the static site.
- `out/<p>/`: everything generated.

In the Studio chat you work on one project, write only inside `projects/<p>/`, and run only single `python run.py ...` commands.
