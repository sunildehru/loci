# Testing strategy

Mnemoteca has two very different halves — a filesystem/SQLite engine and an interactive desktop
interface — so they are tested differently. The rule: **test behaviour at the cheapest layer that
can prove it**, and keep a short manual pass for everything that only a real window can show.

## Layers

| Layer | Tool | What it proves | Count today |
|---|---|---|---|
| Engine unit | `cargo test` | Extraction, chunking, ranking, indexing, cancellation | 22 |
| Interface unit | `vitest` | Formatting, path handling, search behaviour, metadata parsing | 19 |
| Types | `tsc --noEmit` | Every command payload matches between Rust and TypeScript | build gate |
| Shell type-check | `cargo check` (src-tauri) | The desktop crate compiles against the engine | CI |
| Lint | `cargo clippy -D warnings`, `cargo fmt --check` | No known Rust footguns; consistent style | CI |
| Manual QA | checklist below | Motion, focus, window chrome, real files | each release |

## What the engine tests cover

- **Formats:** plain text, Markdown headings, real `.docx` built as a ZIP in the test, RTF control
  words, HTML stripping, printable-run recovery from binaries, image classification.
- **Chunking:** target size, overlap, paragraph boundaries, hard splits, short text survival.
- **Storage:** insert, update in place without duplication, deletion sweep, per-kind statistics.
- **Retrieval:** BM25 hit + snippet markers, prefix stemming (`predict` → `prediction`), substring
  fallback for symbols, de-duplication per card.
- **Indexer:** folder walks, hidden/build directory pruning, unknown files indexed by name,
  cancellation mid-run, forgetting deleted files.

**Not yet covered:** OCR itself (depends on a system binary; the code path degrades to "no text"),
PDF text extraction (third-party parser), and the Tauri command layer (thin wrappers — verified by
`cargo check` and manual QA).

## What the interface tests cover

- Byte formatting across units; relative timestamps; home-directory shortening; path separators on
  Windows and POSIX.
- The sample library stays internally consistent (kind counts sum to the card total).
- Search matches titles, body text and paths, marks matches for highlighting, is case-insensitive,
  and returns nothing for nonsense.
- Image cards resolve to the right demo asset; photos count as one passage.
- Corrupt metadata rows parse to `{}` instead of crashing a card.

## Manual QA checklist

Run before tagging a release, on at least one macOS and one Windows machine:

1. **Window** — drag by the title bar, minimise, maximise, close; window keeps its minimum size.
2. **Add a shelf** — browse, create, watch the progress strip, confirm the toast counts; then drag a
   folder from Finder/Explorer onto the window and confirm it is shelved and indexed.
3. **Every format** — put one `.md`, `.docx`, `.pptx`, `.xlsx`, `.pdf`, `.jpg` (with text),
   `.jpg` (photo), `.zip` and an unknown `.bin` in a folder; confirm each appears with the right
   icon and that search finds text inside the Office files.
4. **Search** — type, use ↑/↓/↵, open a card, `Esc` back; confirm highlights and shelf names.
5. **Inspector** — photo preview, dimensions, OCR badge, copy path, Open file, Show in folder.
6. **Palette** — `⌘K`, search, jump to a shelf, open a recent file; Tab stays inside the overlay.
7. **Settings** — reindex a shelf, remove a shelf (files untouched), verify counts update.
8. **Privacy** — with the app running, confirm no outbound connections (Little Snitch / `lsof -i`).
9. **Reduced motion** — enable the OS setting and confirm transitions collapse to instant states.

## Growing coverage

The Playwright scripts in `scripts/` already drive the browser build for screenshots and a recorded
demo. The next step is promoting them into assertions: an end-to-end smoke test that adds a shelf,
indexes it and searches for a known phrase, run against `pnpm dev` in CI with a headless Chromium.
