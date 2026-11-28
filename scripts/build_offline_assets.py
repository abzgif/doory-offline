#!/usr/bin/env python3
"""Build static offline data & media assets for Doory Offline from backend/data/."""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DATA = ROOT / "backend" / "data"
PUBLIC_DIR = ROOT / "frontend" / "public"
MEDIA_DIR = PUBLIC_DIR / "media"
OFFLINE_DATA_DIR = PUBLIC_DIR / "offline-data"

sys.path.insert(0, str(BACKEND_DATA))

PACK_META = {
    "basic-shapes": ("Basic Shapes", "shape"),
    "lines-dividers": ("Lines & Dividers", "line"),
    "frames-masks": ("Frames & Masks", "frame"),
    "arrows-callouts": ("Arrows & Callouts", "shape"),
    "badges": ("Badges & Seals", "graphic"),
    "bubbles": ("Speech Bubbles", "graphic"),
    "charts": ("Charts & Diagrams", "graphic"),
    "dividers": ("Decorative Dividers", "line"),
    "doodles": ("Doodles & Accents", "illustration"),
    "lettering": ("Lettering & Labels", "graphic"),
    "patterns": ("Patterns & Textures", "graphic"),
    "promo": ("Promo Stickers", "sticker"),
    "social": ("Social & UI", "icon"),
}

HEX_RE = re.compile(r"#[0-9a-fA-F]{6}\b")
VIEWBOX_RE = re.compile(r'viewBox="([^"]+)"')
WIDTH_RE = re.compile(r'width="([0-9.]+)"')
HEIGHT_RE = re.compile(r'height="([0-9.]+)"')


def copy_tree(src: Path, dst: Path) -> None:
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)


def build_audio() -> int:
    audio_dst = MEDIA_DIR / "audio"
    audio_dst.mkdir(parents=True, exist_ok=True)
    shutil.copy2(BACKEND_DATA / "audio_library.json", audio_dst / "index.json")
    for sub in ("music", "sfx"):
        src_sub = BACKEND_DATA / "audio" / sub
        if src_sub.exists():
            copy_tree(src_sub, audio_dst / sub)
    data = json.loads((BACKEND_DATA / "audio_library.json").read_text(encoding="utf-8"))
    return len(data.get("tracks", []))


def build_size_presets() -> int:
    OFFLINE_DATA_DIR.mkdir(parents=True, exist_ok=True)
    src = BACKEND_DATA / "size_presets.json"
    shutil.copy2(src, OFFLINE_DATA_DIR / "size-presets.json")
    data = json.loads(src.read_text(encoding="utf-8"))
    return len(data.get("groups", []))


def parse_svg_meta(svg_text: str) -> tuple[int, int, list[str]]:
    width, height = 100, 100
    vb = VIEWBOX_RE.search(svg_text)
    if vb:
        parts = vb.group(1).replace(",", " ").split()
        if len(parts) == 4:
            try:
                width = max(1, round(float(parts[2])))
                height = max(1, round(float(parts[3])))
            except ValueError:
                pass
    else:
        wm = WIDTH_RE.search(svg_text)
        hm = HEIGHT_RE.search(svg_text)
        if wm and hm:
            width = max(1, round(float(wm.group(1))))
            height = max(1, round(float(hm.group(1))))
    colors = list(dict.fromkeys(c.lower() for c in HEX_RE.findall(svg_text)))
    return width, height, colors


def build_elements() -> tuple[int, int]:
    import generate_shapes
    import graphics

    elements_dir = MEDIA_DIR / "elements"
    if elements_dir.exists():
        shutil.rmtree(elements_dir)
    elements_dir.mkdir(parents=True, exist_ok=True)

    generate_shapes.generate(elements_dir)
    graphics.generate(elements_dir)

    packs = []
    items = []
    item_seq = 0

    for pack_dir in sorted(p for p in elements_dir.iterdir() if p.is_dir()):
        pack_slug = pack_dir.name
        pack_name, default_kind = PACK_META.get(pack_slug, (pack_slug.replace("-", " ").title(), "graphic"))
        pack_id = f"pack-{pack_slug}"
        pack_items = []

        for svg_path in sorted(pack_dir.rglob("*.svg")):
            item_seq += 1
            rel = svg_path.relative_to(MEDIA_DIR).as_posix()
            svg_text = svg_path.read_text(encoding="utf-8")
            width, height, colors = parse_svg_meta(svg_text)
            folder_tags = [part.replace("-", " ") for part in svg_path.relative_to(pack_dir).parts[:-1]]
            stem = svg_path.stem
            name = stem.replace("-", " ").title()
            name_tags = [t for t in stem.split("-") if len(t) > 1]
            tags = list(dict.fromkeys([pack_slug.replace("-", " "), *folder_tags, *name_tags]))

            item_kind = default_kind
            if pack_slug == "frames-masks":
                item_kind = "frame"
            elif pack_slug == "lines-dividers":
                item_kind = "line"

            pack_items.append({
                "id": f"el-{item_seq}",
                "name": name,
                "kind": item_kind,
                "style": "",
                "pack": {"id": pack_id, "slug": pack_slug, "name": pack_name},
                "tags": tags,
                "svg_url": f"/media/{rel}",
                "width": width,
                "height": height,
                "colors": colors,
                "is_recolorable": 1 <= len(colors) <= 4,
            })

        if pack_items:
            packs.append({
                "id": pack_id,
                "slug": pack_slug,
                "name": pack_name,
                "kind": default_kind,
                "thumbnail_url": pack_items[0]["svg_url"],
                "element_count": len(pack_items),
                "license": "CC0-1.0",
                "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
                "attribution": "",
                "source_url": "https://github.com/shaongitbd/doory",
            })
            items.extend(pack_items)

    OFFLINE_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (OFFLINE_DATA_DIR / "elements.json").write_text(
        json.dumps({"packs": packs, "items": items}, separators=(",", ":")),
        encoding="utf-8",
    )
    return len(packs), len(items)


def main() -> None:
    audio_count = build_audio()
    preset_groups = build_size_presets()
    pack_count, item_count = build_elements()
    print(
        f"Built offline assets: {pack_count} element packs ({item_count} SVGs), "
        f"{audio_count} audio tracks, {preset_groups} size preset groups."
    )


if __name__ == "__main__":
    main()
