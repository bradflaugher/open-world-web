#!/usr/bin/env python3
"""Wait until a site really serves what was built.

Usage:
    python3 scripts/check_live.py code <site_dir> <release_dir_of> <origin>   # is that build's code up?
    python3 scripts/check_live.py page <site_dir> <origin>                    # is that build's page up?

``code`` reads which release ``<release_dir_of>/index.html`` uses and compares every file of it byte for
byte. Each request carries a throwaway query, so a check can never leave a wrong answer in a cache.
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
        print(f"  {url}: {err}")
        return None


def release_of(site: Path) -> str:
    return re.search(r'src="assets/([0-9a-f]+)/js/', (site / "index.html").read_text(encoding="utf-8")).group(1)


def code_is_up(site: Path, release: str, origin: str) -> bool:
    files = [p for p in (site / "assets" / release).rglob("*") if p.is_file()]
    with ThreadPoolExecutor(8) as pool:
        return all(pool.map(lambda p: fetch(f"{origin}/{p.relative_to(site).as_posix()}") == p.read_bytes(), files))


def page_is_up(release: str, origin: str) -> bool:
    body = fetch(f"{origin}/")
    return body is not None and f'src="assets/{release}/js/'.encode() in body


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
        release, origin = release_of(Path(argv[2])), argv[3].rstrip("/")
        wait(f"Page of release {release}", lambda: page_is_up(release, origin))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
