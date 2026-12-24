# Experiment plan

Status: not started. Written 2026-12-24.

## Purpose

Learn how harness choices (skills, backend, iteration, model) and video-model parameters change the output.
Generating good video is not the goal. Each experiment isolates one variable and records what changed.

## Roles

- The operator (repo owner) runs every condition, sets parameters, scores outputs and writes findings.
- The coding agent only builds measuring tools, explains a parameter when asked, and checks a finished sheet for method gaps.
  It does not run conditions, pick values, score or write findings.

## Rules

1. One variable changes per experiment. Everything else is frozen and written down.
2. One fixed test brief (a single short shot), identical text in every run.
3. Three repeats per condition.
4. A fresh session per run: no memory, no earlier context.
5. Skill use is measured from the saved transcript. A skill counts as used only if it was invoked and its scripts ran.
   Reading the skill file and improvising counts as not used.
6. Write the prediction before the run.
7. Video parameters are set by hand in ComfyUI's interface, not through the harness.
8. Before testing a parameter, note what the model's documentation says it does.

## Track A: blockout generation

| ID | Question | Variable and levels | Frozen |
|---|---|---|---|
| A1 | Does a skill improve the blockout? | no skill / repo `blockout` skill / one external skill, installed unmodified | Claude, Blender, brief |
| A2 | Which backend suits agent-written previs? | Blender Python / three.js | Claude, no skill, brief |
| A3 | What does iteration buy? | zero-shot / 1 round / 3 rounds of written notes | best setup from A1 |
| A4 | Where does it break? | environment only / humanoid only / both | best setup from A1 |
| A5 | Does the model matter? | Claude / GPT / Gemini | same prompt and skill text |

A5 runs last.

Measured per run:

- rendered without error (y/n)
- attempts to first render
- wall time, tokens
- skill invoked (y/n), skill scripts executed (y/n)
- operator score 1-5 on: staging, camera, figure readability, set readability

Size: about 40 short runs at three repeats.

## Track B: blockout to video

One locked shot. One local model (Wan 2.2 Fun Control 14B). One baseline setting.

| ID | Variable | Notes |
|---|---|---|
| B0 | seed, 5 values | noise floor; every later result is compared with this |
| B1 | control strength | |
| B2 | step at which control is released | |
| B3 | steps | |
| B4 | guidance (CFG) | |
| B5 | shift | |
| B6 | reference image on / off | |
| B7 | control input: depth pass / plain render | |
| B8 | prompt length: short / full | |
| B9 | one model / two models in sequence | see below |

Measured per run: the same four scores, plus whether the change exceeded the B0 spread. "No visible effect" is a valid result.

Size: about 30 local generations, B9 not counted.

### B9: two models in sequence

Question: does a second pass by a model that follows reference images better improve character likeness
without losing the camera from the first pass?

- Pass 1: control model (depth from the blockout) sets camera, staging and motion.
- Pass 2: a second model re-renders pass 1 as video-to-video at partial denoise, with the character and arena images attached.
- Variables: pass-2 model, pass-2 denoise strength.
- Compare with the best single-model result from B1-B8.
- The harness does not do this today. If B9 shows a gain, add chained passes to the harness and the Studio afterwards.

Note: Wan 2.2 14B already uses two weight files in one generation (a high-noise model for the early steps, a low-noise model for the late steps).
That is one pipeline, not the two-model chain tested here.

## Experiment sheet

One page per experiment. No prose paragraphs.

1. ID and question
2. Hypothesis (written before the runs)
3. Fixed conditions: model and version, harness commit, brief, settings
4. Variable and its levels
5. Procedure, numbered steps
6. Results table: one row per run
7. Finding, two lines
8. Limits: what this does not show

## Candidate skills for A1

Provisional. Re-read each source before choosing.

- Same step as the repo `blockout` skill, direct comparison: blender-video-workflows, video-to-blender.
- Probably a different step (motion graphics, style): mg-styles, nanolize, the HeyGen-style skill.
- Unknown until re-read: dream-loop, the modengsir link.

If specific skills or repos were named for testing, they replace this list.

## Open decisions (operator)

- The fixed test brief.
- The external skill for A1.
- The four scoring criteria: keep or replace.
- The B baseline settings.

## Not valid as evidence

The runs in `projects/malenia/TRIALS.md` changed several variables at once and had no repeats. They are background, not results.
