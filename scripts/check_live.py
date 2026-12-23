#!/usr/bin/env python3
"""Wait until a site really serves what was built.

Usage:
    python3 scripts/check_live.py code <site_dir> <release_dir_of> <origin>   # is that build's code up?
    python3 scripts/check_live.py page <site_dir> <origin>                    # is that build's page up?
    python3 scripts/check_live.py commit <origin> <fallback>                  # print the live page's commit

``code`` reads which release ``<release_dir_of>/index.html`` uses and compares every file of it byte for
byte. ``page`` compares the commit the page names, since the host may add its own tags to HTML.
Each request carries a throwaway query, so a check can never leave a wrong answer in a cache.
"""

from __future__ import annotations

import re
import secrets
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TRIES = 24
PAUSE = 5  # seconds
STEADY = 3  # good rounds in a row: neighbouring servers do not all change over at once


def fetch(url: str) -> bytes | None:
    request = urllib.request.Request(f"{url}?check={secrets.token_hex(6)}", headers={"User-Agent": "deploy-check"})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.read()
    except (urllib.error.URLError, TimeoutError) as err:
        print(f"  {url}: {err}", file=sys.stderr)
        return None


def release_of(site: Path) -> str:
    return re.search(r'src="assets/([0-9a-f]+)/js/', (site / "index.html").read_text(encoding="utf-8")).group(1)


def code_is_up(site: Path, release: str, origin: str) -> bool:
    files = [p for p in (site / "assets" / release).rglob("*") if p.is_file()]
    with ThreadPoolExecutor(8) as pool:
        return all(pool.map(lambda p: fetch(f"{origin}/{p.relative_to(site).as_posix()}") == p.read_bytes(), files))


def commit_of(html: bytes | None) -> str | None:
    found = re.search(rb'<meta name="release" content="([0-9a-f]{40})">', html or b"")
    return found.group(1).decode() if found else None


def page_is_up(commit: str, origin: str) -> bool:
    return commit_of(fetch(f"{origin}/")) == commit


def live_commit(origin: str, fallback: str) -> str:
    for _ in range(5):
        html = fetch(f"{origin}/")
        if html is not None:
            return commit_of(html) or fallback  # only pages from before this script name no commit
        time.sleep(PAUSE)
    sys.exit("The live page could not be read")


def wait(what: str, ready) -> None:
    good = 0
    for _ in range(TRIES):
        good = good + 1 if ready() else 0
        if good >= STEADY:
            print(f"{what} is live")
            return
        time.sleep(1 if good else PAUSE)
    sys.exit(f"{what} never became live")


def main(argv: list[str]) -> None:
    if len(argv) == 5 and argv[1] == "code":
        site, origin = Path(argv[2]), argv[4].rstrip("/")
        release = release_of(Path(argv[3]))
        wait(f"Code of release {release}", lambda: code_is_up(site, release, origin))
    elif len(argv) == 4 and argv[1] == "page":
        commit, origin = commit_of((Path(argv[2]) / "index.html").read_bytes()), argv[3].rstrip("/")
        if commit is None:
            sys.exit("The built page names no commit")
        wait(f"Page of commit {commit[:12]}", lambda: page_is_up(commit, origin))
    elif len(argv) == 4 and argv[1] == "commit":
        print(live_commit(argv[2].rstrip("/"), argv[3]))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
