# BEN3 on CPU — review video narration script

**Runtime:** about 6 minutes at a measured 145 words per minute.
**Format:** 1920×1080, 30 fps. Shot list and brand rules: see `editing-instructions.md`.
**Numbers:** every figure is from the Potato Labs run on 16 December 2026. Raw logs are in `data/labs/results/raw/ben3-cybergeek-l1-2026-12-16/`. Replace nothing with an estimate.

---

## Scene 1 — Cold open (0:00–0:22)

**Visual:** Ink background. Baby-blue rule at top. Title card "BEN3 ON CPU / MEASURED, NOT PROMISED" in Archivo italic black. The mascot, arms crossed, on the right. Hold on the README quote as a lower third.

**On-screen text:**
> "high-quality foreground segmentation, fine-detail preservation, and efficient image and video processing" — Prama LLC, BEN3 README

**VO:**
A small company called Prama released an open background remover in December 2026, and the README promises high quality, fine detail and efficient processing. BEN3 stands for Background Erase Network. It runs on your own computer, with no account and no upload. The pitch sounds good. The question is what happens when you give it real photographs on a real CPU.

---

## Scene 2 — The test bench (0:22–0:55)

**Visual:** Bench card, lines appearing one by one (reuse `make_demo_video.py` bench scene style). Cut to a screen recording of the venv and the `pip install` output.

**On-screen text:** CyberGeek Nano L1 · Ryzen 7 5700U · 32 GB RAM · no NVIDIA GPU · Windows 11 Pro · Python 3.12 · PyTorch 2.15 CPU · ONNX Runtime 1.32

**VO:**
One machine: a CyberGeek Nano L1 with an eight-core Ryzen 7 5700U, 32 gigabytes of RAM and integrated graphics. No NVIDIA GPU. Windows 11, Python 3.12, PyTorch 2.15 on CPU, and ONNX Runtime 1.32. The test set is thirteen licensed photographs, six original synthetic images with known masks, and two original clips. The photos are real people, hair, fur, products, glass and crowded rooms. The synthetic images exist so there is a ground truth to score against.

---

## Scene 3 — Installation (0:55–1:40)

**Visual:** Terminal screen recording of the crash traceback. Highlight the line `AttributeError: 'DINOv3ViTModel' object has no attribute 'rope_embeddings'`. Then a card: "transformers 5.27.1 → crash / transformers 4.57.6 → works / ONNX backend → works on both".

**On-screen text:** pip resolves transformers 5.27.1 → PyTorch backend crashes. Pin 4.57.6 → fixed. ONNX backend → unaffected.

**VO:**
Installation is a clone and a pip install. It finished, and then the first PyTorch inference crashed: the DINOv3 vision model has no attribute rope embeddings. pip had installed transformers 5.27.1 because the package only sets a minimum version. Pinning transformers to 4.57.6 fixed the PyTorch backend. The ONNX backend never had the problem. So the install works, but only if you know which pin to add, and the README does not tell you. The environment takes 1.2 gigabytes, and the two weight files take another 855 megabytes. There is no graphical interface. It is a Python package and a small command-line tool.

---

## Scene 4 — Speed (1:40–2:30)

**Visual:** `charts/ben3-cpu-benchmarks-2026.png`. Zoom to the time-per-image panel, then the input-size panel.

**On-screen text:** PyTorch 14.80 s · ONNX 11.51 s · batch of four 11.80 s per image · 512 px 2.73 s · 768 px 6.31 s

**VO:**
Here is the bill. On a standard product photo, resized to 1024 pixels, PyTorch took a median of 14.8 seconds per image. ONNX Runtime took 11.5 seconds. That is 22 percent faster, and the masks are pixel-identical on all nineteen test images. Loading the model took 1.6 seconds in PyTorch and 12.3 seconds in ONNX. A batch of four brought PyTorch down to 11.8 seconds per image, a real saving of about a fifth. Dropping the input to 768 pixels cuts the time to about six seconds; 512 pixels takes under three. Nothing here is fast, but the numbers are consistent and the ONNX path is free.

---

## Scene 5 — Memory and storage (2:30–2:50)

**Visual:** Memory panel of the chart. Cut to Task Manager or the raw JSON lines.

**On-screen text:** Peak working set: 2.464 GB PyTorch · 2.840 GB ONNX · offline run peaked at 2.454 GB

**VO:**
Peak memory for a still image is 2.464 gigabytes on PyTorch and 2.840 on ONNX. An offline run peaked at 2.45 gigabytes. With 1.2 gigabytes of environment and 855 megabytes of weights, a laptop with 8 gigabytes can run it, as long as nothing else is open.

---

## Scene 6 — What it gets right (2:50–3:50)

**Visual:** Before/after wipes from `comparisons/`: `product-deodorant`, `product-perfume`, `reflective-teapot`, `failure-white-cat`, `hair-red`, then `closeups/hair-red-closeup.jpg` and `closeups/synthetic-fur-closeup.jpg`.

**On-screen text:** Five cans found · perfume clean · teapot clean · white cat found · hair mostly kept · synthetic strands 0.796 IoU

**VO:**
When there is an obvious subject, BEN3 is good. It found all five deodorant cans, the three perfume bottles and the metal teapot, reflections included. It found a white cat asleep on a pale floor, which is not a given. On the portrait it kept the curls and the tiara, though some curls on the right are clipped and the edge is ragged. On the synthetic shape tests it scored 0.99 similarity on white-on-white, multiple objects, a tiny dot and dark-on-dark. Fine strands are the weak spot: silhouette similarity 0.796 on the synthetic fur, with most strands kept and some tips lost.

---

## Scene 7 — What it gets wrong (3:50–4:45)

**Visual:** `comparisons/transparent-wineglass`, `closeups/transparent-wineglass-closeup.jpg`, `comparisons/fur-cat`, `comparisons/complex-market`, `comparisons/complex-desk`, `comparisons/fur-cat-closeup`, `comparisons/synthetic-glass`. Mascot thumbs-down at the end of the scene.

**On-screen text:** Glass filled solid: alpha 0.99 vs 0.40 ground truth · full-frame cat: mask 99.7% white · fur close-up: 117 fragments · market: two people found

**VO:**
The failures share one assumption: there is a subject and there is a background. The wine glasses are kept as one opaque blob, magenta cloth included. On the synthetic glass, the outline is nearly perfect at 0.993, and the inside is filled solid: mean alpha 0.99 against a true 0.40. If the background shows through glass, BEN3 bakes it in. A cat portrait that fills the frame returns an all-white mask, 99.7 percent coverage, because the model cannot find a background. A close-up of fur breaks into 117 scattered fragments. A busy market comes back with two people selected and the crowd gone. Useful for a product on a plain table; not useful for a photo where the subject is the scene.

---

## Scene 8 — Video and offline (4:45–5:25)

**Visual:** Play `video/synthetic-transparent.webm` or `video/synthetic-solid.mp4` (silent, 2× speed if the edit needs it), with a note that this is real output. Cut to the offline log line `"network_blocked": true, "success": true`.

**On-screen text:** 36 frames, 640×360, batch 4: 377 s = 0.10 fps · peak working set during video 5.75 GB · offline inference: success

**VO:**
Video exists too. Batch size four, 640 by 360, 36 frames took 377 seconds, which is 0.10 frames per second. Peak memory during video reached 5.75 gigabytes. That is a single run on a short clip, so treat it as a sketch, not a benchmark. Offline, it delivered: with network sockets blocked, PyTorch loaded in 1.7 seconds and segmented the image in 12.3 seconds. Local processing is the real feature here.

---

## Scene 9 — Licence and data (5:25–5:55)

**Visual:** Split screen of the README licence line and the DINOv3 licence page. Key words highlighted: "MIT", "subject to applicable third-party licensing terms", "include the full DINOv3 encoder state".

**On-screen text:** MIT + DINOv3 licence (non-transferable; licence copy on redistribution; trade-control limits) · 38,000 proprietary training images, not released · fusion network not included

**VO:**
Read the licence twice. The code and released generator are MIT, subject to third-party terms. The weights include the full DINOv3 encoder state, and Meta's DINOv3 licence is not MIT: redistribution needs the licence attached, and it carries trade-control restrictions. Commercial use is allowed, but "MIT" is only half the story. The training set is about 38,000 proprietary images that are not released. The fusion network that refines boundaries is not in the download either. This is an open-weight generator, not an open model.

---

## Scene 10 — Verdict (5:55–6:25)

**Visual:** Verdict card with mascot; the four receipts: 14.80 s / 11.51 s / 2.45 GB / identical masks. End card: "Full review, raw data, media: The Rotten Potato" and the disclosure line.

**On-screen text:** Sharp silhouette. Blunt edges. Local by construction. Not a SpudScore yet. Preliminary: one machine, 16 December 2026.

**VO:**
BEN3 is a real local cutout tool. It runs offline, returns clean silhouettes of obvious subjects, and asks 12 to 15 seconds per photo on a laptop CPU. For batch catalogue work, that is usable, and the ONNX backend is the free speedup. For glass, transparency, full-frame subjects and crowds, it will confidently give you the wrong mask. This is one machine and one session, so these lab results are preliminary and they do not make a SpudScore yet. The logs are public. Bring a second machine and see if they hold. The full review and every test image are at The Rotten Potato. Your favorite tech company's least fav.

---

## Pronunciation notes
- **BEN3:** "B-E-N-three" (never "ben-three" as one word).
- **ONNX:** "oh-en-en-ex".
- **DINOv3:** "dye-no-vee-three".
- **IoU:** "eye-oh-you", or "overlap score" for a general audience.
- **Prama:** "PRAH-mah".
- **Ryzen:** "RYE-zen".
