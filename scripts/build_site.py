#!/usr/bin/env python3
"""Build the public site from git, with all code in a folder named after its contents.

Usage:
    python3 scripts/build_site.py <out_dir> [--page <commit>] [--keep <commit>]

Layout of ``<out_dir>``:

* ``assets/<hash>/js`` and ``assets/<hash>/css``: one whole release. The hash covers every file in it, so
  an address never changes meaning, can be cached for ever, and can never mix two releases.
* The same for the last few releases (and ``--keep``), so a page that is a little out of date still finds
  its own code. Commits whose code was incomplete are left out.
* ``index.html``, icons and the rest from ``--page`` (default ``HEAD``), pointing at that commit's folder.

``--page <live commit>`` builds the page that is live now alongside the new code. Deploying that first
means the new code is already everywhere before any page asks for it. Each page names its own commit in
``<meta name="release">``, which is how the live one is known.

Only committed files are used. The result is checked before the script succeeds.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import posixpath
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


def missing_imports(files: dict[str, bytes]) -> list[str]:
    missing = []
    for name, data in files.items():
        if not name.endswith(".js"):
            continue
        for _, ref in IMPORT_RE.findall(data.decode()):
            if posixpath.normpath(posixpath.join(posixpath.dirname(name), ref)) not in files:
                missing.append(f"{name} imports {ref}")
    return missing


def point_at_release(html: str, folder: str, modules: list[str], commit: str) -> str:
    """Send the page to one release's folder, and have the browser fetch all its modules at once."""
    html, styles = re.subn(r'href="css/', f'href="{folder}/css/', html)
    html, scripts = re.subn(r'src="js/', f'src="{folder}/js/', html)
    if not styles or not scripts:
        raise RuntimeError("index.html no longer links css/ and js/ the way this script expects")
    preload = "".join(f'  <link rel="modulepreload" href="{folder}/{m}">\n' for m in modules)
    return html.replace("</head>", f'{preload}  <meta name="release" content="{commit}">\n</head>', 1)


def check_page(out: Path) -> None:
    """Every address the page asks for must exist."""
    for ref in LOCAL_REF_RE.findall((out / "index.html").read_text(encoding="utf-8")):
        if not (out / ref).is_file():
            raise RuntimeError(f"index.html asks for {ref}, which is missing")


def build(out: Path, page: str, keep: list[str]) -> str:
    head = git("rev-parse", "HEAD").decode().strip()
    page = git("rev-parse", f"{page}^{{commit}}").decode().strip()
    if out.exists():
        shutil.rmtree(out)
    commits = git("log", "--first-parent", f"-n{KEEP_RELEASES}", "--format=%H", "HEAD", "--", *CODE).decode().split()
    for commit in [*commits, *keep]:
        files = read_tree(commit, *CODE)
        if missing_imports(files):
            print(f"Leaving out {commit[:12]}: {missing_imports(files)[0]}, which is missing")
            continue
        write(out / "assets" / release_id(files), files)

    code = read_tree(page, *CODE)
    # A page that is already live is rebuilt as it is, so a fault in it can never block its own fix.
    if page == head and missing_imports(code):
        raise RuntimeError(f"{missing_imports(code)[0]}, which is missing")
    release = release_id(code)
    write(out / "assets" / release, code)
    write(out, read_tree(page, *PAGE_FILES))
    # Rules for caching and missing files always come from the newest commit.
    write(out, read_tree("HEAD", "_headers", "404.html"))
    index = out / "index.html"
    modules = sorted(n for n in code if n.endswith(".js"))
    index.write_text(point_at_release(index.read_text(encoding="utf-8"), f"assets/{release}", modules, page), encoding="utf-8")
    fingerprint_site(out)
    if page == head:
        check_page(out)
    return release


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("out", type=Path)
    parser.add_argument("--page", default="HEAD")
    parser.add_argument("--keep", action="append", default=[], help="also keep this commit's code online")
    args = parser.parse_args()
    release = build(args.out, args.page, args.keep)
    kept = len(list((args.out / "assets").iterdir()))
    print(f"Built {args.out}: page {args.page} on release {release}, {kept} releases kept")


if __name__ == "__main__":
    main()
