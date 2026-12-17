# Loci

[![CI](https://github.com/sunildehru/loci/actions/workflows/ci.yml/badge.svg)](https://github.com/sunildehru/loci/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/sunildehru/loci?include_prereleases&color=b8562b)](https://github.com/sunildehru/loci/releases)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-15181d.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-15181d.svg)](#installing)

[![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB.svg?logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-1.100-b7410e.svg?logo=rust&logoColor=white)](rust-toolchain.toml)
[![React 18](https://img.shields.io/badge/React-18-61dafb.svg?logo=react&logoColor=black)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg?logo=typescript&logoColor=white)](tsconfig.json)
[![Local-first](https://img.shields.io/badge/local--first-no%20account%20%C2%B7%20no%20telemetry-2f8a5b.svg)](#privacy-and-local-data)
[![Languages](https://img.shields.io/badge/languages-English%20%7C%20Espa%C3%B1ol-15181d.svg)](#the-interface)

**A library for your memory.**

Loci turns the folders you choose into a private, searchable library: documents, code,
photos, email, notebooks, slides and spreadsheets. Find things by the words in them, by what they
mean, or by what a photo shows; ask a question and get sentences quoted from your own files, with
their sources. No account, no sync, no telemetry. Indexing, search and answers run on your
computer; optional model downloads are the one explicit network exception.

> *loci*, Latin for “places”: in the memory palace, the art of memory keeps what it recalls in
> places. Loci was called Mnemoteca until 0.4; the crates, the command line and the data folder keep that name.

![The library, by day](docs/screenshots/01-library.png)

## What is new in 0.4

- **A library you can see**: Home is a wall of your files, each shown as what it is: a photo, a
  PDF's first page, a line worth quoting, code, the first rows of a table. One field above it
  searches, or asks when you type a question. Press `Space` on any file for a **Quick Look**.
- **Ask** (`Ctrl/⌘+J`): answers quoted verbatim from your files, each with a numbered source.
  Optionally, a model running *on this computer* can add a short cited summary.
- **Meaning search**: an optional 34 MB model (bge-small) finds passages that share no words with
  your query. Words, meaning and looks are fused by rank, and every result says how it was found.
- **A query language**: `"exact phrase"`, `-exclude`, `kind:pdf`, `ext:md`, `shelf:work`,
  `tag:receipts`, `after:2024-03`, `year:2023`, `size:>5mb`, `has:gps`. Filters show as chips you
  can remove; misspellings get a *did you mean*.
- **Timeline and Places**: your files month by month, and geotagged photos on an offline map.
- **Rediscover**: files you have not opened in a long while, one tab away on the wall.
- **Tags, margin notes and collections** (manual or *smart*, kept filled by a search), all searchable.
- **Tidy**: identical files and look-alike photos, side by side. Nothing is deleted from the app.
- **Live watching**, per-shelf **exclusions** and `.gitignore`, and per-shelf **photo privacy**.
- **Scanned PDFs** are read page by page; **email**, **Jupyter notebooks**, legacy **.xls/.ods**
  and the **text inside ZIP archives** are indexed.
- **In English or Spanish**, following your system or a choice in Settings.
- **Dark and light** themes, a first-run welcome, a global quick-search shortcut
  (`Ctrl/⌘+Shift+Space`) and a tray icon.
- A **command line** and a read-only **MCP server** (`mnemoteca mcp`) for AI assistants.
- Under the hood: search no longer waits for indexing, indexing runs in parallel, the schema is
  versioned, logs are local, and the interface is built from generated, type-checked bindings.

The full list is in the [changelog](CHANGELOG.md).

| Quick Look | Search with a live preview |
|---|---|
| ![Quick Look on a PDF](docs/screenshots/16-quick-look.png) | ![Search with a preview](docs/screenshots/03-inspector.png) |

| Ask | Search, understood |
|---|---|
| ![Ask](docs/screenshots/09-ask.png) | ![Search with chips](docs/screenshots/02-search.png) |

| Timeline | Places |
|---|---|
| ![Timeline](docs/screenshots/10-timeline.png) | ![Places](docs/screenshots/11-places.png) |

| A document, open in the inspector | Dark |
|---|---|
| ![A document in the inspector](docs/screenshots/04-document.png) | ![Dark](docs/screenshots/14-night.png) |

| Settings, with the language choice | En español |
|---|---|
| ![Settings](docs/screenshots/07-settings.png) | ![The library in Spanish](docs/screenshots/15-spanish.png) |

The screenshots show the **browser sample library** (`pnpm dev`): sample files, simulated indexing
and model progress, and a sample answerer that matches words only. The desktop app runs the Rust
engine, SQLite and the ONNX models against your real folders.

## Files are not the same as searchable content

A **shelf** is a folder you connect. Each eligible, successfully read file becomes a **card**,
even with no extractable text: filename-only cards are still searchable by name and path.

| Family | Content coverage in 0.4 |
|---|---|
| Text and code | Markdown, plain text, CSV/TSV, common code and config; unknown text-like files too. |
| Documents | `.docx`/`.docm`, RTF, HTML, EPUB, `.odt`/`.ott`; selected XML/HTML text, not a rendered document. Legacy `.doc` uses printable-string recovery. |
| Email | `.eml`: subject, sender, recipients, date, plain or de-HTMLed body, attachment *names*. |
| Notebooks | `.ipynb`: markdown and code cells and their text outputs (never embedded images). |
| Slides and sheets | `.pptx`/`.pptm`, `.xlsx`/`.xlsm`, `.odp`/`.odg`; legacy `.xls`, `.xlsb` and `.ods` through calamine (cell values, not formulas). Legacy `.ppt` has no reader. |
| PDF | The text layer. Without one, the largest image on each page (up to 40 pages) goes through photo recognition, so most scans become searchable; vector-only or unusual encodings may not. |
| Photos | JPEG, PNG, GIF, WebP, BMP, TIFF: dimensions, EXIF, recognised text and (optionally) a visual vector. HEIC/AVIF/ICO are classified but not decoded. SVG is indexed as text. |
| Archives | ZIP: up to 2,000 member names, plus the text of text-like members (1 MiB each, 4 MiB per archive). Nested archives are not opened. TAR/7z/RAR are listed by name only. |
| Audio and video | Name, kind and path. No transcription. |
| Other binaries | Best-effort printable-string recovery. |

The walker visits connected shelves to depth 16, never follows symlinks, and skips dot-folders,
known build/cache/system folders, anything a shelf's `.gitignore`/`.ignore` excludes (unless you
turn that off) and the shelf's own **Leave out** patterns. Files over 24 MiB (photos 64 MiB, or a
lower per-shelf cap) are skipped. Card counts are not raw file counts; review the index report
after a scan.

**Freshness.** Shelves are watched while the app is open: a burst of changes becomes one
incremental scan a few seconds later, and unchanged files are skipped by their
[fingerprints](crates/mnemoteca-core/INCREMENTAL.md). Watching is per shelf and can be turned off.
A renamed or moved file (same bytes, within the shelf) keeps its card, with its tags and notes.

## Search, meaning and answers

Every query is parsed first. Plain words must all appear (the last one as a prefix); if no
passage holds them all, files with *any* of them are shown, marked as such, and stop-words are
ignored. Then independent ranked lists are combined by **reciprocal rank fusion**:

| Channel | Source | Needs |
|---|---|---|
| Words | SQLite FTS5 / BM25 over passages and your margin notes | nothing |
| Sketch | the same candidates re-ordered by a deterministic hashed embedding | nothing |
| Meaning | nearest passages by **bge-small-en-v1.5** sentence vectors (int8-stored) | the 34 MB model |
| Look | nearest photos by **CLIP ViT-B/32**, only above a similarity floor | the 149 MB model |
| Filter | a query that is only filters (`kind:image has:gps`) browses newest first | nothing |

A labelled relevance suite measures this (MRR and recall@3). With the meaning model: keyword
queries MRR 1.000, meaning-only queries included MRR 0.958. Meaning search works best in English;
it is similarity, not understanding, and the floor that keeps unrelated text out also means some
paraphrases are missed.

**Ask** retrieves the best passages the same way, splits them into sentences, and scores each by
how much of the question it covers (rare words weigh more), its meaning similarity, and its
source's rank. The top sentences are shown verbatim with their sources. If nothing answers, it
says *Not found in your library*. If you enable a local model (an Ollama-compatible endpoint on
`localhost`), it writes a short summary **only from those numbered passages**, citing them; the
endpoint is checked to be on this computer, and file paths are never sent to it.

## Recognition: local inference, optional downloads

| Model | Size | What it adds |
|---|---|---|
| PaddleOCR (PP-OCRv4 det + English PP-OCRv3 rec) | ~13 MiB | text in photos and scanned pages where the OS has no engine |
| bge-small-en-v1.5 (int8 ONNX) | ~34 MiB | passages by meaning |
| CLIP ViT-B/32 (quantised ONNX) | ~149 MiB | photos by what they show |

Text in photos tries, in order: **Apple Vision** (macOS) or **Windows Media OCR** (installed
language packs), then **PaddleOCR** if downloaded, then system **Tesseract** with the languages you
set (`eng+deu`, default `eng`). The inspector records which engine actually read each file.
Every download is checked against a pinned SHA-256 before use. Download models in
**Settings → Recognition**; *Embed photos* and *Embed passages* backfill existing cards (new files
are embedded while indexing).

## Privacy and local data

Original files are only ever read. The index lives in `library.db` (SQLite, WAL) in the app's data
folder, with downloaded models in `models/` and rotating local logs in `logs/` (seven days; never
the text of your searches). Model downloads contact Hugging Face's public URLs; the optional Ask
model is reached on this computer only. There is no cloud search and no telemetry.

- **Photo privacy is per shelf**: keep GPS, round it to ~1 km, or drop it; keep or drop camera
  details. The choice applies before indexing, so dropped words are never searchable, and changing
  it re-reads that shelf's photos.
- **Deleting means deleting**: removing a shelf or forgetting a file overwrites its rows
  (`secure_delete`) and compacts the database. Backups you made, and OS-level copies, are yours to
  manage.
- **Backup and restore**: *Back up…* writes a consistent copy (index, tags, notes, collections);
  *Restore…* verifies a backup and swaps it in at the next launch, keeping the replaced library.
- The index is **not encrypted** in 0.4. Protect the data folder as you would your documents
  (full-disk encryption covers it). Saved searches and workflow history are stored in the library
  too, so they are backed up and restored with it.

## The interface

Home is the library itself: a wall of your files, each shown as what it is, under one field that
searches or asks (`/` focuses it; you can also just start typing). `Space` on a file gives a Quick
Look; `Enter` opens the inspector with the file, its EXIF, tags, a margin for notes, collections,
related cards and *forget*. Search shows a live preview beside the results, with each action's
keys. Ask, Timeline, Collections, Tidy and Workflows are one click or keystroke away on the rail,
which the Loci mark widens into a sidebar with names. Light and dark are twins (or follow the
system); the system face for the interface, EB Garamond for reading. Every control has a visible
keyboard focus, the OS high-contrast and reduced-motion settings are respected, and the command
palette (`Ctrl/⌘+K`) reaches everything, including *Search for…* and *Ask: …* any phrase.

## Command line and MCP

```bash
mnemoteca search "roof quote after:2024" --limit 5
mnemoteca ask "when is the rent due"
mnemoteca card 412 --json
mnemoteca mcp            # serve the library to an MCP client over stdio
```

The `mnemoteca` binary (`crates/mnemoteca-cli`) opens the desktop app's library (or `--library`,
`$MNEMOTECA_LIBRARY`) with a read-only connection and makes no network calls. `mnemoteca mcp`
exposes four read-only tools (`search`, `ask`, `get_card`, `list_shelves`) to an AI assistant that
you point at it, for example:

```json
{ "mcpServers": { "mnemoteca": { "command": "mnemoteca", "args": ["mcp"] } } }
```

Anything those tools return is then visible to that assistant and its provider. Run it only with
assistants you are comfortable sharing those files with.

## Architecture

| Layer | Path | Responsibility |
|---|---|---|
| Engine | `crates/mnemoteca-core` | Walking (ripgrep's `ignore`), extraction, EXIF, tiered OCR, model downloads, CLIP and bge, chunking, SQLite (one writer, pooled readers), versioned migrations, query parsing, rank fusion, answers, duplicates, timeline. |
| Shell | `src-tauri` | Tauri v2 commands, file watching, settings, backup/restore, tray, global shortcut, logs, path confinement. |
| CLI | `crates/mnemoteca-cli` | `mnemoteca` command line and MCP server. |
| Interface | `src` | React/TypeScript, Vite, Framer Motion; state in small hooks; IPC types generated from Rust by ts-rs; a browser sample library. |

Indexing walks once, extracts/recognises/embeds on a worker pool, and writes on one thread; reads
use separate WAL connections, so search stays instant mid-scan.

## Installing

Download the installer for your system from the [releases page](https://github.com/sunildehru/loci/releases): `.exe` or `.msi` for Windows,
`.dmg` for macOS 13.4 (Ventura) or later, `.deb` or AppImage for Linux. Check it against `SHA256SUMS.txt` from the same
release.

The installers are not code-signed yet, so the first launch asks for a confirmation:

- **Windows**: SmartScreen says "Windows protected your PC". Choose *More info*, then *Run
  anyway*.
- **macOS**: the app is reported as from an unidentified developer. Open *System Settings →
  Privacy & Security* and choose *Open Anyway* (or Control-click the app and choose *Open*).
- **Linux**: no prompt; make the AppImage executable (`chmod +x`) or install the `.deb`.

Updates are manual for now: install the new version over the old one. Your library stays where it
is.

## Running it

Node 22+, pnpm and Rust 1.100.1 (pinned in `rust-toolchain.toml`), plus the platform's Tauri
prerequisites (Linux: `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev
build-essential patchelf`).

```bash
pnpm install
pnpm dev                 # browser preview: the sample library
pnpm tauri dev           # the desktop app: your folders, the real engine
pnpm tauri build         # installers for this platform
cargo install --path crates/mnemoteca-cli   # the mnemoteca command
```

### Testing

```bash
pnpm test                # unit and component tests (Vitest, jsdom)
pnpm build               # type-check + production build
pnpm test:ui             # browser smoke suite (needs `pnpm preview` running)
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml
cargo test --manifest-path crates/mnemoteca-cli/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

Model-backed tests run when you point them at downloaded models:
`MNEMOTECA_PADDLE_DIR`, `MNEMOTECA_CLIP_DIR`, `MNEMOTECA_TEXT_DIR`. See
[docs/TESTING.md](docs/TESTING.md) for the relevance harness, platform OCR checks and manual QA.

## Building installers

Pushing a `v*` tag runs [the release workflow](.github/workflows/release.yml): Linux (deb,
AppImage), macOS (dmg) and Windows (nsis, msi) installers on a **draft** release with generated
notes and SHA-256 checksums. Signing runs only when its secrets are configured; see
[the 0.4.0 release notes](docs/RELEASE-0.4.0.md). Third-party notices are in
[`public/licenses`](public/licenses); model sources and hashes are in
`crates/mnemoteca-core/src/models.rs`.

## Roadmap

- An encrypted index (SQLCipher with the key in the OS keychain)
- HEIC/AVIF decoding
- Optional local transcription of audio and video
- Multilingual meaning search and more OCR languages for PaddleOCR
- Signed, auto-updating installers

## License

Licensed under the [Apache License, Version 2.0](LICENSE); see also [NOTICE](NOTICE). Versions up
to 0.3 were released under the MIT licence. Third-party notices for everything the app bundles are
in [`public/licenses`](public/licenses).

"Loci" and the Loci mark identify this project; the licence does not grant permission to use them
for other products (Apache-2.0, section 6).
