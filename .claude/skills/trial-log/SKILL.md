---
name: trial-log
description: Records a generative model run in the project's TRIALS.md with inputs, settings, output, the user's verdict in their own words and a takeaway. Use it after every image or video model run, good or bad, whenever the user reacts to a result ("this is trash", "love this one"), and before proposing a new run, to read what has already failed.
---

# Trial log

A failed run that is written down is paid for once. The log is also what the next prompt and the next blockout are
planned from, so it holds what happened, not what was hoped for.

**Reads and writes:** `projects/<p>/TRIALS.md`. Create it with the heading `# Model trials` if it is missing. The runs themselves
stay in the git-ignored `out/<p>/trials/<model>/`.

## Entry

Append under the stage it belongs to (`## Look sheets` or `## Video reskin`):

```markdown
### <Model> (<where it ran>), <date> - <failed | accepted | follows camera, look is poor>

- Inputs: <every file given to the model, by path, and which prompt>
- Settings: <resolution, fps, frames, steps, CFG, seed, LoRAs; "defaults of the web UI" if that is all there is>
- Output: `out/<p>/trials/<model>/<file>.mp4`
- User verdict: "<their words, unedited>"
- Seen in the frames: <what you saw, set against the blockout: camera, staging, design, anything invented>
- Takeaway: <one sentence that changes the next run>
- Enhancement: <only if there is one: tool, model, settings and the new file, as `run.py enhance` prints them>
```

Use a table when one setup was run several times with one thing varied.

## Rules

- Quote the user's verdict. "Generated slop" tells the next reader more than "quality was suboptimal". With no verdict
  yet, write `User verdict: pending`; never write one for them.
- Keep the verdict, what you saw and the takeaway apart. The first is a judgement, the second evidence, the third a guess.
- Judge the model on its raw output. Upscaling and added frames are a separate step that hides or adds detail, so they go on the
  `Enhancement` line and never under Settings, Output or Seen in the frames.
- If you only looked at stills, say that the motion was not judged.
- Write `not recorded` for a setting nobody noted. Do not reconstruct it.
- Never delete or soften an old entry. If a later run contradicts it, add that to the later one.
- `## Clip verdicts` at the end is written by the Studio, one line each time a clip is marked good or bad. Leave those lines; a
  run that deserves settings and a takeaway still gets a full entry above.

## Check

Reread the entry as somebody who was not there: could they repeat the run, and would they know what to change? An entry
without inputs, or without a verdict or `pending`, is not finished. To show a result next to its blockout, use `compare`.
