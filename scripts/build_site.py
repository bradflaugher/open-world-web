#!/usr/bin/env python3
"""Build the public site from git, with all code in a folder named after its contents.

Usage:
    python3 scripts/build_site.py <out_dir> [--page <commit>]

Layout of ``<out_dir>``:

* ``assets/<hash>/js`` and ``assets/<hash>/css``: one whole release. The hash covers every file in it, so
  an address never changes meaning, can be cached for ever, and can never mix two releases.
* The same for the last few releases, so a page that is a little out of date still finds its own code.
* ``index.html``, icons and the rest from ``--page`` (default ``HEAD``), pointing at that commit's folder.

``--page HEAD^`` builds the previous page alongside the new code. Deploying that first means the new code
is already everywhere before any page asks for it.

Only committed files are used. The result is checked before the script succeeds.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import re
import shutil
import subprocess
import tarfile
from pathlib import Path

from fingerprint_assets import fingerprint_site

KEEP_RELEASES = 10
CODE = ("js", "css")
PAGE_FILES = (
    "index.html", "404.html", "_headers", "manifest.webmanifest", "og-image.png",
    "icon.svg", "favicon.ico", "favicon-32x32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png",
)
IMPORT_RE = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.\.?/[^'"]+)\1""")
LOCAL_REF_RE = re.compile(r"""\b(?:href|src)="(?!https?:|#|data:)([^"?#]+)""")


def git(*args: str) -> bytes:
    return subprocess.run(["git", *args], check=True, capture_output=True).stdout


def read_tree(commit: str, *paths: str) -> dict[str, bytes]:
    """Files under ``paths`` at ``commit``."""
    present = git("ls-tree", "--name-only", commit, "--", *paths).decode().split()
    if not present:
        return {}
    with tarfile.open(fileobj=io.BytesIO(git("archive", commit, "--", *present))) as tar:
        return {m.name: tar.extractfile(m).read() for m in tar.getmembers() if m.isfile()}


def release_id(files: dict[str, bytes]) -> str:
    digest = hashlib.sha256()
    for name in sorted(files):
        digest.update(f"{name}\0{len(files[name])}\0".encode())
        digest.update(files[name])
    return digest.hexdigest()[:12]


def write(root: Path, files: dict[str, bytes]) -> None:
    for name, data in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


def point_at_release(html: str, folder: str, modules: list[str]) -> str:
    """Send the page to one release's folder, and have the browser fetch all its modules at once."""
    html, styles = re.subn(r'href="css/', f'href="{folder}/css/', html)
    html, scripts = re.subn(r'src="js/', f'src="{folder}/js/', html)
    if not styles or not scripts:
        raise RuntimeError("index.html no longer links css/ and js/ the way this script expects")
    preload = "".join(f'  <link rel="modulepreload" href="{folder}/{m}">\n' for m in modules)
    return html.replace("</head>", f"{preload}</head>", 1)


def check(out: Path) -> None:
    """Every address the page or a module asks for must exist."""
    for ref in LOCAL_REF_RE.findall((out / "index.html").read_text(encoding="utf-8")):
        if not (out / ref).is_file():
            raise RuntimeError(f"index.html asks for {ref}, which is missing")
    for module in out.glob("assets/*/js/**/*.js"):
        for _, ref in IMPORT_RE.findall(module.read_text(encoding="utf-8")):
            if not (module.parent / ref).is_file():
                raise RuntimeError(f"{module.relative_to(out)} imports {ref}, which is missing")


def build(out: Path, page: str) -> str:
    if out.exists():
        shutil.rmtree(out)
    commits = git("log", "--first-parent", f"-n{KEEP_RELEASES}", "--format=%H", "HEAD", "--", *CODE).decode().split()
    for commit in commits:
        files = read_tree(commit, *CODE)
        write(out / "assets" / release_id(files), files)

    code = read_tree(page, *CODE)
    release = release_id(code)
    write(out / "assets" / release, code)
    write(out, read_tree(page, *PAGE_FILES))
    # Rules for caching and missing files always come from the newest commit.
    write(out, read_tree("HEAD", "_headers", "404.html"))
    index = out / "index.html"
    modules = sorted(n for n in code if n.endswith(".js"))
    index.write_text(point_at_release(index.read_text(encoding="utf-8"), f"assets/{release}", modules), encoding="utf-8")
    fingerprint_site(out)
    check(out)
    return release


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("out", type=Path)
    parser.add_argument("--page", default="HEAD")
    args = parser.parse_args()
    release = build(args.out, args.page)
    kept = len(list((args.out / "assets").iterdir()))
    print(f"Built {args.out}: page {args.page} on release {release}, {kept} releases kept")


if __name__ == "__main__":
    main()
