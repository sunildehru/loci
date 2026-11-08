# Mnemoteca

[![CI](https://github.com/sunildehru/mnemoteca/actions/workflows/ci.yml/badge.svg)](https://github.com/sunildehru/mnemoteca/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-15181d.svg)](LICENSE)

**A library for your memory.**

Mnemoteca turns files in folders you choose into a local, searchable library: documents, code,
photos, slides, spreadsheets and more. Version 0.3 adds tiered photo OCR, optional real CLIP visual
search, EXIF details and a story-led, light-glass reading room. No account, no sync, no telemetry.
Indexing and search run locally; optional model downloads are the explicit network exception.

> *mnēmē* (memory) + *thēkē* (repository) — the same suffix as *bibliothēkē*, “library”.

![The story-led library](docs/screenshots/01-library.png)

## Files are not the same as searchable content

A **shelf** is a folder you connect. Each eligible, successfully read file becomes a **card**, even
when it has no extractable text — filename-only cards remain searchable by name and path.

| Family | Content coverage in 0.3 |
|---|---|
| Text and code | Markdown, plain text, CSV/TSV, common code/config extensions; unknown text-like files are also read as text. |
| Word and documents | `.docx`/`.docm`, RTF, HTML, EPUB, `.odt`/`.ott`; selected XML/HTML parts are reduced to plain text, not a faithful rendered document. Legacy binary `.doc` uses printable-string recovery. |
| Slides and sheets | `.pptx`/`.pptm`, `.xlsx`/`.xlsm`, `.odp`/`.odg`; selected text/cell XML is extracted. This is not formula evaluation, layout preservation or complete Office compatibility. Legacy `.ppt`/`.xls` and `.ods` have no dedicated reader. |
| PDF | Extracts an existing text layer. Missing/very short text is marked “No text layer”; scanned PDF pages are **not** rendered or OCR’d. |
| Raster images | JPEG, PNG, GIF, WebP, BMP and TIFF have built-in decoding for dimensions, Paddle OCR and CLIP. EXIF is read where supported by the metadata parser. HEIC/HEIF, AVIF and ICO are classified as images, but built-in decoding is not enabled; native OS OCR/preview support varies. SVG is indexed as text, not rasterized. |
| Video and audio | Filename/kind/path cards only. No transcription or media-content analysis. |
| Archives | Readable ZIP containers expose up to 2,000 entry names. Members are **not** recursively extracted/indexed. TAR, 7z, RAR and other archive extensions are classified, but have no dedicated content reader. |
| Other binaries | Best-effort printable-string recovery, not format-aware parsing. A file can remain searchable only by its filename/kind/path. |

### Coverage and data limits

The walker does not scan your whole machine automatically. It visits connected shelves to a maximum
depth of 16, does not follow symlinks, and excludes dot-prefixed files/folders and known build,
cache and system directories (including `node_modules`, `target`, `dist`, `build`, `Library` and
`AppData`; see `indexer.rs` for the complete list). Walk errors can also leave files unvisited.

Files over **24 MiB** are skipped; image-category files have a **64 MiB** limit. Selected Office/EPUB
content entries over **12 MiB** are skipped. Binary recovery scans only the first **16 MiB**, with
an approximate 2 MB output cutoff. These are input/reader bounds, not a guaranteed total memory or
index-size limit. Unreadable files and extraction failures may produce no card; review indexing
reports rather than expecting the card count to equal every file in a folder.

Reindexing refreshes the local index and removes cards no longer in the completed pass. Cancelled
runs do not sweep missing cards, but can leave partial updates. There is no live file watcher yet.
The interface’s “Files” count is indexed cards; “Passages” includes filename-only fallback text;
“On disk” is the sum of indexed source-file sizes, **not** the size of the database or model cache.

## Recognition: local inference, optional downloads

### Text in photos

For each image, the engine tries the following order, continuing when an engine fails or returns
no usable text:

1. **Native OCR:** Apple Vision on macOS, or Windows Media OCR with available profile language
   packs on Windows. No Mnemoteca model download is needed. Native availability is probed at
   runtime; it is not a promise that every image or language will be recognized.
2. **PaddleOCR:** inference code is included, but model weights are **not** bundled in the installer.
   The optional download is about **13 MiB** (13,712,535 bytes): PP-OCRv4 detection and an
   **English PP-OCRv3 recognizer**. No Python/Paddle installation is required.
3. **System Tesseract:** a `tesseract` executable on `PATH`, using `-l eng --psm 3`. Install the
   English language data too. Linux has no native OCR tier in this implementation.

With no successful recognizer, the image can still have a filename card and available EXIF.
Recognition quality varies; an OCR badge means usable text was returned, not that it is correct.
The inspector records the engine that actually produced the text. After installing an engine or
changing Windows language packs, restart the app to refresh cached availability probes.

In **Settings → Recognition**, “Download OCR models” appears when Paddle is absent and neither
native OCR engine is available, including when Tesseract is already installed. Native-ready systems
do not currently expose that download action. Reindex existing shelves to populate or refresh OCR;
downloading alone does not rewrite old cards.

### Photos by what they show

The optional **CLIP ViT-B/32** bundle is about **149 MiB** (155,845,627 bytes): quantized ONNX image
and text encoders plus a tokenizer. These are real model embeddings, not the text-search sketch.
Photos and search phrases become normalized 512-dimensional vectors; cosine similarity adds
visual candidates to the lexical results, with per-file de-duplication.

Download the visual model in Settings, then choose **Embed photos** for existing image cards.
That backfill processes at most 5,000 missing image vectors per invocation; repeat for larger
libraries. Subsequent shelf indexing embeds decodable images when CLIP is loaded. Decoding or
inference failures leave some cards unembedded. CLIP uses an oriented, center-cropped 224×224 image
and a query limited to 77 tokens; it is similarity retrieval, not object detection, captioning,
a document-reading model or guaranteed semantic understanding.

## Privacy and local data

Original files are read, not moved or rewritten. The app stores extracted text, paths, metadata,
passages and image vectors in `library.db` in the OS app-data directory, with SQLite WAL/SHM sidecar
files while in use. Optional weights live in its `models/` subdirectory. There is no cloud search
or document upload in this pipeline. Model downloads contact public Hugging Face URLs (and any
redirect/CDN hosts), so those services can see the download request/IP, not your indexed documents.
Downloaded bytes are checked against pinned SHA-256 values before installation; cached readiness
checks also validate expected sizes and pinned SHA-256 hashes before reporting models ready.

**EXIF can be sensitive.** Available camera, lens, exposure, ISO, focal length, capture time and GPS
coordinates are copied into card metadata. Camera/exposure words enter searchable image text;
capture date and GPS are displayed metadata, not dedicated date/location search fields. GPS is
stored at its parsed precision even though the UI rounds its display. There is no EXIF/GPS opt-out,
redaction control, index encryption or secure-erasure guarantee in 0.3. Protect the app-data folder
and its backups as you would your documents; avoid indexing sensitive originals or use sanitized
copies. Removing a shelf removes its active index records, not the original files, and does not
promise forensic removal from SQLite pages or backups.

Saved searches and workflow run metadata use the app webview’s local storage, separate from SQLite.
Saved searches retain the phrase, shelf scope and file type (up to 24 entries); these phrases can
themselves be sensitive. Run history retains up to 12 runs with recipe, shelf identity, timestamps,
status and summary, not result bodies or search phrases. History summaries can contain error
details, so do not treat this as a redacted audit log. Local-storage failures may prevent persistence;
there is no sync. Interrupted runs do not automatically resume.

## The interface

The library reads like a personal journal: a dated masthead, “Memory of the day” lead, shelf
**chapters**, a grouped recent-file timeline and a compact ledger. These are editorial views of
indexed files, not generated stories. The featured lead uses deterministic day-based selection,
preferring photos with an excerpt or available annotations in the current recent-card set; without
photos it falls back to the newest modified file. It is not a scheduled job or an exhaustive daily
selection from every file. Recency follows file modification time, not acquisition time.
The browser uses a fixed sample greeting name; the native app uses an unnamed greeting, not account personalization.

Warm parchment, ink and bronze sit beneath translucent **light-glass** panels, lit edges and soft
blur. EB Garamond supplies the display voice; Inter handles the working surface. Search, a sliding
photo/document inspector, indexing progress and the `⌘K` / `Ctrl+K` command palette remain the
working tools. Motion respects the OS reduced-motion preference.

### Saved searches and on-demand workflows

Save a search to retain its phrase **and** shelf/type filters. Reopening it restores those filters;
an unavailable shelf prompts an error rather than silently broadening the search. The Workflows
workspace provides fixed local recipes with inspectable steps, actual operation outcomes and recent
run metadata. Runs start only when you press **Run workflow**: no schedules, triggers, unattended
service or automatic resumption.

- **Refresh a shelf:** validates the selected shelf, runs the native indexer, then reloads counts.
  Cancellation is available during the scan; partial changes can remain.
- **Build a photo index:** requires installed CLIP, embeds missing image vectors in the **selected
  shelf only**, then reloads counts. It does not download models. This differs from Settings’
  library-wide **Embed photos** action. Each pass has the default 5,000-card backfill cap.
- **Find within a shelf:** searches the selected shelf with an optional file-type filter and opens
  matching cards. It requests up to 40 results and is not an exhaustive library export.

Steps reflect operation results, with failures/skipped steps and outcomes visible. Photo/find runs
have no cancellation control in the workflow UI. An empty find or zero newly embedded photos can be
a valid completed run; completion is not proof that every file had readable content.

| Search | Photo inspector |
|---|---|
| ![Search](docs/screenshots/02-search.png) | ![Photo metadata and recognition](docs/screenshots/03-inspector.png) |

| Document inspector | Command palette |
|---|---|
| ![Document inspector](docs/screenshots/04-document.png) | ![Command palette](docs/screenshots/05-palette.png) |

| Indexing | Settings |
|---|---|
| ![Indexing a chapter](docs/screenshots/06-indexing.png) | ![Recognition settings](docs/screenshots/07-settings.png) |

![On-demand workflow workspace](docs/screenshots/08-workflows.png)

The screenshots and [`docs/demo.mp4`](docs/demo.mp4) show the **browser sample library** (`pnpm dev`),
where search uses fixture tags and simulated indexing/model progress. Native Tauri runs the Rust
readers, SQLite, and ONNX inference against real local files.

## This release

See [0.3.0 installation and verification](docs/RELEASE-0.3.0.md) for the exact Linux compatibility floor, the native receipt/search checks, and the remaining release gates. Repeated scans [skip unchanged files](crates/mnemoteca-core/INCREMENTAL.md) when their size, high-resolution modification time and pipeline signature match; installing recognition models invalidates the relevant photo fingerprints. Files whose OCR or embedding may have failed are retried rather than silently marked complete.

## Architecture and retrieval

| Layer | Path | Responsibility |
|---|---|---|
| Engine | `crates/mnemoteca-core` | Folder walking, extraction, EXIF, tiered OCR, model downloads, CLIP, chunking, SQLite storage and retrieval. |
| Shell | `src-tauri` | Tauri v2 commands, app-data paths, progress events, local file opening/reveal and model actions. |
| Interface | `src` | React/TypeScript, Vite, Framer Motion, story UI and browser fixtures. |

Text is split around paragraph boundaries at roughly 900 characters with 120-character overlap.
SQLite FTS5 (`unicode61`, diacritic folding) retrieves BM25 candidates with prefix queries; a
substring fallback runs when lexical retrieval yields no hits. A deterministic 384-dimensional
`HashedEmbedder` sketch re-ranks those candidates. It is **not** a learned sentence embedding and
does not retrieve arbitrary synonyms by itself. Optional CLIP text-to-image similarity is a
separate route for embedded image cards. Results are de-duplicated per card with the best passage.

## Running it

Use Node 22+, pnpm and a current stable Rust toolchain. Native builds also need the platform’s
Tauri prerequisites; on Linux install `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`,
`librsvg2-dev`, `build-essential` and `patchelf`. Initial dependency/ONNX Runtime builds need network
access independently of the app’s optional model downloads.

```bash
pnpm install
pnpm dev          # browser demo: sample library, no Rust/filesystem inference
pnpm tauri dev    # native desktop app: real shelves and engine
pnpm tauri build  # native bundles for the current platform
```

For the last OCR fallback on Debian/Ubuntu:

```bash
sudo apt-get install tesseract-ocr tesseract-ocr-eng
tesseract --version
```

### Testing

```bash
pnpm test
pnpm build
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path crates/mnemoteca-core/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path crates/mnemoteca-core/Cargo.toml -- --check
```

With a built preview already running, `pnpm test:ui` runs Chromium assertions for saved scopes,
sample workflows, cancellation/navigation, history, EXIF and narrow layouts in the browser client.
Linux packaged-binary checks use `src-tauri/scripts/native-smoke.py`;
`src-tauri/scripts/package-linux.sh` builds and checks the ONNX-enabled `.deb`. See
[`docs/TESTING.md`](docs/TESTING.md) for platform-specific manual checks.

Model-enabled checks use **test-only** directory variables; these do not change the desktop app’s
model location or download models. Point them at the files downloaded by native Settings:

```bash
export MNEMOTECA_PADDLE_DIR="/absolute/path/to/app-data/models"
export MNEMOTECA_CLIP_DIR="$MNEMOTECA_PADDLE_DIR"
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml reads_rendered_text_when_models_are_present -- --nocapture
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml matching_caption_scores_higher_than_unrelated_text -- --nocapture
```

Both model tests skip early when the variables are unset; when set, missing or invalid models fail
the run. Use `--nocapture` to confirm inference actually ran. Coverage boundaries, platform native
QA, and browser capture commands live in [`docs/TESTING.md`](docs/TESTING.md).

## Building installers

The optional [manual package workflow](.github/workflows/manual-packages.yml) builds Linux x86-64 `.deb`, macOS `.dmg`, and Windows x86-64 NSIS artifacts on their respective runners. Run it from **Actions → Build desktop packages (manual)** in your own repository. It does not publish, notarize, or sign anything; verify artifacts on the target OS before distributing.

Third-party notices that accompany the bundled frontend and engine are under [`public/licenses`](public/licenses). Model weights are not embedded in the source archive; their upstream distributions and pinned hashes are listed in `crates/mnemoteca-core/src/models.rs`. Sample asset provenance is in [`public/demo/ABOUT.txt`](public/demo/ABOUT.txt).

## Roadmap

- Learned sentence embeddings for document semantic retrieval
- Scanned-PDF rendering/OCR and broader image/archive format support
- Live file watching and configurable shelf exclusions
- EXIF/GPS privacy controls and encrypted storage
- A **Call** view: extractive answers with source-card citations

*(Planned for later releases.)*

## License

Licensed under the [Apache License, Version 2.0](LICENSE); see also [NOTICE](NOTICE). Versions up
to 0.3 were released under the MIT licence. Third-party notices for everything the app bundles are
in [`public/licenses`](public/licenses).

"Mnemoteca" and the Mnemoteca mark identify this project; the licence does not grant permission to use them
for other products (Apache-2.0, section 6).
