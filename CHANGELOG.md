# Changelog

All notable changes to Mnemoteca are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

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
