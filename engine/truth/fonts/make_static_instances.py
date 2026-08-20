#!/usr/bin/env python3
"""R1b — cut STATIC font instances for the After Effects references.

After Effects' named-instance resolution against a variable font is the exact
mechanism behind the akarshana Figtree question: `Figtree[wght].ttf` advertises
only its default instance in the sfnt `name` table, R1's detector could not
match a requested SemiBold against it, and the widths R4 measures do not agree
with a shaped static SemiBold either. Handing AE a static file removes the
variable-instancing variable entirely — AE and the layout model then read the
same metrics from the same outlines.

Neither Figtree nor Inter declares a Reserved Font Name, so an OFL derivative
may keep the family name.

The outputs are NOT committed. They are reproducible from the variable files
this repository already ships, and a generated binary in a repo is a binary
nobody can diff.

Usage:  python3 make_static_instances.py <cutline-fonts-dir> <out-dir>
"""
import sys
from pathlib import Path

from fontTools import ttLib
from fontTools.varLib import instancer

# (variable file, axis coordinates, PostScript name AE will be asked for, why)
INSTANCES = [
    ("Figtree[wght].ttf", {"wght": 600}, "Figtree-SemiBold",
     "akarshana's 20 caption layers ask for this face by name"),
    ("Inter[opsz,wght].ttf", {"opsz": 18, "wght": 600}, "Inter-SemiBold18pt",
     "chosen substitute for SFUIDisplay-Semibold (viral_bj)"),
    ("Inter[opsz,wght].ttf", {"opsz": 26, "wght": 400}, "Inter-Regular26pt",
     "chosen substitute for SFUIDisplay-Regular (viral_bj)"),
]


def set_names(font: ttLib.TTFont, ps_name: str, family: str, subfamily: str) -> None:
    """Give the instance a name AE can be asked for, on both platforms."""
    name = font["name"]
    for platform, enc, lang in ((3, 1, 0x409), (1, 0, 0)):
        name.setName(family, 1, platform, enc, lang)
        name.setName(subfamily, 2, platform, enc, lang)
        name.setName(f"{family} {subfamily}", 4, platform, enc, lang)
        name.setName(ps_name, 6, platform, enc, lang)
        # nameIDs 16/17 describe a typographic family the instance no longer
        # belongs to; leaving them makes the OS group this with the variable file
        for nid in (16, 17, 25):
            name.removeNames(nid, platform, enc, lang)


def main() -> int:
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    src_dir, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    for filename, coords, ps_name, why in INSTANCES:
        src = src_dir / filename
        if not src.exists():
            print(f"MISSING {src}")
            return 1
        font = ttLib.TTFont(src)
        static = instancer.instantiateVariableFont(font, coords, inplace=False, updateFontNames=False)
        family, _, subfamily = ps_name.partition("-")
        set_names(static, ps_name, family, subfamily or "Regular")
        dest = out_dir / f"{ps_name}.ttf"
        static.save(dest)
        print(f"{dest.name:24} {coords}  <- {filename}   ({why})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
