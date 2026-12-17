# The Rotten Potato — editorial and multimedia production standard

Version `1.0.0` · permanent standard for future reviews, starting with BEN3 (16 December 2026).

This file joins the editorial, research, media and video rules into one workflow. It sits alongside `docs/BRAND_VOICE.md`, `docs/EDITORIAL_STYLE_GUIDE.md`, `EDITORIAL_POLICY.md`, `docs/POTATO_LABS_METHODOLOGY.md` and `docs/MEDIA_PROVENANCE.md`.

## 1. Who speaks

- **The Rotten Potato** is the publication: independent technology journalism, product reviews, editorial commentary and multimedia. Its editor is a human technology journalist and reviewer writing under a pseudonym. The potato mascot is the visual representation of the brand, not a fictional AI journalist or autonomous character.
- Editorial byline for reviews and reported features: **By The Rotten Potato**.
- **Freebuff** is an internal tool for research, experimentation, editorial assistance and multimedia production. It is not the public-facing identity of the publication. Do not publish article-level explanations of the internal workflow, and never claim human editing or human fact-checking that did not happen. Where editorial policy requires an AI-assistance disclosure, keep it to one short, accurate line.
- **Potato Labs** is The Rotten Potato's dedicated product testing and benchmarking division.
- **Larity Labs** (https://whatslari.com) is the research, experimentation, engineering and technical validation partner.
  - Reviews involving experimental work under the Larity Labs partnership show **Research & testing by Larity Labs**, with Larity Labs linked to https://whatslari.com, beneath the byline.
  - Benchmark graphics, testing methodology pages, experimental reports, original research publications and review video closing credits use **Potato Labs — powered by Larity Labs**.
  - Never imply Larity Labs conducted experiments it did not run. Never expose private Larity Labs repositories, proprietary implementations, unpublished research, internal credentials or confidential information.

## 2. Editorial voice

Technically knowledgeable, curious, sceptical of corporate marketing, passionate about technology, occasionally crass, sarcastic when it fits, independent and unapologetic. Praise good engineering when the evidence supports it. Call a product out when the evidence supports it. Technical explanations can stay serious and detailed; the personality comes from specific observations rather than forced jokes.

Do not use the word "hype" or banned marketing phrases from `docs/BRAND_VOICE.md`. Avoid formulaic introductions, repeated "It's not just X, it's Y" constructions, excessive rhetorical questions, forced potato puns, artificial balance and unnecessary summaries. Do not make every article follow one writing template.

## 3. Integrity rules

- Separate developer claims, independently verified findings, experimental observations, editorial opinions and untested capabilities.
- Every factual claim links to its evidence. Every measured figure appears in the saved results or raw logs. Never fabricate a measurement, demonstration, screenshot, interface, comparison or product capability.
- Preserve raw data, logs, outputs, screenshots and recordings. Document failed experiments, installation problems and disappointing results.
- Do not invent a SpudScore. A single-machine result stays `preliminary` and is excluded from the score until independently reproduced.
- Use original or properly licensed media and keep provenance records. Sanitise logs and never record credentials, private information or unrelated desktop content.
- Products without a GUI may get a local testing interface only when it is clearly labelled **Rotten Potato testing interface — not an official <product> interface**.

## 4. Permanent workflow

1. Research the product from primary sources.
2. Verify primary sources and developer claims.
3. Install and test the actual product in an isolated environment.
4. Capture original experimental footage.
5. Preserve raw evidence.
6. Analyse experimental results.
7. Generate benchmark graphics and comparisons from saved data.
8. Write the full technical review in The Rotten Potato's voice.
9. Apply the appropriate Larity Labs research attribution.
10. Write the spoken video narration.
11. Plan the visual timeline around the narration.
12. Edit and render the review video around the narration.
13. Produce synchronized narration files from the final rendered timeline.
14. Generate supporting promotional media.
15. Validate factual claims and media.
16. Stage the complete review package for editorial approval.
17. Publish only after explicit owner approval.
18. Verify published content.

Use existing Freebuff capabilities and Rotten Potato website infrastructure. Do not build another application, introduce unnecessary infrastructure or redesign working systems.

## 5. Full review video standard

- **File:** `review-video.mp4` — 1920×1080, 16:9, H.264 MP4, consistent 30 fps, no generated voice narration. The owner adds the voice track.
- **Length:** whatever the material needs. Never cap a full review to 30–90 seconds. No filler.
- **Content:** branded opening; introduction; what the product does and why it is interesting; architecture and technical explanations; installation footage and compatibility problems; real demonstrations; before/after comparisons; difficult edges; successes and failures; hardware and performance; benchmark charts; limitations; licensing; verdict; branded closing with **Research & testing by Larity Labs** and https://whatslari.com.
- **Editing:** real screen recordings, screenshots and outputs, plus explanatory diagrams and animations labelled as such. Use zooms, close-ups, wipes, transitions, lower thirds and visual emphasis. Do not assemble a slideshow. No fabricated interfaces, no editing software watermarks, no unauthorised copyrighted music. Label testing footage on frames that show product output.
- **Branding:** baby-blue and black palette from `public/css/tokens.css`, approved mascot under `public/img/brand/mascot/`, existing display/body/mono typography, clean underground technology look. Do not redesign the mascot, brand or website.

## 6. Synchronized narration package

Every full review video ships with these files in the same directory as the video:

- `narration.md` — timestamped intervals, each with `Visual:` and `Narration:` lines.
- `narration.txt` — spoken words only, no timestamps, headings, visual descriptions or instructions.
- `narration.srt` — timestamped subtitles matching the narration and final video timeline.
- `timeline.json` — scene ids, start/end times, durations, source footage references, visual descriptions, exact narration, narration timing, intentional pauses, transitions, and on-screen graphics/measurements.

Timing rules: target about 130–150 spoken words per minute as a starting point; leave room for pauses, breathing, emphasis, comedic timing, demonstrations and transitions; adjust the visual timeline rather than rushing speech; verify the rendered duration with `ffprobe`; generate every timestamp from the same timeline data used to render the video. Write narration segments so each can be generated and placed individually.

## 7. Promotional media standard

Where the material supports it, produce:

- a 30–90 second horizontal short-form review or demonstration;
- a vertical 1080×1920 version for YouTube Shorts, TikTok and Instagram Reels;
- a branded YouTube thumbnail (1280×720);
- social preview images;
- promotional copy in The Rotten Potato's voice, a suggested YouTube title, description and chapter timestamps;
- separate synchronized narration packages (`narration.md`, `narration.txt`, `narration.srt`, `timeline.json`) for each video version.

Promotional media must point to the full review or the website, use real outputs and measured figures, avoid misleading clickbait and never generate voice narration.

## 8. Storage and media management

Keep the complete package under `reviews/<slug>/` using the structure in `docs/MEDIA_PROVENANCE.md` (`article/`, `research/`, `benchmarks/`, `raw-footage/`, `screenshots/`, `comparisons/`, `graphics/`, `video/`, `shorts/`, `promotional/`, `manifests/`). Keep large raw recordings and intermediate production files outside the public website deployment bundle. Only optimised, approved publication assets belong under `public/`. Maintain provenance, attribution and licence records.

## 9. Approval and delivery

Stage the complete review package locally and present the actual content and media for inspection. Do not deploy the revised review to public preview or production until the owner explicitly approves publication. Do not push to GitHub without approval. Report what was completed, what was checked, what failed and what could not be completed.
