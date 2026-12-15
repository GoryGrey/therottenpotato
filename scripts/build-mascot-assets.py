#!/usr/bin/env python3
"""Build the permanent mascot asset library from the owner-supplied artwork.

The five files in `.cloud-attachments/` are the approved character. They are
copied byte-for-byte into `public/img/brand/mascot/source/` and never edited.
Every other file in that folder is a derivative: trimmed, never stretched,
never recoloured, alpha preserved.

Usage:
    python3 scripts/build-mascot-assets.py

Requires Pillow (pip install Pillow). The derivatives are committed, so this
only has to run when new artwork arrives.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "img" / "brand" / "mascot"
SOURCE = OUT / "source"

# File name in .cloud-attachments -> permanent pose name.
# The mapping is by content, checked by eye against the supplied previews.
POSES = [
    {
        "source": "787e46764170df8368ace657693dfadbfc5ff511a7a34c1bdb20cec8de6a3f0a.webp",
        "slug": "thumbs-down",
        "alt": "The Rotten Potato mascot, a grumpy potato in baby-blue headphones and a dark hoodie, giving a thumbs down.",
        "use": "Verdicts for products that tested badly, error states, 'no' editorial illustrations.",
    },
    {
        "source": "e117e2f6de0dc06400a62d35a60c57491f1b975d4cb1dd57b5be53c452491241.webp",
        "slug": "close-up",
        "alt": "Close-up of the Rotten Potato mascot, unimpressed, in baby-blue headphones and a dark hoodie.",
        "use": "Unrated and insufficient-evidence states, small editorial accents, newsletter headers.",
    },
    {
        "source": "82e2072472751a437c707512f3cec79d53d49b15c247a0371a1a3840a5d9c59d.webp",
        "slug": "arms-crossed",
        "alt": "The Rotten Potato mascot standing with arms crossed, wearing baby-blue headphones and a dark hoodie.",
        "use": "Default editorial pose, community band, empty states, price-watch promotions.",
    },
    {
        "source": "5656c281ffb2aa19e0b6bc5b05969f1488b1a77fbf97b585cdca598385d30545.webp",
        "slug": "hood-up",
        "alt": "The Rotten Potato mascot with the hood up and arms crossed, wearing baby-blue headphones.",
        "use": "Homepage hero, investigations, Deep Fried, campaign artwork.",
    },
    {
        "source": "751c28077ada3019c7d01b9f63dae40534e853f01b13566e55e037ffea7bb087.webp",
        "slug": "standing",
        "alt": "The Rotten Potato mascot standing at three-quarter angle with arms crossed.",
        "use": "Product page side art, about page, press and social crops.",
    },
]

WIDTHS = [1000, 640, 480]
PNG_WIDTH = 900
TRIM_ALPHA = 8  # ignore near-transparent edge pixels when trimming


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    SOURCE.mkdir(parents=True, exist_ok=True)
    attachments = ROOT / ".cloud-attachments"
    manifest: list[dict] = []
    failures: list[str] = []

    for pose in POSES:
        src = attachments / pose["source"]
        if not src.exists():
            failures.append(f"missing source {src.name}")
            continue

        original = Image.open(src)
        original.load()
        if original.mode != "RGBA":
            failures.append(f"{src.name}: mode {original.mode}; expected RGBA with real alpha")
            continue

        alpha = original.getchannel("A")
        low, high = alpha.getextrema()
        transparent = alpha.histogram()[0]
        share = transparent / (original.width * original.height)
        if low > 0 or share < 0.05:
            failures.append(
                f"{src.name}: alpha looks baked (min {low}, transparent {share:.1%}); refusing to treat as cutout"
            )
            continue

        # Preserve the supplied file exactly.
        keep = SOURCE / f"mascot-{pose['slug']}-{original.width}x{original.height}.webp"
        if not keep.exists():
            keep.write_bytes(src.read_bytes())

        # Trim transparent margin, then resize with Lanczos. Never upscale.
        bbox = alpha.point(lambda value: 255 if value > TRIM_ALPHA else 0).getbbox()
        if bbox is None:
            failures.append(f"{src.name}: no visible pixels")
            continue
        trimmed = original.crop(bbox)
        pad = 8
        canvas = Image.new("RGBA", (trimmed.width + pad * 2, trimmed.height + pad * 2), (0, 0, 0, 0))
        canvas.alpha_composite(trimmed, (pad, pad))

        variants = []
        for width in WIDTHS:
            if width > canvas.width:
                continue
            height = round(canvas.height * width / canvas.width)
            out = canvas.resize((width, height), Image.LANCZOS)
            target = OUT / f"mascot-{pose['slug']}-{width}.webp"
            out.save(target, "WEBP", quality=88, method=6)
            variants.append(
                {
                    "path": str(target.relative_to(ROOT)).replace("\\", "/"),
                    "width": width,
                    "height": height,
                    "bytes": target.stat().st_size,
                }
            )

        if PNG_WIDTH <= canvas.width:
            height = round(canvas.height * PNG_WIDTH / canvas.width)
            png = canvas.resize((PNG_WIDTH, height), Image.LANCZOS)
        else:
            png = canvas
        png_target = OUT / f"mascot-{pose['slug']}.png"
        png.save(png_target, "PNG", optimize=True)

        manifest.append(
            {
                "slug": pose["slug"],
                "alt": pose["alt"],
                "use": pose["use"],
                "source": {
                    "path": str(keep.relative_to(ROOT)).replace("\\", "/"),
                    "original_name": src.name,
                    "width": original.width,
                    "height": original.height,
                    "bytes": keep.stat().st_size,
                    "sha256": sha256(keep),
                    "format": "webp",
                    "alpha": "genuine",
                    "transparent_share": round(share, 3),
                },
                "trimmed": {"width": canvas.width, "height": canvas.height},
                "webp": variants,
                "png": {
                    "path": str(png_target.relative_to(ROOT)).replace("\\", "/"),
                    "width": png.width,
                    "height": png.height,
                    "bytes": png_target.stat().st_size,
                },
            }
        )
        print(f"ok  {pose['slug']:14} {canvas.width}x{canvas.height} trimmed from {original.width}x{original.height}")

    manifest_path = OUT / "manifest.json"
    manifest_path.write_text(
        json.dumps(
            {
                "brand": "The Rotten Potato",
                "character": "Grumpy comic potato. Baby-blue (#91C9E8) and black (#111214) headphones, dark hoodie. No crown.",
                "status": "approved by the owner; supersedes all earlier mascot artwork",
                "library_version": 1,
                "poses": manifest,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {manifest_path.relative_to(ROOT)}")

    if failures:
        print("\nFAILURES")
        for line in failures:
            print(" -", line)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
