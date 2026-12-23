---
name: reference-breakdown
description: Turns a reference video (a film clip, game capture or phone recording) into a timed shot list in the project's BRIEF.md, working from extracted frames. Use it whenever a project starts from a video, whenever the user says "match this clip", "break this down", "what are the shots" or drops in a reference video, and before the first blockout of any sequence that has a reference.
---

# Reference breakdown

You cannot watch a video, but you can read a grid of stills. Every line of the shot list has to come from frames you
opened, because a guess about what the clip probably shows turns into wrong staging that somebody then pays to render.

**Reads:** the reference video, usually in `assets/refs/`, or `out/<p>/assets/reference_video/` when it was uploaded in the
Studio. Both folders are git-ignored; reference footage is somebody else's work and stays out of the repo.
**Writes:** the `## Shot list` section of `projects/<p>/BRIEF.md`. Keep what the user wrote in the brief as it is.

## Steps

1. Read `projects/<p>/BRIEF.md`. The user's story and notes win over the reference wherever they differ.
2. Get the length (`ffmpeg -hide_banner -i ref.mp4` prints `Duration`), then make overview sheets at two frames a second:

   ```bash
   mkdir -p out/<p>/breakdown
   ffmpeg -i ref.mp4 -vf "fps=2,scale=384:-2,tile=5x4:padding=4" out/<p>/breakdown/ref_%02d.png
   ```

   Each sheet covers 10 seconds, left to right and top to bottom: tile `n` (from 0) of sheet `s` (from 1) is at about
   `(s - 1) * 10 + n / 2` seconds. If `ffmpeg` is not on PATH, use the executable in the `FFMPEG` variable.
3. Find candidate cuts:

   ```bash
   ffmpeg -hide_banner -i ref.mp4 -vf "select='gt(scene,0.1)',showinfo" -f null - 2>&1 | grep -o "pts_time:[0-9.]*"
   ```

   This is a hint, not an answer. A low threshold also reports flashes and whip-pans; a high one misses cuts between
   similar frames. Confirm each candidate on the sheets.
4. Open every sheet. For fast action or an unclear cut, extract that second alone at a higher rate
   (`-ss 12 -t 1`, `fps=12`) and open that too.
5. Write the shot list:

   | id | reference | length | what happens | camera |
   |---|---|---|---|---|
   | s01 | 0:00.0-0:04.0 | 4.0 | He walks away from us into the gate | starts at heel height behind him, rises past the shoulder; wide lens |

   - `id` is short and permanent. It becomes the shot id in `shots.py`, in file names and in every later note.
   - `camera` says where it starts, how it moves, where it ends, and which side of the action it is on.
   - Give events in order inside a shot. Note which side of the frame each character is on, so cuts keep it.

## Check

- Every shot names a time range in the reference that you looked at, and the lengths add up to the total.
- Shots the brief adds, drops or changes are marked as such.
- Report the shot count, the total length, and what you could not make out in the frames.

## In the Studio chat

The Studio agent cannot run ffmpeg. Work from stills the user has put in the repo, or ask for them. Say plainly that you
have not seen the video.
