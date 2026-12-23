---
name: blockout
description: Writes and edits Blender blockout shots (grey previs) in projects/<p>/shots.py with the kit.py DSL, renders them, and reviews them by eye on a contact sheet. Use it for any request about staging, timing, poses, fight choreography, set shapes or camera moves, such as "make the lunge lower", "add a shot", "the camera should orbit her" or "start a new project", even when the user does not say "blockout".
---

# Blockout

The blockout fixes staging, camera path, shot length and the order of events. The video model later owns body mechanics,
cloth and hair, small camera life and lighting. Spend effort accordingly: clear silhouettes, positions, timing and camera
first; finger poses never.

Shapes still matter. A depth-guided model copies them literally: boxes came out as boxes, and a flat slab of hair came out
as a rigid slab of cape. If the final shot needs a cape, model something cape-shaped.

**Reads:** `projects/<p>/BRIEF.md` (story, notes, shot list), `projects/<p>/TRIALS.md` if it exists, `projects/<p>/shots.py`.
**Writes:** `projects/<p>/shots.py`. Change `harness/kit.py` only when several shots need a verb it lacks; it is shared by
every project.

Read [references/kit.md](references/kit.md) before writing any code: signatures, joint names, rotation signs, and how a
shot file is put together. `projects/demo/shots.py` is a complete short example without asset files.

## Steps

1. Find the lines the note lands on. A fight is keyed once in one function (`duel` in the demo) and several shots film
   slices of it, each with its own `k.START`. Changing the action changes every shot that covers those seconds; changing a
   camera changes one. Poses ease from the key before to the key after, so a key moved at 4.75 s also alters the frames since
   the previous key, which may sit in the shot before the cut.
2. Edit. Keep the docstring of each shot true: it states the camera idea in one line.
3. Render only what changed, then make a sheet of it:

   ```bash
   python run.py animatic --project <p> --shots d2,d3
   python run.py sheet --project <p> --shots d2,d3
   ```

   `animatic` renders the listed shots and recuts the whole film from the latest render of each shot. Always pass
   `--project`; the default is `malenia`, which needs files that are not in the repo. If a shot fails, the end of its log is printed;
   the whole of it is in `out/<p>/log/<shot>.log`. Rendering overwrites the old frames: open or copy the ones you want to
   compare with first. If Blender or ffmpeg is not found, set `BLENDER` or `FFMPEG`.
4. **Look.** Open the PNG path that `sheet` prints. It shows one frame a second, which is enough for staging and misses fast
   action completely. For a fight, make a dense sheet of the shot too, six frames a second:

   ```bash
   ffmpeg -y -framerate 24 -i out/<p>/frames/d3/%04d.png -vf "select='not(mod(n,4))',scale=480:-2,tile=4x5:padding=4" -frames:v 1 out/<p>/sheets/d3_dense.png
   ```

   Twenty tiles cover 3.3 seconds; add rows (`tile=4x9`) for a longer shot. Without ffmpeg (the Studio chat has none), open single frames: `out/<p>/frames/<shot>/NNNN.png`, frame number
   `1 + (sequence time - k.START) * 24`, rounded.
5. Check what you see against the note and the brief:
   - Is the subject in frame and readable as a silhouette? Is anything between it and the camera?
   - Do feet touch the ground? Do blades, hands and bodies meet where they should, or pass through each other? Stills hide
     a foot or blade under the floor; measure it when it matters (end of `references/kit.md`).
   - Does each character stay on the same side of the frame across cuts?
   - Is the camera already moving on the first frame and still moving on the last?
   - Did a neighbouring shot that films the same action change too? Render that one as well.
6. Fix and repeat from step 3. If two or three passes do not solve it, stop and report what you tried.

## Report

Which shots changed, what you saw in which frames, and what still looks wrong. "Rendered without errors" is not a review.
A still cannot prove that motion feels right, so say so when that is the open question. Give the paths of the sheet and
`out/<p>/animatic.mp4`.

## Rules

- When the project is locked (`"locked": true` in `project.json`), the user has approved the blockout. Leave `shots.py`
  alone and ask if a change is needed. In the Studio this is enforced; elsewhere it is on you. Never edit the lock yourself.
- One render at a time per project: every run rewrites the same `animatic.mp4`.
- Colour is for telling characters apart, one bright accent each. Leave lighting and materials to the model.

## New project

Copy `projects/demo/` to `projects/<id>/` (id: `a-z 0-9 _ -`), or use the Studio's new-project dialog. Then rewrite `BRIEF.md`
and `shots.py`, empty the character, environment and shot entries of `reskin.json`, and set `title` in `project.json`.
List needed asset files, one repo path per line, in `assets.txt`; a render then names the missing ones.
