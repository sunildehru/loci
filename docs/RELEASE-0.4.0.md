# Loci 0.4.0 — release candidate

0.4 renames Mnemoteca to **Loci** and turns the search box into a library you can see and talk
to. Home is a wall of your files, each shown as what it is (a photo, a PDF's first page, a line
worth quoting, code, a table), under one field that searches or asks; `Space` gives any file a
Quick Look. Ask answers with sentences quoted from your files, meaning search finds passages
without shared words, a query language and chips make search precise, and Timeline, Places,
Collections, Tidy and Rediscover add new ways in. It also adds dark and light themes, live
watching, per-shelf privacy, a CLI and an MCP server. The data folder keeps its old identifier,
so an existing library opens unchanged. See the [changelog](../CHANGELOG.md) for everything.

**Installers** come from the tag-driven [release workflow](../.github/workflows/release.yml): Linux
(deb, AppImage), macOS (dmg) and Windows (nsis, msi) on a draft release with `SHA256SUMS.txt`.
They are unsigned unless the signing secrets are configured (below). Verify the checksum before
installing.

**Upgrading from 0.3** migrates the library in place (schema 1 → 4) on first launch and then
re-reads every file once (`index-v3`: content hashes for Tidy, cleaner scanned-PDF titles). A
library opened by 0.4 cannot be opened by 0.3 again; make a backup first if you may go back.

**First run:** the welcome explains what is kept and where, then *Add a shelf*. Optional models
are in Settings → Recognition: meaning (~34 MB), photos by look (~149 MB), and text in photos
(built into macOS and Windows; ~13 MB elsewhere). After downloading the meaning model, use
*Embed passages* once for files indexed before it.

## Evidence from this build

| Check | Result |
|---|---|
| Engine | 126 tests passed on Windows 11 (including property tests that feed every reader random and damaged bytes), without models and with real PaddleOCR, Windows Media OCR and bge-small loaded (CLIP not loaded in this run; its tests skip). rustfmt and `clippy -D warnings` clean. |
| Speed | Criterion benchmark, 5k cards / 20k passages: words 126 → 20 ms, words + filters 48 → 9.5 ms, words + meaning 269 → 33–37 ms. |
| Relevance | Keyword queries MRR 1.000, recall@3 1.000 (n=18). With bge-small, all queries MRR 0.958, recall@3 0.958 (n=24); keyword subset unchanged at 1.000. One meaning query is still missed and is left as a known gap. |
| CLI and MCP | 6 tests: arguments, read-only connection refuses writes, MCP handshake, tools, JSON-RPC errors. |
| Desktop shell | 8 tests (busy guard, loopback-only model endpoint, settings whitelist, staged restore, grounded prompt, tray labels, panic text and its redaction); fmt and clippy clean; debug build links on Windows with ONNX Runtime statically linked. |
| Interface | 122 unit and component tests (27 files), including catalog checks that hold Spanish to every key and placeholder, inspector match marking, the wall's file faces and Quick Look's keys; type-check and production build; the browser smoke suite covers saved scopes, workflows, query chips, did-you-mean, Ask, tags and notes, timeline and places, collections, tidy, theme, palette routing and 980/390 px layouts. |
| Native run, Windows 11 | Before the redesign, driven over WebView2's debugging port with a fixture shelf: first-run welcome, shelf add and scan (6 files, 4.0 s), email and notebook search, an image-only PDF found through Windows OCR, an invoice found by meaning only, an Ask answer quoting the rent sentence, persistence across restart, a new file picked up by the watcher in 10 s, no console errors. After the redesign, the app was used by hand on a real library, including PDF first pages drawn through the asset protocol. |

What the native run also showed, and what was fixed because of it: Escape did not skip the welcome
before focus entered it; scanned PDFs were titled "[page 1]"; a React ref warning from view
transitions; mixed path separators for shelves typed with `/`. And one correction to an early
reading of the run: the sample receipt *photo* produced no OCR text (it was found by its file
name). Photo OCR was not demonstrated with that image; use a sharp photo of text to check it.

Bugs found and fixed during 0.4 development that 0.3 users could have hit: **Windows OCR crashed
the app on the first photo** (a COM apartment torn down under a cached factory), typing straight
after `Ctrl+F` lost characters, and ten engine tests could not run on Windows at all.

## Signing

The workflow signs and notarises macOS builds when `APPLE_CERTIFICATE`,
`APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` and
`APPLE_TEAM_ID` are set; without them the app is ad-hoc signed, so macOS asks for a confirmation
on first launch instead of calling it damaged. Windows Authenticode signing and the in-app updater (which needs an update
key pair) are not configured; until they are, Windows SmartScreen will warn on first launch and
updates are manual.

## Limits before v1

- macOS (Apple Vision, the tray, the global shortcut) and Linux packaging compile in CI but were
  not exercised on devices for this candidate.
- The index is not encrypted; a file renamed *and* edited between scans becomes a new card;
  meaning search is English-first.
- Ask quotes are only as good as retrieval: a question whose answer spans several files may get
  partial quotes. "Not found" is the honest answer when retrieval finds nothing.
