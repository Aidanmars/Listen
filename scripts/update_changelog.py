#!/usr/bin/env python3
"""Append newly pushed commit summaries to the Obsidian changelog."""
from __future__ import annotations

import subprocess
import sys
from datetime import datetime
from pathlib import Path

CHANGELOG = Path(r"C:\Users\tayke\OneDrive\Desktop\IT\Vault\Kenny Vault\ListenMentalHealth\Changelog.md")


def git(*args: str) -> str:
    return subprocess.check_output(["git", *args], text=True, stderr=subprocess.DEVNULL).strip()


def main() -> int:
    if len(sys.argv) != 3:
        return 0
    old, new = sys.argv[1:]
    if old == "0" * 40:
        commits = git("rev-list", "--reverse", new).splitlines()
    else:
        commits = git("rev-list", "--reverse", f"{old}..{new}").splitlines()
    if not commits:
        return 0

    CHANGELOG.parent.mkdir(parents=True, exist_ok=True)
    text = CHANGELOG.read_text(encoding="utf-8") if CHANGELOG.exists() else "# Listen Mental Health — Changelog\n\n"
    existing = text
    new_entries: list[str] = []
    for commit in reversed(commits):
        short = git("rev-parse", "--short", commit)
        if f"`{short}`" in existing:
            continue
        date = datetime.fromisoformat(git("show", "-s", "--format=%cI", commit)).strftime("%Y-%m-%d")
        title = git("show", "-s", "--format=%s", commit)
        new_entries.append(f"- `{short}` — {title} ({date})")
        existing += new_entries[-1] + "\n"

    if not new_entries:
        return 0
    marker = "### Recent commits\n"
    if marker in text:
        text = text.replace(marker, marker + "\n".join(new_entries) + "\n", 1)
    else:
        text += f"\n## {datetime.now().date().isoformat()}\n\n{marker}\n" + "\n".join(new_entries) + "\n"
    CHANGELOG.write_text(text, encoding="utf-8")
    print(f"Changelog updated: {len(new_entries)} commit(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
