#!/usr/bin/env python3
"""Build a WebExtension archive whose entries exactly match the reviewed source files."""

import argparse
import json
from pathlib import Path
import re
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "extension"
SOURCE_FILES = {
    "manifest.json", "popup.html", "popup.css", "popup.mjs", "core.mjs",
    "detect.js", "background.js", "banner.js",
}
EXPECTED_PERMISSIONS = {"activeTab", "scripting", "storage"}
EXPECTED_HOSTS = {"https://api.gamenative.app/*", "https://api.steampowered.com/*"}
REVIEW_REQUIRED = re.compile(
    r"\beval\s*\(|\bFunction\s*\(|\.innerHTML\s*=|\.outerHTML\s*=|\binsertAdjacentHTML\s*\("
)


def checked_files():
    manifest = json.loads((EXTENSION / "manifest.json").read_text())
    if set(manifest["permissions"]) != EXPECTED_PERMISSIONS:
        raise ValueError("Extension permissions changed. Review them before updating the policy.")
    if set(manifest["host_permissions"]) != EXPECTED_HOSTS:
        raise ValueError("API hosts changed. Review them before updating the policy.")
    action = manifest["action"]
    scripts = [manifest["background"]["service_worker"]]
    for content in manifest["content_scripts"]:
        if set(content["matches"]) != {"http://*/*", "https://*/*"} or content.get("all_frames"):
            raise ValueError("Content script scope changed. Review it before updating the policy.")
        scripts.extend(content["js"])
    files = set(SOURCE_FILES)
    for icons in (manifest["icons"], action["default_icon"]):
        for size, name in icons.items():
            if not re.fullmatch(r"icons/(?:icon|toolbar)-[0-9]+\.png", name):
                raise ValueError(f"Unexpected icon path: {name}")
            files.add(name)
    if not {action["default_popup"], *scripts} <= SOURCE_FILES:
        raise ValueError("Unexpected manifest entry point.")

    if manifest.get("default_locale") != "en":
        raise ValueError("Unexpected default locale.")
    catalogs = [f"_locales/{locale}/messages.json" for locale in ("en", "it")]
    files.update(catalogs)
    english, italian = [json.loads((EXTENSION / name).read_text()) for name in catalogs]
    if set(english) != set(italian) or any(
        sorted(re.findall(r"\$[1-9]", english[key]["message"]))
        != sorted(re.findall(r"\$[1-9]", italian[key]["message"]))
        for key in english
    ):
        raise ValueError("Translation keys or placeholders differ across locales.")

    paths = sorted(EXTENSION.rglob("*"))
    if any(path.is_symlink() for path in paths):
        raise ValueError("Symlinks are not allowed in the extension.")
    actual = {path.relative_to(EXTENSION).as_posix() for path in paths if path.is_file()}
    if actual != files:
        raise ValueError(f"Unexpected or missing extension files: {sorted(actual ^ files)}")

    payload = {name: (EXTENSION / name).read_bytes() for name in sorted(files)}
    for name in payload:
        if name.endswith((".js", ".mjs")):
            source = payload[name].decode()
            if REVIEW_REQUIRED.search(source):
                raise ValueError(f"Review dynamic code or HTML in {name}")
            subprocess.run(
                ["node", "--check", "--input-type=module"], input=source, text=True, check=True
            )
    payload["LICENSE"] = (ROOT / "LICENSE").read_bytes()
    return payload


def for_browser(payload, target):
    if target == "safari":
        return payload
    manifest = json.loads(payload["manifest.json"])
    manifest["action"]["default_icon"] = {
        str(size): manifest["icons"]["48"] for size in (16, 32, 48)
    }
    if target == "chrome":
        manifest["minimum_chrome_version"] = "148"
    elif target == "firefox":
        worker = manifest["background"].pop("service_worker")
        manifest["background"]["scripts"] = [worker]
        manifest["browser_specific_settings"] = {
            "gecko": {"id": "game-check@therenard", "strict_min_version": "140.0"}
        }
    popup = payload["popup.html"].replace(b' class="safari-popup"', b"", 1)
    return {
        **payload,
        "manifest.json": (json.dumps(manifest, indent=2) + "\n").encode(),
        "popup.html": popup,
    }


def build(archive, payload):
    if archive.resolve().is_relative_to(EXTENSION):
        raise ValueError("Write the archive outside the extension folder.")
    with ZipFile(archive, "w", compression=ZIP_DEFLATED) as out:
        for name, data in payload.items():
            out.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)


def verify(archive, payload):
    with ZipFile(archive) as source:
        entries = source.infolist()
        if len(entries) != len(payload) or set(source.namelist()) != set(payload):
            raise ValueError("Unexpected, missing or duplicate archive entries.")
        for entry in entries:
            data = payload[entry.filename]
            if entry.file_size != len(data) or source.read(entry) != data:
                raise ValueError(f"Archive differs from source: {entry.filename}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--target", choices=("safari", "chrome", "firefox"), default="safari")
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    try:
        payload = for_browser(checked_files(), args.target)
        if not args.verify_only:
            build(args.archive, payload)
        verify(args.archive, payload)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Package check failed: {error}\n")
    print(f"Verified {args.target} archive {args.archive} ({len(payload)} files).")
