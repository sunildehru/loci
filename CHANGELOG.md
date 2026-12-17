# Changelog

All notable changes to Loci (called Mnemoteca until 0.4) are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.4.0] — 2026-12-16

### Added

- **Loci.** The app is renamed (from Mnemoteca) and redesigned as **the quiet library** after a
  second round of research ([docs/DESIGN.md](docs/DESIGN.md)): Home is the library itself, a
  wall of your files each shown as what it is, behind one field that searches or asks; Search
  has a live preview with keyboard actions; a 64 px rail replaces the sidebar; the system
  interface face with EB Garamond for reading; light and dark as twins; Lucide icons. The data
  folder keeps its old identifier, so existing libraries open unchanged.

- **Ask** (`Ctrl/⌘+J`): answers as sentences quoted verbatim from your files, scored by
  IDF-weighted coverage of the question, meaning similarity and source rank, each with a
  numbered source. "Not found in your library" when nothing answers. Optional summaries from a
  model on this computer (Ollama-compatible, loopback-only endpoint, passages only, no paths).
- **Meaning search** with an optional bge-small-en-v1.5 model (~34 MB, pinned SHA-256): passages
  are embedded while indexing (int8-stored) and can be backfilled from Settings.
- **Query language**: `"phrases"`, `-exclusions`, `kind:`, `ext:`, `shelf:`, `tag:`,
  `after:`/`before:`/`on:`/`year:`, `size:>`, `has:ocr|gps|visual|tags|notes`; AND first, then an
  any-word fallback that ignores stop-words; *did you mean* from the index vocabulary.
- **Rank fusion**: words, sketch, meaning and look channels combined by reciprocal rank instead of
  added scores; CLIP results need a real similarity; every hit lists its channels.
- **Timeline** (months, empty ones kept) and **Places** (offline map of geotagged photos).
- **Rediscover**: a tab on the library wall for files you have not touched in a long while.
- **Tags, margin notes and collections** (manual, or smart = a saved query), all searchable and
  stored in the library database.
- **Tidy**: byte-identical files (SHA-256) and look-alike photos (64-bit dHash, banded).
- **Related cards** in the inspector, by meaning, look or distinctive words.
- **Renames keep their card**: a moved or renamed file (same bytes) keeps its tags, notes and
  collections.
- Saved searches and workflow history are stored **in the library** (backed up with it), moved
  from 0.3's webview storage on first launch.
- **Live file watching** per shelf, debounced into incremental scans.
- **Per-shelf rules**: exclude patterns, `.gitignore`/`.ignore`, a size cap, keep/round/drop photo
  GPS, keep/drop camera details.
- **Readers**: scanned PDFs (embedded page images through the OCR chain, up to 40 pages), email
  (`.eml`), Jupyter notebooks, legacy `.xls`/`.xlsb`/`.ods` (calamine), text inside ZIP members
  (bounded against zip bombs).
- **Configurable Tesseract languages**, validated before they reach the command line.
- **Secure deletion** (`secure_delete` + compaction), **forget a file** (optionally excluding it),
  **backup** and **staged restore** that keeps the replaced library.
- **Dark and light** themes as twins, with a system/dark/light toggle; first-run **welcome**; command palette that can *Search for* or *Ask* any phrase; **global quick-search**
  shortcut (`Ctrl/⌘+Shift+Space`) and a **tray** icon.
- **Command line and MCP server** (`crates/mnemoteca-cli`): `search`, `ask`, `card`, `shelves`,
  `stats`, and four read-only MCP tools over stdio.
- **Local logs** (seven days, never search text) and a redacted **diagnostics** report.
- **Accessibility**: a visible focus ring on every control, a skip link, `prefers-contrast` and
  forced-colours support.
- **The library wall** on Home: every file shown as what it is: photos as photos, a PDF's real
  first page (pdf.js, drawn off-screen two at a time and cached), a quotable line set in
  Garamond, code as code, a spreadsheet as its first rows, other documents as a printed page.
  Tabs for everything, recent, photos, documents and rediscover. The field above it searches,
  or asks when what you type reads like a question; `/` focuses it and typing anywhere on the
  page goes into it.
- **Quick Look**: `Space` on a card (or `Ctrl/⌘+Y` on a search result) opens a large preview
  over the page; `Space` or `Esc` closes it and `Enter` goes on to the details.
- **Search with a live preview**: results on the left, the selected file on the right with its
  matching words marked and its actions listed with their keys.
- **The rail**: navigation in a 64 px column with Lucide icons, labels on hover and badges on
  Tidy and Collections; the Loci mark (or `Ctrl/⌘+\`) widens it into a sidebar with names,
  and the choice is remembered.
- **A new mark and a launch moment**: an arch over three volumes, one leaning, with new app
  icons; on opening, the mark draws itself and the library fades up behind it (under a
  second; skipped by any key, and under reduced motion).
- **Motion with a purpose**: views settle in rather than turn like pages, photos lean in under
  the pointer, notices are small pills, and scrolling past the end stretches only the page
  you are on, never the window chrome. Everything still follows `prefers-reduced-motion`.
- **Feels like an app, not a page**: the browser's context menu, reload, print and inspector
  shortcuts are off in release builds (text fields keep their menu), and the title bar drags
  the window and maximises on double-click.
- **Spanish**, and a **language setting** (follow the system, or pick one). Every interface
  string, notice, plural and date comes from a typed catalog; a test holds each translation to
  the full key set and to English's placeholders.
- **Searched words marked in the inspector**, with a match counter and previous/next; each
  result says how many **more passages** of the file matched (also in the CLI and MCP output).
- **Keyboard actions on results**: `Ctrl/⌘+Enter` opens the file in its app, `Ctrl/⌘+Shift+Enter`
  shows it in its folder, `Ctrl/⌘+Shift+C` copies its path.
- The **tray menu** follows the interface language.
- **Panics are logged locally** (message, place and thread, quoted text blanked), including the
  ones a reader hits inside the per-file guard, which used to leave only "a reader crashed".
- **Accent-insensitive everywhere**, not only in the index: Ask, did-you-mean and related cards
  now fold accents the way search does, and Spanish function words are stopwords.
- **Tag-driven releases** for Linux, macOS and Windows with generated notes and checksums.

### Changed

- **Licence: Apache-2.0** (was MIT), for its explicit patent grant and its clarity about the
  project's name and mark. 0.3 and earlier remain available under MIT.
- Search never waits for indexing: one writer and a pool of WAL reader connections.
- Indexing extracts, recognises and embeds on a worker pool (cores − 1, max 8); text formats first.
- Schema migrations are numbered (`PRAGMA user_version`); newer libraries are refused, not
  downgraded. Schema 4.
- File opening and revealing go through card ids confined to their shelf.
- IPC types are generated from Rust (ts-rs) and checked in CI; the stylesheet is split by area.
- `INDEX_VERSION` is `index-v3`: existing cards are processed once more (content hashes, titles).
- **Faster search** (criterion benchmark, 5k cards / 20k passages): words 126 → 20 ms, because
  FTS5 now picks the top passages before snippets are built; words + meaning 269 → 33–37 ms, as
  passage vectors stay in memory per connection, invalidated by `PRAGMA data_version`.
- Watched shelves show a quiet mark in the sidebar.

### Fixed

- In the night theme, highlighted words in search results were unreadable (light text on a fixed
  light highlight).
- Ask's "not found" card was centred by a class shared with empty states, and passages under it
  were headed "Sources"; they are "Closest passages" now.

- **Windows OCR crashed the process** on the first photo (a dangling COM factory after the probe
  thread's apartment ended); the MTA is now pinned for the process.
- Engine tests assumed `/tmp`, so 10 failed on Windows.
- Typing straight after `Ctrl+F` or `Ctrl+K` lost the first characters.
- Primary buttons disappeared on hover in the night theme.
- "Memory of the day" could feature a "(1)" copy.
- Did-you-mean, answers and related cards failed on read-only connections.
- A panic in one file's reader is contained to that file: release builds unwind instead of
  aborting, so `catch_unwind` around each file can do its job.

### Known limits

- The index is not encrypted. A file that is renamed *and* edited before the next scan is treated
  as a new card.
- Meaning search is English-first and similarity, not understanding.
- macOS paths (Apple Vision, the tray, the global shortcut) compile in CI but were not run on a Mac
  for this release.
- macOS needs 13.4 (Ventura) or later: the bundled ONNX Runtime is built for it.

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
