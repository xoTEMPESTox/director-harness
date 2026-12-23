# Model trials

What was tried for each stage, with the verdict. Outputs are in `out/` and `assets/` (git-ignored).

## Look sheets

| Model | Result | Notes |
|---|---|---|
| Qwen-Image-Edit-2511 (local ComfyUI 0.49.3, fp8, 40 steps, CFG 4, euler/simple, shift 3.1, no LoRA) | Rejected after 4 rounds | Redraws designs instead of restyling them (helmet, arms change), plastic figurine look. Prompts: `ComfyUI/user/api_workflows/sheet_jobs_v3.json`, `sheet_jobs_v4_accent.json`. |
| Hue remap script (no model) | Rejected | Exact design, but reads as a flat purple tint ("too literal"). |
| Gemini image (Gemini UI, source image + prompt) | **Accepted** | `assets/sheets/gemini/`. Dark metal sci-fi with purple accents; helmet and prosthetics stay recognisable. Phase 2 keeps red hair on purpose. |

## Video reskin

### Gemini video (Gemini UI), 23 Dec 2026 — failed

- Inputs given: `out/malenia/handoff/blockout_first8s.mp4`, the hero, boss phase 1 and arena sheets, and the "video is a proxy" prompt from the handoff The UI accepted both the video and the images (confirmed by the user).
- Output: `out/malenia/trials/gemini/gemini_first8s.mp4`, 1280x720, 24 fps, 10 s.
- User verdict: "generated slop". Followed the character sheets and references somewhat, but "did not follow camera vision" (the blockout's camera angles and staging); overall looked like generic AI video.
- Seen in the frames: hero is shown from behind walking into the gate (blockout has her walking toward the camera), a light-burst transition was invented, the over-shoulder reveal roughly matches the blockout, designs are close to the sheets.

### Gemini video (Gemini UI), old box-figure blockout, 23 Dec 2026 — failed

- Inputs given: `out/malenia/handoff/oldstyle_blockout_10s.mp4` (first-pass box figures: foot close-up, leap slash, evade, arm clank, start of dash parry), the same three sheets, and a shot-by-shot prompt mapping blue box = hero, pink box = boss.
- Output: `out/malenia/trials/gemini/gemini_oldstyle_10s.mp4`, 1280x720, 24 fps, 10 s.
- User verdict: "another absolute low quality trash video". Good at following the reference art, really bad at everything else, including following the camera and vision of the blockout video.
- Seen in the frames (stills only, motion not judged): designs match the sheets well; shot order loosely follows the previs (foot close-up with the boss far away, wide two-shot, boss close-up, clash), but framing, staging and action differ, and impact flares were invented.
- Takeaway across both Gemini runs: reference images are respected, the blockout video is treated as loose inspiration whether it is the mannequin or the box version.

### Wan 2.2 Fun Control 14B (local ComfyUI), 23 Dec 2026 — follows camera, look is poor

- Outputs: `out/malenia/trials/wan22_fun_control/` (each take has a `_side_by_side.mp4`, blockout left).
- Inputs: one reference image per take (single-view crop of a Gemini sheet) AND a depth control clip rendered from the take's .blend (`ComfyUI/user/api_workflows/blend_depth.py`). 832x480, 16 fps, 49-81 frames.
- Models: `wan2.2_fun_control_{high,low}_noise_14B_fp8_scaled`, `umt5_xxl_fp8_e4m3fn_scaled`, `wan_2.1_vae`; 4-step runs add the lightx2v 4-step LoRAs (CFG 1); 20-step runs use CFG 3.5. Shift 8, euler/simple. Prompts: `ComfyUI/user/api_workflows/wan_prompts.json`.

| Run | Motion guide | Camera / motion | Look |
|---|---|---|---|
| `s03_4step`, `s03_20step` (boss standing) | mannequin depth | Followed almost exactly | Medium. Knight reads; cape is a rigid slab copied from the blockout; background copied from the reference photo, cavern prompt ignored. 20 steps only slightly better than 4. |
| `s01_4step` (gate walk) | mannequin depth | Followed exactly | Poor. Looks like a textured blockout: flat walls, plain doorway, simple white dress, no fur mantle. |
| `s02_4step` (reveal) | mannequin depth | Followed | Poor. Flat cone hat, empty grey hall, boss tiny. |
| `oldstyle_s08_20step` (dash parry) | box-figure depth | Followed | Bad. Hero rendered literally as a white box with a ball head; boss passable. |
| `nocontrol_s03_20step` | none | Not followed (static wide shot from the reference) | Best character by far; katana smears near the end. |

- Old box blockout, full 10 s (`wan_oldstyle_10s.mp4`; takes s04-s07 at 4 steps, seeds 1004-1007, plus 1.5 s of s08): camera and motion followed, but the boxes are rendered as boxes (slab legs, a quilted box torso with a face on top, a white box with a ball head). Worse than the mannequin version.
- All four 10 s clips side by side: `out/malenia/trials/compare/` (0 = blockouts, 1-2 = Gemini, 3-4 = Wan).
- User verdict on the joined mannequin takes (`wan_full_s01_s02_s03.mp4`): "this is literal trash, what am I even seeing".
- Takeaway: depth control is obeyed so literally that the result inherits the blockout's shapes, so blockout detail matters a lot here (mannequin beats boxes), and one reference image dominates the background. Opposite failure to Gemini, which follows the look but not the camera.
