#!/usr/bin/env python3
"""Stamp icons, manifests and social images in a staged site with content hashes.

Used by ``build_site.py``, which gives code its own folder per release. These few files keep fixed
addresses, so links to them get ``?v=<8-char sha256>`` instead:

1. Web app manifests (``*.webmanifest``) have their ``icons`` and ``screenshots`` ``src`` entries
   stamped first, so ``<link rel="manifest">`` reflects icon changes.
2. HTML files have local ``<link href>``, ``<script src>``, and ``og:image`` / ``og:image:secure_url`` /
   ``twitter:image`` ``content`` URLs stamped when the target exists.

Anything under ``assets/`` already carries its hash in the path and is left alone.
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

HASH_LEN = 8

FINGERPRINTED_LINK_RELS = frozenset(
    {
        "icon",
        "shortcut icon",
        "apple-touch-icon",
        "mask-icon",
        "manifest",
        "stylesheet",
    }
)
FINGERPRINTED_META_KEYS = frozenset(
    {
        "og:image",
        "og:image:secure_url",
        "twitter:image",
    }
)

TAG_RE = re.compile(r"<(link|script|meta)\b([^>]*?)(/?)>", re.IGNORECASE | re.DOTALL)
ATTR_RE = re.compile(
    r"""([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')""",
    re.DOTALL,
)


def file_hash(path: Path) -> str:
    """Return the first ``HASH_LEN`` hex chars of ``path``'s SHA-256 digest."""
    return hashlib.sha256(path.read_bytes()).hexdigest()[:HASH_LEN]


def is_already_hashed_bundle(url_path: str) -> bool:
    """Skip release folders under ``assets/``, whose paths already carry a hash."""
    return url_path.startswith(("/assets/", "./assets/", "assets/"))


def resolve_local_file(
    site_root: Path,
    base_dir: Path,
    raw_url: str,
    *,
    allow_absolute_http: bool = False,
) -> Path | None:
    """Resolve a local asset URL to a file inside ``site_root``, or ``None``."""
    parsed = urlsplit(raw_url)
    if parsed.scheme in {"data", "blob", "mailto", "javascript"}:
        return None
    if parsed.scheme in {"http", "https"}:
        if not allow_absolute_http or not parsed.path or parsed.path.endswith("/"):
            return None
        candidate = (site_root / parsed.path.lstrip("/")).resolve()
    elif parsed.scheme:
        return None
    else:
        if not parsed.path or parsed.path.endswith("/") or is_already_hashed_bundle(parsed.path):
            return None
        if parsed.path.startswith("/"):
            candidate = (site_root / parsed.path.lstrip("/")).resolve()
        else:
            candidate = (base_dir / parsed.path).resolve()

    try:
        candidate.relative_to(site_root)
    except ValueError:
        return None
    return candidate if candidate.is_file() else None


def with_version_query(raw_url: str, version: str) -> str:
    """Return ``raw_url`` with ``v=<version>`` set (replacing any prior ``v``)."""
    parsed = urlsplit(raw_url)
    params = [(k, v) for k, v in parse_qsl(parsed.query, keep_blank_values=True) if k != "v"]
    params.append(("v", version))
    return urlunsplit((parsed.scheme, parsed.netloc, parsed.path, urlencode(params), parsed.fragment))


def stamp_manifests(site_root: Path) -> int:
    """Stamp icon and screenshot ``src`` entries in all ``*.webmanifest`` files."""
    count = 0
    for manifest_path in sorted(site_root.glob("*.webmanifest")):
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        modified = False
        for section in ("icons", "screenshots"):
            entries = data.get(section)
            if not isinstance(entries, list):
                continue
            for entry in entries:
                src = entry.get("src") if isinstance(entry, dict) else None
                if not isinstance(src, str):
                    continue
                target = resolve_local_file(site_root, manifest_path.parent, src)
                if target is None:
                    continue
                stamped = with_version_query(src, file_hash(target))
                if stamped != src:
                    entry["src"] = stamped
                    modified = True
                    count += 1
        if modified:
            manifest_path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    return count


def _parse_attrs(attr_text: str) -> dict[str, str]:
    attrs: dict[str, str] = {}
    for m in ATTR_RE.finditer(attr_text):
        key = m.group(1).lower()
        val = m.group(2) if m.group(2) is not None else (m.group(3) or "")
        attrs[key] = val
    return attrs


def _replace_attr_value(tag_text: str, attr_name: str, new_value: str) -> str:
    pattern = re.compile(
        rf"""(\b{re.escape(attr_name)}\s*=\s*)(["'])([^"']*)\2""",
        re.IGNORECASE,
    )
    return pattern.sub(lambda m: f"{m.group(1)}{m.group(2)}{new_value}{m.group(2)}", tag_text, count=1)


def stamp_html_files(site_root: Path) -> int:
    """Stamp local asset URLs in all top-level ``*.html`` files."""
    count = 0
    for html_path in sorted(site_root.glob("*.html")):
        original = html_path.read_text(encoding="utf-8")

        def _replace_tag(match: re.Match[str], base: Path = html_path.parent) -> str:
            nonlocal count
            tag = match.group(1).lower()
            attrs = _parse_attrs(match.group(2))
            full_tag = match.group(0)

            attr_to_stamp: str | None = None
            allow_http = False

            if tag == "link":
                rel = " ".join(attrs.get("rel", "").lower().split())
                if rel in FINGERPRINTED_LINK_RELS and "href" in attrs:
                    attr_to_stamp = "href"
            elif tag == "script":
                if "src" in attrs:
                    attr_to_stamp = "src"
            elif tag == "meta":
                key = (attrs.get("property") or attrs.get("name") or "").lower()
                if key in FINGERPRINTED_META_KEYS and "content" in attrs:
                    attr_to_stamp = "content"
                    allow_http = True

            if attr_to_stamp is None:
                return full_tag

            raw_url = attrs[attr_to_stamp]
            target = resolve_local_file(site_root, base, raw_url, allow_absolute_http=allow_http)
            if target is None:
                return full_tag

            stamped = with_version_query(raw_url, file_hash(target))
            if stamped == raw_url:
                return full_tag
            count += 1
            return _replace_attr_value(full_tag, attr_to_stamp, stamped)

        updated = TAG_RE.sub(_replace_tag, original)
        if updated != original:
            html_path.write_text(updated, encoding="utf-8")
    return count


def fingerprint_site(site_dir: Path) -> dict[str, int]:
    """Run all fingerprinting passes on a staged site directory."""
    site_root = site_dir.resolve()
    if not site_root.is_dir():
        raise FileNotFoundError(f"Staged directory not found: {site_root}")
    manifest_updates = stamp_manifests(site_root)
    html_updates = stamp_html_files(site_root)
    return {
        "manifest_urls_stamped": manifest_updates,
        "html_urls_stamped": html_updates,
    }
