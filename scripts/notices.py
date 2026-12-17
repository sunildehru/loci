"""Write public/licenses/dependencies.txt: third-party notices for what ships.

Rust: every crate the desktop app links (normal dependencies reachable from
src-tauri, all platforms). JS: the production dependency tree. For each
package the license expression and the upstream license/notice files found in
its source are recorded; identical texts are printed once and numbered.

Run from the repository root after `pnpm install` and a cargo fetch:
    python scripts/notices.py
"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/licenses/dependencies.txt"
NOTICE_FILE = re.compile(r"^(licen[cs]e|copying|notice|copyright|unlicense)([-._].*)?$", re.I)


def notice_files(folder: Path) -> list[Path]:
    if not folder.is_dir():
        return []
    return sorted(p for p in folder.iterdir() if p.is_file() and NOTICE_FILE.match(p.name))


def rust_packages() -> list[tuple[str, str, str, Path]]:
    meta = json.loads(subprocess.check_output(
        ["cargo", "metadata", "--format-version", "1", "--locked", "--manifest-path", str(ROOT / "src-tauri/Cargo.toml")],
        cwd=ROOT,
    ))
    packages = {p["id"]: p for p in meta["packages"]}
    nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}
    workspace = set(meta["workspace_members"])
    seen, stack = set(), [meta["resolve"]["root"]]
    while stack:
        node = nodes[stack.pop()]
        for dep in node["deps"]:
            # Normal dependencies only: build scripts and tests do not ship.
            if any(k["kind"] is None for k in dep["dep_kinds"]) and dep["pkg"] not in seen:
                seen.add(dep["pkg"])
                stack.append(dep["pkg"])
    out = []
    for pid in seen:
        p = packages[pid]
        if pid in workspace or p["source"] is None:
            continue  # our own crates
        out.append((p["name"], p["version"], p.get("license") or "see notice", Path(p["manifest_path"]).parent))
    return sorted(out, key=lambda x: (x[0].lower(), x[1]))


def js_packages() -> list[tuple[str, str, str, Path]]:
    tree = json.loads(subprocess.check_output("pnpm list --prod --depth Infinity --json", cwd=ROOT, shell=True))
    found: dict[tuple[str, str], Path] = {}
    order: list[tuple[str, str]] = []

    def walk(deps: dict) -> None:
        for name, info in (deps or {}).items():
            key = (name, info["version"])
            if key not in found:
                found[key] = Path(info["path"])
                order.append(key)
                walk(info.get("dependencies"))

    for project in tree:
        walk(project.get("dependencies"))
    out = []
    for name, version in order:
        path = found[(name, version)]
        if not (path / "package.json").is_file():
            continue  # an optional package for another platform: not installed, not shipped
        manifest = json.loads((path / "package.json").read_text(encoding="utf-8"))
        lic = manifest.get("license")
        if isinstance(lic, dict):
            lic = lic.get("type")
        out.append((name, version, lic or "see notice", path))
    return out


def main() -> None:
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    texts: dict[str, int] = {}  # whitespace-normalised text -> its number
    originals: dict[int, str] = {}  # number -> the text as written upstream
    lines = [
        f"Loci {version} — third-party notices",
        "These are upstream notices from dependency sources present at build time, not a change of license. "
        "Model weights are retrieved separately on request. Platform frameworks and optional system Tesseract "
        "are provided by the operating system.",
        "",
    ]
    for label, packages in (("Rust", rust_packages()), ("JS", js_packages())):
        for name, ver, lic, folder in packages:
            refs = []
            for f in notice_files(folder):
                text = f.read_text(encoding="utf-8", errors="replace").strip()
                if not text:
                    continue
                key = re.sub(r"\s+", " ", text)
                if key not in texts:
                    texts[key] = len(texts) + 1
                    originals[texts[key]] = text
                refs.append(texts[key])
            refs = sorted(set(refs), key=refs.index)
            tail = f" | notices: {', '.join(map(str, refs))}" if refs else ""
            lines.append(f"{label} / {name} {ver} | {lic}{tail}")
    lines += ["", "UPSTREAM LICENSE TEXTS", ""]
    for n in sorted(originals):
        lines += [f"[{n}]", originals[n], ""]
    OUT.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8", newline="\n")
    rust = sum(1 for l in lines if l.startswith("Rust / "))
    js = sum(1 for l in lines if l.startswith("JS / "))
    print(f"{OUT.relative_to(ROOT)}: {rust} Rust crates, {js} JS packages, {len(originals)} distinct texts")


if __name__ == "__main__":
    main()
