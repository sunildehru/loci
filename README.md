# Mnemoteca

**A library for your memory.**

Mnemoteca indexes everything you have read, saved, written and coded into a private, offline
library on your own machine — and lets you find the thing you half-remember.

> *mnēmē* (memory) + *thēkē* (repository) — the same suffix as *bibliothēkē*, "library".

---

## What it does

- **Shelves** — point it at a folder. Markdown, notes, source code, CSV/JSON/YAML and text-layer
  PDFs are read and chunked into searchable *cards*.
- **Search by meaning** — SQLite FTS5 (BM25) retrieves candidates, a deterministic vector sketch
  re-ranks them, and results are de-duplicated per document with the best passage highlighted.
- **Cards** — every hit opens a reading pane with the source path, passage count and one-click
  "open in the original app".
- **Incremental** — re-indexing updates changed files and forgets deleted ones, without
  duplicating rows.
- **Private by construction** — no account, no sync, no telemetry, no network client in the build.
  The index is a single SQLite file in the app data folder; your documents are never modified.

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript<br/>Vite"] -- "invoke()" --> IPC["Tauri v2 commands"]
    IPC --> CORE["mnemoteca-core<br/>(Rust)"]
    CORE --> IDX["indexer<br/>walkdir + text extraction"]
    CORE --> STORE["store<br/>SQLite + FTS5 + sketches"]
    IDX --> STORE
    STORE --> RES["ranked hits"]
    RES --> IPC
```

| Layer | Path | Responsibility |
|---|---|---|
| Engine | `crates/mnemoteca-core` | Walking, extraction, chunking, storage, retrieval. Pure Rust, fully unit-tested. |
| Shell | `src-tauri` | Tauri commands, app state, progress events, file opener. |
| Interface | `src` | Design system, sidebar, search, results, card panel, settings. |

### Retrieval, concretely

1. `text::chunk` splits documents on paragraph boundaries at ~900 characters with 120-character
   overlap, hard-splitting long dumps.
2. Each chunk goes into `chunks` and `chunks_fts` (FTS5, `unicode61` with diacritic folding).
3. A query becomes a quoted, prefix-starred FTS expression (`"predict"*`), so *predict* finds
   *prediction*. Queries FTS cannot express fall back to a substring scan.
4. Top candidates are re-scored by cosine similarity against a 384-dimension hashed sketch
   (`semantic::HashedEmbedder`), which is where the engine swaps in a real embedding model later —
   the `Embedder` trait is the only seam.

## Running it

```bash
pnpm install

pnpm dev          # browser preview with a sample library (no Rust needed)
pnpm tauri dev    # the real desktop app
pnpm tauri build  # distributable bundles for the current platform
```

Requires Rust 1.77+, Node 20+, and on Linux: `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`,
`librsvg2-dev`, `build-essential`.

### Tests

```bash
cd crates/mnemoteca-core && cargo test    # 16 tests: chunking, FTS, ranking, indexing, cancellation
```

## Roadmap

- OCR for images and scanned PDFs (Tesseract or a bundled ONNX model)
- Optional ONNX sentence-transformer behind `Embedder` for true semantic search
- File watching (`notify`) for live re-indexing
- A **Call** view: extractive answers assembled from the top cards, with citations
- Encrypted index (SQLCipher) and per-shelf exclusions

## License

MIT
