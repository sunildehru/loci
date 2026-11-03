# Mnemoteca

[![CI](https://github.com/sunildehru/mnemoteca/actions/workflows/ci.yml/badge.svg)](https://github.com/sunildehru/mnemoteca/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-15181d.svg)](LICENSE)
[![Engine tests](https://img.shields.io/badge/engine%20tests-22%20passing-5b7a5e.svg)](#testing)
[![Interface tests](https://img.shields.io/badge/interface%20tests-19%20passing-5b7a5e.svg)](#testing)

**A library for your memory.**

Mnemoteca reads every file on your machine — documents, photos, slides, spreadsheets, code,
scans, archives, even files nothing else understands — and makes all of it searchable in one
private, offline library. No account, no sync, no telemetry.

> *mnēmē* (memory) + *thēkē* (repository) — the same suffix as *bibliothēkē*, "library".

![The library](docs/screenshots/01-library.png)

## What it reads

| Family | Formats | How |
|---|---|---|
| Documents | Markdown, text, Word (`.docx`), RTF, HTML, EPUB, OpenDocument | Unwrapped to plain text |
| PDF | `.pdf` | Text layer extracted; scans flagged for OCR |
| Slides & sheets | PowerPoint, Excel, ODS | Slide-by-slide / sheet-by-sheet text |
| Images | PNG, JPEG, WebP, GIF, TIFF, HEIC… | Dimensions + OCR through the system `tesseract` binary when installed |
| Code | 40+ languages, config, markup | Read as text |
| Media | Video, audio | Listed by name, ready for transcription |
| Archives | ZIP, TAR, 7z, RAR | Contents listed and searchable |
| Anything else | Any extension | Printable text recovered from the binary ("strings"), so old `.doc`, `.pages`, databases and unknown files still surface |

A photo without OCR is still a card — its name, size and kind are searchable. Nothing is silently dropped.

## What it does

- **Shelves** — point it at a folder; every file inside becomes a searchable *card*. Drag a folder
  onto the window to shelve it in one gesture.
- **Search by meaning** — SQLite FTS5 (BM25) retrieves candidates, a deterministic vector sketch
  re-ranks them, and results are de-duplicated per file with the best passage highlighted.
- **Cards** — every hit opens a reading pane with a photo preview, metadata (pages, dimensions,
  OCR status), extracted text and one-click "open file" / "show in folder".
- **Live progress** — a run reports files read, formats found and time taken, with a cancellable
  progress strip.
- **Private by construction** — no network client in the build. The index is a single SQLite file
  in the app data folder; your documents are never written to or moved.

## The interface

A custom-chromed desktop window, a parchment-and-ink design system, EB Garamond for display and
Inter for the working surface. Motion is deliberate: spring-driven inspector, shared-layout
selection, staggered lists, count-up statistics, a Spotlight-style command palette (`⌘K`) and a
respect for `prefers-reduced-motion`.

| Search | Card inspector |
|---|---|
| ![Search](docs/screenshots/02-search.png) | ![Inspector](docs/screenshots/03-inspector.png) |

| Command palette | Settings |
|---|---|
| ![Palette](docs/screenshots/05-palette.png) | ![Settings](docs/screenshots/07-settings.png) |

A short recording of the real interactions: [`docs/demo.mp4`](docs/demo.mp4).

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript<br/>Vite + Framer Motion"] -- "invoke()" --> IPC["Tauri v2 commands"]
    IPC --> CORE["mnemoteca-core<br/>(Rust)"]
    CORE --> IDX["indexer<br/>walkdir + universal extraction"]
    CORE --> STORE["store<br/>SQLite + FTS5 + sketches"]
    IDX --> STORE
    STORE --> RES["ranked hits"]
    RES --> IPC
```

| Layer | Path | Responsibility |
|---|---|---|
| Engine | `crates/mnemoteca-core` | Walking, extraction (`extract.rs`), chunking, storage, retrieval. Pure Rust, unit-tested. |
| Shell | `src-tauri` | Commands, app state, progress events, opener, asset protocol. |
| Interface | `src` | Design tokens, motion presets, shell, views, components, browser mock. |

### Retrieval, concretely

1. `text::chunk` splits documents on paragraph boundaries at ~900 characters with 120-character
   overlap, hard-splitting long dumps.
2. Each chunk goes into `chunks` and `chunks_fts` (FTS5, `unicode61` with diacritic folding).
3. A query becomes a quoted, prefix-starred FTS expression (`"predict"*`), so *predict* finds
   *prediction*. Queries FTS cannot express fall back to a substring scan.
4. Top candidates are re-scored by cosine similarity against a 384-dimension hashed sketch
   (`semantic::HashedEmbedder`) — the seam where a real embedding model drops in later.

## Running it

```bash
pnpm install

pnpm dev          # browser preview with a sample library (no Rust needed)
pnpm tauri dev    # the real desktop app
pnpm tauri build  # distributable bundles for the current platform
```

Requires Rust 1.77+, Node 20+, and on Linux: `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`,
`librsvg2-dev`, `build-essential`. For photo OCR, install `tesseract-ocr`; Mnemoteca detects it at
runtime and degrades gracefully when it is missing.

### Testing

```bash
pnpm test                                                     # 19 interface tests (Vitest)
cd crates/mnemoteca-core && cargo test                        # 22 engine tests
cargo clippy --manifest-path crates/mnemoteca-core/Cargo.toml --all-targets -- -D warnings
```

The strategy — what each layer proves, what is deliberately not covered, and the manual QA pass for
motion and window behaviour — is written down in [`docs/TESTING.md`](docs/TESTING.md). CI runs the
engine tests, the interface tests, the type-check/build and the desktop type-check on every push.

## Roadmap

- Bundled OCR model so photos work without installing Tesseract
- Optional ONNX sentence-transformer behind `Embedder` for true semantic search
- File watching (`notify`) for live re-indexing
- A **Call** view: extractive answers assembled from the top cards, with citations
- Encrypted index (SQLCipher) and per-shelf exclusions

## License

MIT
