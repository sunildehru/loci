# Mnemoteca 0.3.0 — release candidate

**Installable artifact tested:** `Mnemoteca_0.3.0_amd64.deb` (Ubuntu 24.04 x86-64). It requires glibc 2.39 or newer, GTK 3 and WebKitGTK 4.1, and is an unsigned x86-64 test build. From the directory where you downloaded it:

```bash
sudo apt install ./Mnemoteca_0.3.0_amd64.deb
mnemoteca
```

Expected SHA-256: `3f0abea58854cabe7ead62d236c4bf86eab92007daae3b288d0f644a4c5d154c`.

**First run:** select Add a shelf, choose a folder, and let the first scan finish. Settings → Recognition shows engines available on this machine. Optional PaddleOCR (English, ~13 MiB) and CLIP (~149 MiB) download only on request. Run a shelf refresh to read previously indexed images after enabling OCR. Workflows → Build a photo index embeds previously indexed photos in the selected shelf; Settings also supports a library-wide backfill. Try an exact phrase from a document or a visual description such as “a paper receipt”. Save a useful search to keep the query, folder and file-type filter together.

## Evidence from this build

| Check | Result |
|---|---|
| Core unit/integration suite | 53 passed, with actual PaddleOCR and CLIP models loaded. Includes rendered receipt inference, real EXIF JPEG, scoped retrieval, cache migration, unchanged-file skips and model changes. Rustfmt and warning-as-error Clippy passed. |
| Frontend | 50 tests passed; TypeScript and production Vite build passed. Chromium end-to-end smoke passed: restored saved scopes, recipe prerequisites, cancellation, photo backfill/no-op, history on reload, visual hit/EXIF and 980/390 px layouts. |
| Tauri shell | Format/check and busy-guard test passed. Both the release executable and the binary installed by the `.deb` launched via WebKit WebDriver on Ubuntu 24.04. |
| Native recognition | An actual HTTPS OCR download succeeded; enabling it required no restart. The app recognized `TOTAL` and `11.75` in an image. The CLIP test used cached weights verified against pinned checksums, not another full download. A visual description retrieved the receipt. |
| Native workflow | The selected shelf returned the expected result even though the same phrase occurred in another shelf. Visual backfill returned zero for the unrelated shelf and one for the image shelf. A repeat scan skipped both unchanged files, with zero updates and zero embeddings. |
| Local data access | Originals were test fixtures. Their registered-shelf previews loaded; a PNG outside every registered shelf was denied. No user files were used for validation. |

The [demo](demo.mp4) and numbered [screenshots](screenshots) use the browser sample, which never indexes the visitor’s machine. The [native workflow screenshot](screenshots/native-linux-workflow.png) is from the actual desktop acceptance run. See [testing instructions](TESTING.md) and [incremental indexing semantics](../crates/mnemoteca-core/INCREMENTAL.md) to reproduce or inspect the checks.

## Limits before v1

- Windows and macOS have native OCR adapters in source. No installer or on-device OS OCR run was tested for either platform here. CI recipes are provided; signed installers and real-device QA remain release gates.
- Supported documents are content-indexed. Some other formats are searchable only by filename, path, metadata or recoverable strings. Image-only PDFs are flagged, not OCR’d page by page. Media is not transcribed. The [format table](../README.md) lists size and traversal limits.
- Runs are on demand. Closing the app interrupts work; a run can continue while navigating between views, not after quitting. No live folder watcher or scheduler is claimed.
- Local is not encrypted: stored excerpts, EXIF location, saved searches and embeddings are protected by the OS account, not a separate app password. Removing a shelf’s preview permission takes full effect after restart.
- The native tests used a small controlled corpus. Large-library performance, multi-language OCR accuracy, installer signing and macOS/Windows runtime coverage have not been established.
