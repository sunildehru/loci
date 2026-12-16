# Testing strategy — 0.4

Test behavior at the cheapest layer that covers it. Loci’s browser demo, filesystem/SQLite
engine, and native desktop shell run in separate environments, so verify each layer directly.

## Automated checks

Run from the repository root:

```bash
pnpm test
pnpm build
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml
cargo test --manifest-path crates/mnemoteca-cli/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --lib
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml --features ts export_bindings  # then: git diff src/lib/generated
cargo check --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path crates/mnemoteca-core/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path crates/mnemoteca-core/Cargo.toml -- --check
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
```

| Layer | What it can establish | What it does not establish |
|---|---|---|
| Engine unit tests | Selected format extraction, chunking, SQLite operations/retrieval, indexing/cancellation, EXIF parsing and OCR/vector helper behavior. | Complete format compatibility, native OCR behavior, model quality across a real library, release packaging. |
| Vitest | Utilities (query chips, timeline layout, theme, match highlighting, copy-name detection, tag normalisation), the message catalogs (every Spanish key present, placeholders matching English, plural forms) and the sample library. | Native filesystem access, ONNX inference or a real desktop window. |
| Component tests (`*.test.tsx`, jsdom) | Rendering and interaction of the welcome, Ask (quote, sources, not-found), inspector curation and inspector match marking against the sample bridge. | Visual layout, real IPC. |
| Relevance harness (`relevance_tests.rs`) | MRR and recall@3 on a labelled corpus; keyword queries gate CI, meaning queries are reported with `MNEMOTECA_TEXT_DIR`. | Quality on your library. |
| CLI/MCP tests | Argument parsing, a read-only connection that refuses writes, the MCP handshake, tool results and JSON-RPC errors. | A specific MCP client's behaviour. |
| TypeScript build and bindings | Type-checks the frontend against types generated from Rust (ts-rs; CI fails if `src/lib/generated` is stale) and builds Vite assets. | Command names and argument shapes, which are not generated. |
| Desktop `cargo check` | The Tauri crate compiles against the engine for the host target. | Other OS targets, runtime commands, installer behavior or file-opening integrations. |
| Rust format/Clippy | Style and lint gates for the selected crate/targets. | Correctness or runtime privacy guarantees. |
| Browser capture scripts | Visual review of sample interactions. | An assertion-based end-to-end test or native engine validation. |

Record the exact revision, OS, toolchain, commands, summary, and any failures when testing a
release. The CI workflow runs Rust format/Clippy/tests, frontend tests/build, Linux desktop
compile/native unit tests, and a Linux `.deb` build with dependency checks; it does not provide
OCR/CLIP weights or test Apple Vision/Windows OCR.

## 0.4 checks

### Meaning search and Ask

```bash
export MNEMOTECA_TEXT_DIR="/absolute/path/to/app-data/models"   # text-bge-small.onnx + tokenizer
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml relevance -- --nocapture --test-threads 1
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml meaning_search -- --nocapture
```

The relevance run prints a per-query table. Record MRR and recall@3 for both the keyword subset and
all queries; a drop in the keyword subset is a regression. In the app, ask a question whose answer is
in one file and check the quote is verbatim and the source opens. Ask something your files do not
answer: the result must be "Not found in your library". With a local model enabled, check the
summary cites only numbered sources, and that a non-loopback endpoint is refused.

### Live watching (manual)

With a watched shelf open in the app: create a file with a unique word, wait ~5 s, search for it;
edit it and search for the new word; delete it and confirm the card disappears after the next
coalesced scan. Turn *Watch for changes* off in the shelf's Rules and confirm a new file is not
picked up until *Index*. Start a manual index while a watched refresh is pending: they must not run
at the same time. On the Windows run recorded for 0.4, a new file was searchable after 10 s.

### Driving the real app (Windows)

WebView2 accepts a debugging port, so the native app can be scripted like a browser:

```bash
pnpm dev   # the debug build loads the UI from :1420
WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333 src-tauri/target/debug/mnemoteca.exe
# then: playwright-core chromium.connectOverCDP("http://localhost:9333")
```

The app uses the real `%APPDATA%\com.mnemoteca.desktop` (and WebView2 data under `%LOCALAPPDATA%`);
move or delete both after a test run. The 0.4 run on Windows 11 indexed a fixture shelf (Markdown,
email, notebook, text, a receipt photo and an image-only PDF), found the email, the scanned PDF's
words via Windows OCR, an invoice by meaning ("what did my computer cost"), answered a rent
question with the verbatim sentence, picked up a new file through the watcher, and logged no
console errors. The receipt photo (the small, low-contrast sample image) yielded **no** recognised
text from Windows OCR or PaddleOCR; it was found only by its file name. Use a sharp, high-contrast
photo of text when checking photo OCR, and confirm the inspector shows an OCR engine badge rather
than inferring recognition from a search hit.

### Privacy and data

Forget a file and search the raw `library.db` bytes for one of its unique words (a unit test does
this automatically). Toggle *Keep photo locations* off and rescan: GPS must be gone from the
inspector and `has:gps`. Back up, add a shelf, restore, relaunch: the shelf must be gone and a
`library.before-restore-*.db` present. Diagnostics must contain no paths or file names.
Logged panics are message, location and thread only, with quoted text blanked (a unit test feeds
one a parser-style message holding file text).

### Language, marks and result shortcuts (manual)

In Settings, choose *Español*: the sidebar, open view, dates, counts and toasts switch at once,
the view you were on stays open, and the choice survives a restart. On desktop, the tray menu
reads *Abrir Loci / Búsqueda rápida… / Salir*. Back to *Same as the system*.

Search for two words that occur several times in one long file. The result says "N more
passages"; opening it marks every occurrence, `↑`/`↓` beside the counter step through them and
scroll each into view, accented and unaccented spellings both marked. From Ask, opening a source
marks the quoted sentence. With a result selected in the list, `Ctrl/⌘+Enter` opens the file in
its app, `Ctrl/⌘+Shift+Enter` reveals it and `Ctrl/⌘+Shift+C` copies its path (toast).

## Optional model-enabled checks

The normal suite should not require model downloads. The two inference tests return early when
their environment variable is missing. Consequently, a “passed” default test summary can include
a skipped inference path. When a variable is set, the requested models must load or the test fails.
Run with `--nocapture`, inspect for “skipping”, and treat an early return as **not verified**, even
when the runner exits successfully.

Download models through **native Settings → Recognition** first. Model weights are not in the
installer. Paddle’s bundle is 13,712,535 bytes (about 13 MiB): PP-OCRv4 detection plus English
PP-OCRv3 recognition. CLIP’s bundle is 155,845,627 bytes (about 149 MiB): quantized ViT-B/32 vision
and text ONNX files plus the tokenizer. The test variables below are not desktop runtime settings
and do not perform downloads.

Expected files in the model directory:

```text
paddle-det.onnx
paddle-rec-en.onnx
clip-vision.onnx
clip-text.onnx
clip-tokenizer.json
```

```bash
export MNEMOTECA_PADDLE_DIR="/absolute/path/to/app-data/models"
export MNEMOTECA_CLIP_DIR="$MNEMOTECA_PADDLE_DIR"

cargo test --manifest-path crates/mnemoteca-core/Cargo.toml \
  reads_rendered_text_when_models_are_present -- --nocapture
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml \
  matching_caption_scores_higher_than_unrelated_text -- --nocapture

# Optional: run the whole engine suite with both model variables set.
cargo test --manifest-path crates/mnemoteca-core/Cargo.toml -- --nocapture
```

The Paddle test reads a rendered “HELLO” image. The CLIP test compares a rendered receipt’s matching
caption against an unrelated landscape caption. These are narrow sanity checks, not OCR accuracy
benchmarks or proof of reliable semantic retrieval. They also use the bundled Inter font fixtures.

Downloads verify newly fetched bytes against pinned SHA-256 hashes before renaming partial files.
Cached readiness also verifies expected file size and SHA-256 before declaring the bundle ready.
Include failed/interrupted downloads and a damaged cache in manual QA. No download-cancellation UI
is promised.

## Native manual QA

Before a release, perform and **record** a pass on macOS, Windows and Linux where supported. A Linux
compile does not validate the platform-gated native OCR modules. Use a disposable shelf and app-data
profile so destructive/privacy checks do not affect a real library.

### Window and interaction

1. Launch with `pnpm tauri dev`, then repeat essential checks in a packaged build. Verify title-bar
   dragging, minimize/maximize/close, minimum size and scrolling at narrow desktop sizes.
2. Add a shelf through the native folder picker and by dragging a folder onto the window. Confirm
   progress, counts, errors and the resulting cards. Cancel a larger run; inspect partial updates
   and confirm missing-file deletion was not swept on cancellation.
3. Reindex after changing and deleting fixture files. Confirm no duplicated cards/passages and that
   a completed pass removes absent cards. Remove a shelf and confirm its active records disappear
   while original files remain untouched. File changes are not watched automatically.
4. Search a known document phrase and filename-only fixture; exercise result arrows, Enter, Escape,
   shelf/kind filters and the command palette (`⌘K` / `Ctrl+K`). Test keyboard focus and overlay
   dismissal; do not assume a type-check proves accessibility.
5. Open photo and document inspectors: check previews, OCR engine, visual badge, source path,
   metadata, text, copy path, Open file and Show in folder. The reading pane is a preview, not a
   full-fidelity document renderer.
6. Enable OS reduced motion; check both Framer Motion and CSS transitions. Check visible focus,
   readable contrast on glass surfaces, loading/error states and missing/broken image previews.

### Extraction and exact coverage

Use fixtures containing a known unique phrase in `.md`, `.docx`, `.pptx`, `.xlsx`, `.odt`, `.epub`,
RTF, HTML and a text-layer PDF. Verify content search, not just a card/icon. Include a scanned PDF:
it must not appear to have been OCR’d. Include CSV/TSV, SVG, unknown text-like data, a printable-string
binary, an opaque binary, audio/video and a ZIP with known entry names and a text member. ZIP search
should find member names and member text, but not text inside nested archives or binaries. TAR/7z/RAR
should not be represented as parsed archives.

Test files just above/below the 24 MiB ordinary-file and 64 MiB image limits; over-limit files can
be skipped entirely. Test an Office content entry over 12 MiB, hidden files/folders, known skipped
build/system directories, symlinks and a file below the depth-16 traversal limit. Account for walk
and permissions failures separately from format support. Card totals are not raw filesystem totals;
passage totals can include fallback names; source-byte totals are not database/model disk usage.

### OCR tier matrix

| Environment | Required check |
|---|---|
| macOS | With Paddle weights absent and Tesseract unavailable, read a clear English text image through Apple Vision. Check the actual per-card engine badge. Test an installed supported non-English language, undecodable/no-text input and orientation. Record OS/runtime availability. |
| Windows | With Paddle weights absent and Tesseract unavailable, read through Windows Media OCR. Test profile language-pack availability, non-ASCII paths, worker-thread execution, rotated/high-resolution photos and a recognition failure. Restart after language-pack changes. |
| Linux | There is no native tier. With no weights or Tesseract, index a text image as a filename/metadata card without a false OCR badge. Download Paddle and reindex; verify actual English text search and `paddleocr` metadata. |
| Tesseract fallback | On a test profile without a successful earlier tier, install a system `tesseract` plus English data and verify a real `tesseract` result. The command uses `-l eng --psm 3`. Repeat with missing executable/language data and verify graceful no-text behavior. |

The facade attempts native → loaded Paddle → system Tesseract and keeps the first nonempty usable
text. A preferred engine shown in Settings is not proof that it read a specific file. Native
availability and successful recognition differ. Where a native engine is ready, the current UI
hides the Paddle download button; when only Tesseract is ready, absent Paddle weights can still be
downloaded explicitly. There is no user-facing forced-engine selector or OCR toggle.
Use controlled test profiles/direct engine tests for tier isolation rather than claiming an
unimplemented setting. Model installation alone does not backfill OCR; reindex the shelf.

Built-in raster decoding covers JPEG/PNG/GIF/WebP/BMP/TIFF. Check HEIC/HEIF, AVIF and ICO separately:
image classification does not guarantee built-in dimensions, Paddle recognition, CLIP or preview;
native codec behavior may differ. OCR output is not an accuracy guarantee.

### CLIP and EXIF

1. Before downloading CLIP, verify native Settings reports it absent and new photos do not receive
   invented visual vectors. Download with progress, then embed existing image cards. Verify real
   stored vectors, the inspector’s visual badge and the embedded count. The backfill default is at
   most 5,000 missing images per invocation; repeat if needed.
2. Use a receipt photo and a landscape with unrelated filenames; query visual phrases that cannot
   match fixture text. Confirm similarity results genuinely come from CLIP, not filename hits.
   Repeat offline after restart. Record ambiguous/failed matches rather than promising accuracy.
3. Add another decodable image and reindex after CLIP is installed; confirm it is embedded. Test an
   unsupported/damaged image and a removed source path during backfill without counting them as
   successful embeddings. CLIP center-crops and limits queries to 77 tokens.
4. Use a JPEG with camera/lens, ISO, shutter/aperture/focal length, capture time, GPS and orientation.
   Compare dimensions and metadata against the fixture. Camera/exposure words should be searchable;
   GPS/capture time are stored/displayed, not dedicated geographic/date search fields. Verify a
   photo without EXIF remains usable and malformed metadata does not crash the run.

### Privacy and persistence

Check outbound traffic during native startup, indexing and searching with no download requested;
then explicitly request a model and verify the expected Hugging Face/redirect download traffic.
Repeat indexing/search offline with cached models. This is a measured QA observation, not a claim
that the application contains no network client. The optional downloader is a network client.

Confirm original-file contents/metadata remain unchanged. Inspect `library.db` and WAL/SHM files:
extracted text, absolute paths, EXIF capture time/GPS and embeddings are local but unencrypted.
Rounded on-screen coordinates do not redact stored GPS. There is no EXIF opt-out or secure deletion
guarantee; protect captures, database copies and backups. Shelf removal is logical deletion, not
forensic erasure. Check persistence after restart, and distinguish it from the browser fixture’s
simulated state.

## Browser visual review and demo capture

`pnpm dev` / `pnpm preview` use a sample library. Search uses fixture text and hand-authored visual
tags, not CLIP; native folder/file operations, downloads, indexing and embedding are not executed.
Review the demo for accurate sample counts and explicit simulated status. Demo photo/EXIF fixtures
may be fictional and illustrative, not verified capture provenance. Do not describe the screencast
as native engine evidence.

For the screenshot script (Chromium defaults to `/usr/bin/chromium`; override with `CHROMIUM`):

```bash
pnpm build
pnpm preview --host 0.0.0.0  # keep running in a separate terminal
BASE="http://localhost:4173/" OUT="$PWD/docs/screenshots" node scripts/shots.mjs
```

The capture sequence runs from `01-library.png` to `16-quick-look.png` (Quick Look on a PDF from
the wall). Keep filenames aligned with `scripts/shots.mjs` as the sequence evolves.
`scripts/demo.mjs` records the browser interaction video (wall → Quick Look → visual search →
EXIF → keyboard → indexing → workflow) and needs `ffmpeg` on the `PATH` to encode it. The
[`demo.mp4`](demo.mp4) in the repository predates the 0.4 redesign; re-record it with the script
before publishing it as current. Screenshots and video are
visual review assets, while automated assertions live in `pnpm test:ui` and `native-smoke.py`.
Broader real-file, model-quality, and cross-platform end-to-end coverage remain future work.

## Saved searches, workflows and daily-photo QA

In the **native app**, create two indexed shelves containing the same phrase and different file
kinds. Save a phrase with a shelf and type filter, restart, then recall it: all three values must
survive and results must stay inside the chosen scope. Repeat with the same phrase under another
scope/type; these are distinct saved searches. Remove a referenced shelf and verify a warning,
not silent fallback to all shelves. Exercise corrupt/unavailable local storage and forgetting a
search. Saved phrases themselves are local sensitive data, unlike the intended query-free history.

For each workflow, explicitly choose the shelf; nothing should run just by opening the workspace.
Inspect pending/running/completed/failed/cancelled/skipped steps against the real operation result.
Refresh should report new/updated/skipped/removed/error counts, support cancellation during the
scan and reload partial state. Navigate away while a run is active and return: this is the same
in-session operation, not a new run or automatic restart. Reload/relaunch with a stored “running”
entry: history should mark it interrupted and **not resume it**.

Find must preserve shelf/type scope and per-file result order; confirm empty results are a valid
completion. Build a photo index must require an **already installed** CLIP model, run only on the
selected shelf and leave the other shelf’s missing vectors untouched. Already embedded photos are
not recomputed by this backfill; zero newly embedded is valid. Settings’ **Embed photos** remains
library-wide. Backfill defaults to at most 5,000 missing cards per pass. Workflows have no photo/find
cancel control and never download weights or create schedules. Test operation conflicts and failure
outcomes and inspect step results directly.

Run history keeps the most recent 12 metadata entries in webview local storage: recipe, shelf
identity, timestamps, status and summary. It does not persist result bodies or intentionally persist
queries/paths, but failure summaries may include error details; inspect this before sharing a
profile. History is not an encrypted/redacted audit log or a persistent job executor. Verify local
storage warnings and distinguish session-only history from durable records.

For daily selection, use the same recent-card set on the same local day in different order: the
featured photo should be stable. Confirm preference for photos with excerpts/annotations, the
newest-modified fallback when no photos exist, and that shelf selection changes the candidate set.
This is rendered day-based selection, not a background daily task; it is limited to cards supplied
by the recent-card APIs, not every photo in the library. Check camera dates near midnight separately
from local file-modified dates; EXIF wall-clock dates must not drift by viewer timezone.

## Assertion-based browser smoke test

With a current build and preview server already running:

```bash
pnpm build
# Separate terminal: pnpm preview --host 0.0.0.0
BASE="http://localhost:4173/" pnpm test:ui
# Optional executable override:
CHROMIUM="/absolute/path/to/chromium" BASE="http://localhost:4173/" pnpm test:ui
```

`pnpm test:ui` runs `scripts/ui-smoke.mjs`. It asserts sample disclosure, saved scope/type recall,
visual-result provenance/EXIF, workflow prerequisites, cancel/find/photo backfill/no-op behavior,
navigation during a run, persisted local history and layouts at 980 px and 390 px. These are real
client state-machine assertions **in sample mode**, not native index/OCR/CLIP tests. A 390 px browser
layout check does not imply a mobile app or override the native window’s minimum size. Record the
actual command output rather than inferring a passing result from the script’s presence.

## Linux native binary and packaging smoke

`src-tauri/scripts/package-linux.sh` builds a `.deb`, verifies executable dependencies with `ldd`,
checks for unresolved/dynamic ONNX Runtime dependencies and copies release artifacts with checksums.
It assumes the default statically linked ONNX build; leave `ORT_SKIP_DOWNLOAD` and
`ORT_LIB_LOCATION` unset. This packages the runtime, **not** the optional OCR/CLIP model weights.

```bash
bash src-tauri/scripts/package-linux.sh /absolute/path/to/release-output
```

`src-tauri/scripts/native-smoke.py` launches a real Linux Tauri binary through WebKit WebDriver and
asserts native commands, scoped search, image asset loading and error recovery. With verified cached
models supplied, it additionally exercises runtime model reload, backfill, visual retrieval and a
webview heartbeat during inference. It isolates app data and fixtures under its output directory.
It requires a display/Xvfb, `WebKitWebDriver` (Debian/Ubuntu: `webkit2gtk-driver`), Python Pillow,
and the system DejaVu font fixture; it is not a macOS/Windows native OCR pass.

```bash
xvfb-run -a python3 src-tauri/scripts/native-smoke.py \
  src-tauri/target/release/mnemoteca \
  --output /absolute/path/to/new-native-smoke-output \
  --models /absolute/path/to/verified-models
```

Use a fresh output directory for each run; omit `--models` for the no-model command smoke. The
optional `--download-ocr` flag makes a real outbound download attempt and records its outcome;
it is not required for a cached/offline smoke, and a failed network attempt must not be reported
as successful download coverage. Inspect `native-smoke.json`, `native-desktop.png` and
`webdriver.log`, including skipped/optional branches. These fixtures complement, rather than
replace, the full native UI/manual QA above.
