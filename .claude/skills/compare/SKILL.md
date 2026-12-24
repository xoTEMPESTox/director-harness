---
name: compare
description: Builds a labelled side-by-side video of a blockout and one or more model outputs with run.py compare, and checks it by eye. Use it when a new clip has to be judged against its blockout or another model, when the user asks "which one is better", "show them next to each other" or "did it follow the camera", and for showcase media.
---

# Compare

Whether a model followed the camera is only visible against the blockout, frame by frame. Always put the blockout first.

```bash
python run.py compare --inputs out/<p>/shots/s02.mp4 out/<p>/trials/wan/s02.mp4 \
    --labels Blockout "Wan 2.2, 4 steps" --out out/<p>/trials/compare/s02_wan.mp4
```

- One label per input, two inputs or more. Name the model and the setting that differs, not "new" or "final".
- Panels are 640x360 in one row, letterboxed, at 24 fps. Everything starts together and ends with the shortest input.
- For the blockout panel use `out/<p>/shots/<id>.mp4` (its shot label is burned in) or a clean clip from the handoff
  package: `1_video_blockout.mp4`, or `blockout_for_comparison.mp4` for Wan. Both sides must cover the same shots.

## Check

Make a sheet of the result and open it:

```bash
ffmpeg -y -i out/<p>/trials/compare/s02_wan.mp4 -vf "fps=2,tile=1x8:padding=4" -frames:v 1 out/<p>/trials/compare/s02_wan_sheet.png
```

- That covers the first 4 seconds; use `fps=1` for longer clips. If `ffmpeg` is not on PATH, use the executable in `FFMPEG`.
- Do the first frames show the same moment? Models sometimes add an opening of their own, and then every row is off.
- If the inputs differ in length, say so: the tail of the longer one is missing.
- Row by row: camera position, who stands where, the order of events, then the design. Name the row where they part ways.

## Enhance, when the clip is worth showing

```bash
python run.py enhance out/<p>/trials/wan/s02.mp4              # writes s02_1080p_60fps.mp4 beside it
python run.py enhance --project <p> --shot s02 --clip <id>    # a clip in the Studio; adds an entry marked "Enhanced"
```

SeedVR2 upscales it and RIFE adds the frames in between, in your own ComfyUI. `--height 0` or `--fps 0` leaves a step out. Compare
the raw clip first and keep it: the upscaler sharpens what is there, the model's mistakes and texture noise included. Look at the enhanced
frames at full size before you call it better. Never enhance a blockout. Render it again larger:
`python run.py animatic --project <p> --width 1920 --height 1080 --out out/<p>/hd`.

Report what you saw and record it with `trial-log`. The verdict is the user's.

In the Studio chat `--out` has to be inside `out/<p>/`, and ffmpeg is not available: build the video, say that you have not
seen it, and let the user judge it there.
