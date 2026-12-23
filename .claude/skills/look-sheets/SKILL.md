---
name: look-sheets
description: Creates and registers the look references a video model reskins from, meaning character sheets and environment images, plus the single-view crops cut from them. Use it when the user wants to design or restyle a character, make a character sheet, set the look of an arena, add reference images to a project, or when a handoff attaches the wrong view or a crop with extra figures in it.
---

# Look sheets

The blockout carries no look at all, so everything the model knows about costume, face and materials comes from these
images and their descriptions. No sheet is used in a video until the user has accepted it.

**Reads:** source images (`assets/refs/`), the look notes in `projects/<p>/BRIEF.md`, earlier attempts in `TRIALS.md`.
**Writes:** `characters` and `environments` in `projects/<p>/reskin.json`. Images go in `assets/sheets/<set>/`
(git-ignored). Studio uploads land in `out/<p>/assets/` and are added to `reskin.json` without a view or a crop: add both.

## Make the sheet

1. Write one image prompt per character or place. State what stays (silhouette, helmet, weapon, hair) and what changes
   (materials, accent colour), in positive terms. Ask for front, side and back on a plain background.
2. The user runs it in their image tool with the source image attached, or the model-operator agent runs a local model.
   Ask before anything that costs money or credits.
3. Open the result beside its source image. Is it recognisably the same design, with the same parts on the same side?
   Say what drifted. Then the user accepts or rejects it, and the verdict goes in `TRIALS.md` (skill `trial-log`).

What has been tried: Gemini image with the source image attached was accepted. A local Qwen-Image-Edit-2511 redrew the
designs instead of restyling them, through four rounds. A hue remap kept the design but read as a flat tint.

## Register single views

A sheet with three views invites the model to draw three people, so each image entry points at one view:

```json
"hero": {
  "name": "The hero",
  "blockout": "the figure in the large pointed hat",
  "description": "a woman in a huge white pointed witch hat, a white robe with faint glowing blue veins ...",
  "images": [
    {"path": "assets/sheets/gemini/hero_sheet.png", "view": "seen from behind", "crop": [739, 0, 235, 680]}
  ]
}
```

- `crop` is `[x, y, width, height]` in pixels of the sheet, one figure and nothing of its neighbours. Leave it out to use
  the whole image.
- `view` is free text and has to match the view a shot asks for in `shots.<id>.cast`. Without a match the first image is
  used. Register at least the front and the back.
- `blockout` says how to recognise the character in the grey render, by shape: hat, helm, wings.
- `description` says what is there. It has to agree with the image, down to which hand holds what.

## Check

Build a package for a rendered shot that shows the character, and open the images it cut:

```bash
python run.py handoff --project <p> --shots <id> --model seedance
```

They are `out/<p>/handoff/seedance_<id>/2_image1_<character>.png` and onward. Each should show one figure, whole, in the
view its shot needs, with no slice of the next view. A line starting `NOTE reference image missing` means the path is
wrong or the file is not on this machine. Report which crops you opened and what is in them.
