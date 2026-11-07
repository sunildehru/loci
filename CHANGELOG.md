# Changelog

All notable changes to Mnemoteca are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.3.0] — 2026-11-07

### Added

- **Tiered photo OCR:** Apple Vision on macOS or Windows Media OCR with available profile languages,
  then loaded PaddleOCR, then system Tesseract. Failed/no-text recognition falls through to the next
  tier; successful cards record their actual OCR engine.
- **Optional Paddle model download:** bundled inference code, not bundled weights. About 13 MiB
  for PP-OCRv4 detection and English PP-OCRv3 recognition, running locally through ONNX Runtime.
  Tesseract remains an optional external executable with English language data.
- **Real CLIP visual retrieval:** an optional roughly 149 MiB quantized ViT-B/32 bundle maps photos
  and queries into 512-dimensional vectors. Native search merges visual candidates with lexical
  hits; Settings can download the bundle and backfill existing image cards.
- **Photo EXIF:** camera, lens, ISO, exposure, aperture, focal length, capture time and GPS where
  available, with oriented dimensions and richer photo inspectors. Available camera/exposure words
  join searchable text; capture time/GPS are stored and displayed metadata.
- **Recognition settings:** engine/model status, explicit model downloads with progress, and image
  embedding progress/counts. Newly downloaded files are checked against pinned SHA-256 values.
- Model-enabled OCR and CLIP sanity checks controlled by `MNEMOTECA_PADDLE_DIR` and
  `MNEMOTECA_CLIP_DIR`, plus EXIF/OCR/vector helper tests. Both model tests skip early unless
  those variables are set, and fail if explicitly requested weights cannot load.

- **On-demand Workflows workspace:** fixed Refresh, Build a photo index and Find recipes validate
  an explicitly selected shelf, show operation-backed steps/outcomes and retain local run metadata.
  All three recipes are shelf-scoped; Settings photo backfill remains library-wide. Workflows do
  not schedule work, auto-resume interrupted runs or download models.
- **Saved searches:** local phrase + shelf scope + file-type retention, with missing-shelf handling
  rather than silently broadening recalled searches. Up to 24 searches and 12 workflow run metadata
  entries are kept in webview local storage, separate from SQLite.

### Changed

- **Story-led library:** dated masthead, a featured lead, shelf chapters, grouped recent-file
  timeline and a compact ledger replace the dashboard-style overview. Day-based selection prefers
  annotated/excerpt-bearing photos in the current recent-card set, with a newest-file fallback.
  The timeline is based on file modification time, not a recorded acquisition event.
- **Light-glass surfaces:** translucent parchment panels, soft blur and lit edges retain the
  ink/bronze palette, EB Garamond display type and Inter working surface.
- SQLite gains image-vector storage alongside FTS5 and deterministic hashed-sketch text ranking.
  CLIP is a separate learned image/query route; document text ranking is not a learned sentence
  transformer.
- Documentation distinguishes eligible indexed files from successfully extracted content, and
  browser fixtures/simulated model actions from native Rust/SQLite/ONNX execution. Screenshot names
  follow the capture script, including `04-document.png`; `docs/demo.mp4` is a browser demo.

### Limits and privacy

- Normal files over 24 MiB and image-category files over 64 MiB are skipped. The walker is bounded
  to depth 16, excludes hidden and known build/system folders and does not follow symlinks.
- Scanned PDFs are flagged, not OCR’d; ZIP entry names are searchable but archive members are not
  recursively indexed; audio/video are not transcribed. Built-in raster decoding does not cover
  every extension classified as an image. See the README’s format table for exact content coverage.
- Models are fetched only on explicit request; indexing/search use local inference. The downloader
  contacts public model hosts. Model readiness verifies cached sizes and pinned checksums.
- EXIF/GPS, paths and extracted text are stored locally **without index encryption**. There is no
  EXIF/GPS opt-out, redaction control or secure-erasure guarantee. Logical shelf removal leaves
  originals untouched and is not forensic deletion. No live file watching is added in this release.

## [0.2.0] — 2026-11-03

### Added

- **Universal file support.** Word, PowerPoint, Excel, OpenDocument, EPUB, RTF and HTML are
  unwrapped into text; images get dimensions and OCR when `tesseract` is installed; archives list
  their contents; unknown binaries are scanned for printable runs so nothing is invisible.
- **Per-kind metadata** (`kind`, `meta` columns) with an additive SQLite migration for existing
  libraries, plus per-kind library statistics.
- **New interface**, rebuilt around a custom window chrome, sidebar, library overview, search,
  sliding inspector and Spotlight-style command palette.
- **Motion system** (Framer Motion): spring inspector, shared-layout selection, staggered lists,
  count-up statistics, view transitions, progress strip, toasts; reduced-motion respected.
- **Drag a folder onto the window** to add and index it in one gesture.
- **Keyboard flow**: `⌘K` palette, `⌘F` search, arrow navigation, `↵` to open, `Esc` to close.
- Frontend unit tests (Vitest, 19 tests), CI workflow, focus traps, error boundary, LICENSE and
  contributing guide.

### Changed

- Chunking and FTS storage unchanged, but `put_card` now records kind and metadata.
- Settings explains what each reader does, including OCR availability.

## [0.1.0] — 2026-10-30

### Added

- Initial scaffold: Tauri v2 shell, React interface, Rust engine with SQLite FTS5 + hashed-sketch
  re-ranking, shelves, search, card panel, settings, brand kit and sample browser library.
