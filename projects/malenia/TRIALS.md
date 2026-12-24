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

### MiniMax-H3 ref2va + Fun ControlNet Union 2.0, depth (local ComfyUI 0.49.3), 24 Dec 2026 - follows camera, look close to the sheets, one failed take

- Why this model: of the open weights checked on 24 Dec 2026 it is the one that takes a control video and up to 9 reference images together and makes 10 s in one pass, cuts included. Sources: model cards `MiniMaxAI/MiniMax-H3` and `alibaba-pai/MiniMax-H3-Fun-Controlnet-Union-2.0`, `docs.comfy.org/tutorials/video/minimax/`. Not used: LTX-2.5 and its Layout-To-Render and Ingredients LoRAs (gated download, not run); Wan 3 (no open weights).
- Licence: MiniMax H3 Community License excludes the EU, UK, South Korea and USA, and its section V.4 covers displaying outputs there, so check it before putting a clip on a public page.
- Models and precision: `minimax_h3_ref2va_pruned_int8_convrot`, `minimax_h3_fun_controlnet_union_2.0_pruned_int8_convrot`, `qwen3vl_32b_minimax_h3_int8_convrot`, `minimax_h3_video_vae_fp16`. int8_convrot is the build Comfy-Org recommends and it runs on the 24 GB card; no full-precision run was made to compare.
- Inputs: a 24 fps depth clip per blockout, `out/malenia/trials/minimax_h3/control_depth_{mannequin,oldstyle}_10s_24fps.mp4` (new render from the .blend files with `blend_depth.py`, fog and light shafts hidden, same cuts as the blockouts), and four images in `out/malenia/trials/minimax_h3/refs/`: hero front, hero back and boss front cropped from the Gemini sheets, and the Gemini arena. Earlier Wan takes had one image each, so this is the same source art but not the same number of images.
- Prompts: `ComfyUI/user/api_workflows/h3_prompts.json`, in H3's documented reference format, without timecodes. Runner: `run_h3.py` there.
- Settings: 243 frames at 24 fps, res_multistep/simple, shift 12 (default), no guidance, no LoRA, control strength 1.0, seed 2001.

| Take (`out/malenia/trials/minimax_h3/`) | Size, steps | Depth control | Run time | Peak VRAM (whole card) |
|---|---|---|---|---|
| `mannequin_draft_depth1.0_seed2001` | 864x480, 20 | all steps | 474 s | 21.6 GB |
| `mannequin_draft_depth_end0.4_seed2001` | 864x480, 20 | first 40 % | 418 s | 22.3 GB |
| `oldstyle_draft_depth1.0_seed2001` | 864x480, 20 | all steps | 472 s | 22.3 GB |
| `oldstyle_draft_depth_end0.4_seed2001` | 864x480, 20 | first 40 % | 451 s | not recorded |
| `mannequin_768p_30step_depth1.0_seed2001` (prompt `mannequin_v2`) | 1344x768, 30 | all steps | 2987 s | 22.1 GB |
| `mannequin_v3_draft_depth1.0_seed2001` (prompt `mannequin_v3`) | 864x480, 20 | all steps | 462 s | 21.3 GB |
| `mannequin_v4_draft_depth1.0_seed2001` (prompt `mannequin_v4`) | 864x480, 20 | all steps | 446 s | 22.2 GB |
| `mannequin_v4_768p_30step_depth1.0_seed2001` (prompt `mannequin_v4`) | 1344x768, 30 | all steps | 2720 s | 22.1 GB |
| `oldstyle_768p_30step_depth1.0_seed2001` (prompt `oldstyle_v2`) | 1344x768, 30 | all steps | 2950 s | 21.9 GB |

- User verdict: pending
- Seen in the frames (stills one second apart, motion not judged):
  - Mannequin drafts: gate walk, over-the-shoulder reveal and boss shot are staged as in the blockout. Cape, hair and fur are real shapes, nothing slab-like. Faults: hat turns tan in the reveal; the brim fills the frame as the camera passes it. With depth on for 40 % the hat tip, hair and staff are nearer the sheet, but the boss stands upright where the blockout has her crouched.
  - Box drafts: the boxes became full characters. Faults: the boss is already in frame during the leap; the arena image, including its Gemini star mark, is copied as the background of the two-shot (star seen with depth on all steps); the cut to the last shot comes about 1 s late.
  - Mannequin 768p: failed in the first shot. Two witches walk in, one from the front image and one from the back image, and the one on the blockout's mark faces away. Star mark visible in the reveal; hat drifts from tan to white. The boss shot is the best so far.
- Takeaway: with front and back views of one character attached, the prompt has to say she is alone and which side the camera sees; crop marks off every reference image.
- Correction, same day: in the blockout's gate walk (s01) she has her back to the camera and walks away into the fog gate (checked in `shots.py` and `s01.blend`). So in the failed mannequin 768p take the witch facing away was the right one, and the front-facing one was the intruder. The Wan s01 prompt of 23 Dec ("walks toward the camera") and the remark in the first Gemini entry that the blockout has her walking toward the camera have the same mistake.
- Later takes (stills one second apart, motion not judged):
  - `mannequin_v3` draft: one witch, but the prompt asked for her front, so she faces the wrong way.
  - `mannequin_v4` draft: prompt describes her from behind, hero front image dropped (hero back, boss front and arena cropped clear of the star mark remain). One witch from behind into the gate, reveal and crouched boss all staged as in the blockout. Fault: warm tint on the hat after the cut.
  - Box 768p: all five shots present with cuts on time, real characters, no star mark, nothing box-like. Fault: in the wide side view hero and boss swap marks, and the boss is in the air beside the hero during the leap.
  - Mannequin v4 768p: the take to compare with the box 768p one (same size, steps, seed and control). One witch from behind into the gate, the hat passing the camera, the reveal and the boss shot match the blockout's framing and cuts. Mantle, staff, helmet and cape are real shapes. Faults: at the start of the reveal her hat, hair and fur are orange-tan and drift to white over about 2 s; the cavern shows through the fog before the cut, where the blockout has plain fog; the boss stands a little more upright than the mannequin.
- Side by side with the blockout and the Wan Fun Control take: `out/malenia/trials/compare/{mannequin,oldstyle}_blockout_wanfun_h3.mp4`.

### Wan 2.2 VACE-Fun A14B, depth plus several reference images (local ComfyUI), 24 Dec 2026 - follows camera, bodies keep the blockout's shapes

- Models and precision: `wan2.2_fun_vace_{high,low}_noise_14B_fp8_scaled`, `umt5_xxl_fp8_e4m3fn_scaled`, `wan_2.1_vae`. fp8 because it runs on the 24 GB card; no full-precision run was made to compare.
- Settings: 832x480, 16 fps, 50 steps, CFG 5, shift 12 (the model card script's values), euler/simple, switch from high to low noise at sigma 0.875, no LoRA.
- Inputs: one depth clip per shot, and two or three reference images (hero back, boss front, arena, as the shot needs). ComfyUI's stock node takes one image, so a small local node stacks them: `ComfyUI/custom_nodes/vace_multi_ref.py`. Runner and jobs: `run_vace.py`, `make_vace_jobs.py`, `vace_jobs_main_*.json` in `ComfyUI/user/api_workflows/`. Prompts are those of the Fun Control takes, except s01, rewritten to show her from behind.
- Not a single 10 s pass: each shot is its own run, joined at the blockout's cuts.

| Take (`out/malenia/trials/wan22_vace_fun/`) | Steps | Frames | Run time | Peak VRAM (whole card) |
|---|---|---|---|---|
| `s02_480p_20step_seed1003` (test) | 20 | 65 | 508 s | 20.0 GB |
| `s01_480p_50step_seed1002` | 50 | 65 | 1150 s | 18.1 GB |
| `s02_480p_50step_seed1003` | 50 | 65 | 1246 s | 18.0 GB |
| `s03_480p_50step_seed1001` | 50 | 33 | 501 s | 21.9 GB |
| `s04_480p_50step_seed1004` (old box) | 50 | 33 | 570 s | 21.3 GB |
| `s05_480p_50step_seed1005` (old box) | 50 | 49 | 869 s | 20.3 GB |
| `s06_480p_50step_seed1006` (old box) | 50 | 33 | 576 s | 20.1 GB |

- Old box blockout: skipped at the user's request, so there is no 10 s VACE clip of it. s04-s06 had already finished when the request arrived; s07 was stopped partway and s08 was never queued.
- Joined mannequin clip: `mannequin_480p_50step_joined.mp4`. Four-way comparison: `out/malenia/trials/compare/mannequin_blockout_wanfun_vace_h3.mp4`.
- User verdict: pending
- Seen in the frames (stills half a second apart, motion not judged):
  - Mannequin: framing, poses and cuts match the blockout, the boss's crouch more closely than in the H3 take. The arena image is used and the boss reads well. Faults: the hero keeps the mannequin's thin waist and bare neck, with short dark hair instead of long; the fur sits at her waist in s01 and on her shoulders in s02; the hat brim is blue in s01 and white in s02; gold fog lies on the floor instead of filling the gate; the katana glows like a light tube in s02.
  - Old box shots: s05 still has a ball head and grey slabs behind the fighters, and an invented purple plant; s06 is the best of the three; s04 has a black block across the leg.
- Takeaway: several reference images give a better set and boss than one did, but depth on all steps still carries the blockout's body shapes through.

## Display upscale of the site's clips, 24 Dec 2026

Not a model run, and no part of the results above: the verdicts and notes are about the raw clips, which are untouched.

- What: every generated clip on the docs site and in the Studio example, upscaled for display. Gemini 1280x720 to 1920x1080, Wan 832x480 to 1872x1080.
- Tool: SeedVR2 7B (`seedvr2_7b_int8_convrot`, VAE `seedvr2_ema_vae_fp16`, from `Comfy-Org/SeedVR2`, Apache-2.0) with the nodes built into ComfyUI 0.49.3, local.
- Settings, the same for all: lanczos resize to the target size first, 1 step, CFG 1, euler/simple, denoise 1, seed 0, colour correction `lab`, 29 frames per chunk with an overlap of 2 (21 frames for the home page hero). Clips with cuts were split at the cuts.
- Home page hero only: played at about half speed, forwards and back, at 60 fps. The in-between frames of the reskin are interpolated with RIFE 4.26 at the midpoint and scaled linearly in time, on the CPU. Those of the blockout are rendered.
- Blockouts are not upscaled. They were rendered again at 1920x1080: `python run.py animatic --project malenia --width 1920 --height 1080 --out out/malenia/hd`.
- Outputs: `out/malenia/trials/upscaled_1080p/`.
- Seen at 100 percent: much sharper than a plain resize, and closest to the source of the three SeedVR2 builds tried (3B, the older 3B, 7B). It also makes the woven texture and speckle in the Wan clips more visible, on the face in s01 too.
