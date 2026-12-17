# BEN3 review video — editing instructions

This package is production-ready. The short demo (`ben3-demo.mp4`) is finished. The longer review video needs a voice-over recorded from `narration-script.md` and the edit described below.

## Deliverables in this folder

| File | What it is |
| --- | --- |
| `ben3-demo.mp4` | 1280×720, 30 fps, ~45 s, captioned, silent except a quiet original two-tone ambient bed. Built entirely from measured results and real outputs. |
| `ben3-demo-poster.jpg` | Poster frame for the demo. |
| `narration-script.md` | 10-scene script for the ~6-minute review video with VO, on-screen text and timecodes. |
| `editing-instructions.md` | This file. |
| `footage-manifest.json` | Every asset with path and what it shows. |
| `synthetic-solid.mp4` | Real BEN3 video output: synthetic clip on baby blue. |
| `photo-solid.mp4` | Real BEN3 video output: photo pan on baby blue. |
| `synthetic-transparent.webm` | Real BEN3 video output: alpha-channel WebM (check browser support). |

## Brand rules

- **Palette:** ink `#111214`, raised `#17191C`, panel `#1C2024`, line `#2B3137`, paper `#F2F2EF`, dim `#D7D9D6`, muted `#9AA5AD`, baby blue `#91C9E8`, bright blue `#B5DCF1`, deep blue `#4D7F9C`, spud gold `#B99A66`.
- **Type:** Archivo Black Italic for headlines (uppercase, tight leading); JetBrains Mono for kickers, labels and numbers; Inter for body and captions. All three are self-hosted in `public/fonts/`.
- **Mascot:** `public/img/brand/mascot/mascot-arms-crossed.png` for title and verdict cards; `mascot-thumbs-down.png` for failure and verdict beats. Never stretch, recolour or place on busy footage without a dark panel behind it.
- **Layout:** 8 px baby-blue rule across the top of every full-screen card; kicker top-left; attribution bottom-left; disclosure bottom-right.
- **Disclosure line (must stay on any frame showing BEN3 output):** `ROTTEN POTATO TESTING FOOTAGE · NOT AN OFFICIAL BEN3 INTERFACE`.

## Longer review video: format and timeline

- 1920×1080, 30 fps, H.264 video (`-crf 18`, `-preset slow`), AAC audio 48 kHz stereo 192 kbps.
- Scene cards and captions: recreate the demo's cards at 1080p, or upscale the 720p cards with a 1.5× transform and re-set the type.
- Each scene's exact duration and timecodes are in `narration-script.md`. Total target 6:00–6:30.
- **Capture list for live-action inserts (record at 1920×1080, 30 fps):**
  1. Terminal: fresh venv, `pip install -e .`, `pip freeze` showing transformers 4.57.6.
  2. Terminal: PyTorch crash traceback (`rope_embeddings`) and the pinned rerun that succeeds.
  3. Terminal: `run_bench.py single-pytorch` and `single-onnx` output.
  4. The local testing interface scrolling (`testing-interface.html`) as a screen recording.
  5. Offline run log showing `network_blocked: true`.
- **Before/after beats:** use the comparison JPEGs at 2× scale, or the original and output PNGs over a baby-blue `#91C9E8` background. Do not invent a result for a clip that was not captured; if a beat needs footage that does not exist, cut the beat.
- **Charts:** use `charts/ben3-cpu-benchmarks-2026.png` and `charts/ben3-synthetic-quality-2026.png`. The SVG version of the speed chart is `public/img/editorial/charts/ben3-cpu-benchmarks-2026.svg` and can be animated in the browser if needed.
- **Audio:** narration at −16 LUFS, music bed at −30 LUFS or lower. The demo's bed is two sine tones generated locally (110 Hz and 165 Hz); either reuse that with fades or leave the review silent under VO.
- **Captions:** burned-in English captions for on-screen numbers; an SRT derived from the narration script is optional. Use the same caption box as the demo (panel `#1C2024`, 2 px line `#2B3137`).
- **Running order:** follow the ten scenes in `narration-script.md`. Keep the disclosure line visible on every frame that contains BEN3 output.

## Export and upload

```bash
ffmpeg -i review-master.mp4 -c:v libx264 -crf 18 -preset slow -pix_fmt yuv420p \
  -c:a aac -b:a 192k -ar 48000 -movflags +faststart ben3-review.mp4
```

Upload the finished file to the Rotten Potato media host and add its URL to the article with an editor's note. Do not replace the published demo file.

## Facts that must match the published review

- PyTorch median: 14.801 s (runs 14.403, 14.801, 14.871). ONNX Runtime median: 11.510 s (runs 11.918, 11.253, 11.510).
- Batch of 4: PyTorch 47.209 s total (11.802 s/image); ONNX Runtime 46.172 s (11.543 s/image).
- Input 512: 2.733 s (photo) / 2.847 s (synthetic fur). Input 768: 6.308 s / 6.061 s.
- Model load: PyTorch 1.607 s (warm disk), ONNX Runtime 12.348 s.
- Backend agreement: mean absolute mask difference 0.0000, minimum IoU 1.0000 over 19 images.
- Offline PyTorch: load 1.705 s, inference 12.289 s, peak working set 2.454 GB, peak pagefile 3.903 GB.
- Synthetic silhouette IoU: fur 0.7955, glass 0.9927 (mean alpha 0.9931 vs GT 0.3987), low contrast 0.9977, multi 0.9913, tiny 0.9878, white on white 0.9935.
- Failures: fur-cat coverage 0.9967 and border alpha 1.0; fur-cat-closeup coverage 0.0199 with 117 components; complex-market coverage 0.1219 with 2 components.
- Video: 36-frame 640×360 synthetic clip and 16-frame 640×360 photo pan, batch 4, single run each. See `footage-manifest.json` for the final timings.
- Licence: README says MIT "subject to applicable third-party licensing terms"; weights include the full DINOv3 encoder state; training data is ~38,000 proprietary images and is not released; fusion network is not included.
