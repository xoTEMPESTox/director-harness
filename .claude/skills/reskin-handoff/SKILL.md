---
name: reskin-handoff
description: Builds the package that turns an approved blockout shot into a video model run - blockout clip or depth pass, reference crops and a prompt - for Seedance, Gemini or Wan 2.2, and gets it reviewed before credits are spent. Use it whenever the user wants to generate, reskin or "send to" a video model, asks for a video prompt, wants to improve the prompt of a shot, or asks what to upload.
---

# Reskin handoff

**Reads:** `projects/<p>/reskin.json`, `TRIALS.md`, the rendered shots.
**Writes:** `reskin.json`, and through `run.py` the package in `out/<p>/handoff/<model>_<shots>/`.

The prompt is generated from `reskin.json`. Fix wording there, not in `prompt.md`: the package folder is deleted and rebuilt on
every run. Fields are described in [references/reskin-json.md](references/reskin-json.md).

## Steps

1. Read `TRIALS.md`. Do not repeat a failed setup without changing the thing that failed.
2. Make sure the user has approved the blockout and the look sheets. Test on one shot or the first 8 to 10 seconds, never
   the whole film.
3. For each shot, fill in `cast` (who is visible, from which side, most prominent first), `camera` and `action`. Open the
   shot's frames and describe what is really in them.
4. Build it:

   ```bash
   python run.py handoff --project <p> --shots s02 --model seedance
   ```

   | `--model` | Package | Known behaviour |
   |---|---|---|
   | `seedance` | clean 720p clip, one crop per character view, the setting | Not run yet. The fal.ai provider takes clips of 1.8 to 30.2 s, so hand over a shorter shot together with its neighbour |
   | `gemini` | the same files, other wording | Follows the look sheets, treats the blockout as loose inspiration |
   | `wan` | depth clip at 832x480, 16 fps, and one reference image (the first cast member) | Follows the camera, copies blockout shapes literally, takes the background from the reference image |

   Several ids (`--shots s02,s03`) make one clip with cuts.
5. Open every image in the package, and a frame of the clip. Read `prompt.md` as the model would.
6. Give the package folder to the `prompt-reviewer` agent, without your reasoning. Fix what it finds and rebuild.
   If you cannot start agents, tell the user the prompt has not been independently reviewed.
7. **Stop and ask before anything paid**, including free-tier credits: say which provider, how many runs, and the price if you know
   it. The user runs hosted models by hand from the package, or the `model-operator` agent runs a local one.
8. Log the run with the `trial-log` skill, whatever came out.

## Prompt rules

These come from failed runs and prompt reviews. They have not been tested one at a time.

- **Every attachment gets one job.** The video is the layout and camera plan; image 1 is one character's look.
- **One view per image**, the view the shot needs. See `look-sheets`.
- **No timecodes or durations.** The clip carries the timing; give the order of events.
- **Say what should be there.** "Her blade hangs low", not "do not raise the sword", which puts a raised sword in the prompt.
- **Leave out the stand-in.** Words like grey, clay or mannequin get drawn. Identify characters by shape: "the figure in the pointed hat".
- **Lock and free, out loud.** Locked: staging, camera path, shot length, events. The model's: body mechanics, cloth and hair,
  small camera life, lighting. The generated prompt already says this; keep `reskin.json` from contradicting it.
- For `wan` the text is a plain scene description, because depth already dictates layout.

## Check

Report the package path, what you saw in each attachment, the reviewer's findings and what you did about them, and what
is still a guess.
