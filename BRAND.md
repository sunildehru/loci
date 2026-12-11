# Mnemoteca — brand guide, 0.4

> *mnēmē* (memory) + *thēkē* (repository). The suffix is the one in *bibliothēkē* — a library.

**Tagline:** A library for your memory.

**Alternate:** Your archive, finally navigable.

## Positioning and claims

Mnemoteca is a private, local-first library for files you choose to index. It is a librarian’s index,
not a chatbot: read documents, rediscover photographs and return to the source. The 0.3 story is
**a personal reading room with local recognition**, not “everything understood automatically”.

Say “index files in your connected folders” rather than “reads every file on your machine”. A card
can be searchable by filename without readable content. Explain skipped files, unsupported formats
and model requirements where they matter. “Offline indexing and search” is accurate; “no network
client” is not, because explicit optional model downloads contact public hosts.

Photo OCR prefers native OS recognition, then optional downloaded Paddle weights (about 13 MiB,
English recognition), then system Tesseract. The code ships with the app; Paddle weights do not.
CLIP photo similarity is a real optional model route (about 149 MiB), separate from deterministic
text-search sketches. Do not call document search a learned sentence transformer, or similarity
retrieval guaranteed understanding. Scanned PDFs are read through the same recognition chain (0.4). Transcription and
encrypted storage are not shipped; do not imply either.

“Private” describes local processing and the absence of account/sync/telemetry, not encryption or
redaction. EXIF capture time and GPS are retained in the local index; rounded display is not GPS
anonymization. Avoid “nothing leaves your machine” as an unconditional claim: model requests reveal
normal connection metadata, and opening a source launches an external application.

## Voice

- The curator, not the assistant. Precise, unhurried, quietly confident.
- Concrete nouns; no “revolutionary”, “supercharge” or generic “AI-powered” language.
- Address “you” and “your library”, not “users” or “solutions”.
- Separate “indexed”, “text recognized” and “visually embedded”. These are different states.
- Errors explain what happened, which step failed and what can be tried next.
- Demo animations and test badges illustrate fixture coverage rather than real-library accuracy.

## Name and vocabulary

| Context | Form |
|---|---|
| Product, window and docs | **Mnemoteca** |
| Repository and package identifiers | `mnemoteca` |
| Avoid | Mnemoteca™, MNEMOTECA, “the Mnemoteca app” |

The command line is `mnemoteca` (lowercase, as typed). Call it "the command line" or "the CLI";
its MCP mode is "the MCP server".

| Term | Meaning |
|---|---|
| **Shelf** | A connected source folder. Watched for changes while the app is open, unless its rules say otherwise. |
| **Chapter** | The story UI’s visual presentation of a shelf, not another storage entity. |
| **Card** | One indexed file; its content may be extracted or filename-only. |
| **Passage** | A searchable chunk, including fallback filename/metadata text. |
| **Memory of the day** | Deterministic day-based lead selected from recent cards. |
| **Workflow** | A fixed local recipe you run on demand, with operation-backed step states. |
| **Saved search** | A locally retained phrase with its shelf scope and file type. |
| **Visual index** | Stored CLIP image embeddings, not OCR text. |
| **Ask** (internally *Call*) | Answers quoted verbatim from your files, each with a numbered source. Never "the AI says". |
| **Margin** | A note you attach to a card. Searchable; survives re-reading the file. |
| **Collection** | Cards gathered by hand, or a *smart* collection kept filled by a saved search. |
| **Tidy** | Identical files and look-alike photos, shown side by side. It never deletes. |
| **Rules** | A shelf's choices: what to leave out, whether to watch, what photo metadata to keep. |
| **Night reading room** | The dark theme. "Daylight" for the light one. |

## Story UI

The library is an editorial reading room rather than a metrics dashboard. A dated masthead and
large greeting introduce a lead file; shelf chapters and a restrained timeline invite browsing;
a ledger keeps counts available without dominating the page. Photographs can lead with real imagery
and EXIF, while document leads use excerpts and typography. Do not imply that excerpts are generated
summaries. The recent timeline reflects file modification timestamps, not proven acquisition time.
The featured lead deterministically prefers annotated/excerpt-bearing photographs in the current
recent-card set for the local calendar day, falling back to the newest modified file when there are
no photos. It is not an exhaustive whole-library selection or background daily job. The current
browser greeting name is a fixed sample string; the native greeting has no sample name. Neither
is an account or identity feature.

Workflows are on-demand recipes, not schedules, bots or a general-purpose automation editor.
Show pending/running/completed/failed/cancelled/skipped steps according to actual operations, not
timers masquerading as successful native work. Recent runs are local metadata, not resumable jobs.
Saved searches retain scope/type as well as phrases; never silently broaden a missing shelf.

Search and inspectors remain utilitarian: clear filenames, source paths, engine badges, metadata
and visible actions. Keep a legible distinction between real native status and browser fixture
status. The browser demo uses hand-authored visual tags and simulated indexing/model operations,
not live OCR or CLIP inference. Fictional demo photographs and illustrative EXIF must not be
presented as verified capture provenance.

## Color

The current tokens live in `src/styles.css`; use them rather than historical palette values.

| Token | Hex | Use |
|---|---|---|
| Ink | `#15181D` | Primary text and buttons |
| Secondary ink | `#3A3F47` | Supporting text |
| Muted ink | `#6A6F78` | Metadata |
| Canvas | `#F4F1E9` | Warm parchment background |
| Paper | `#FBF9F4` | Working surface |
| Card | `#FFFDF8` | Card backgrounds |
| Line | `#E7E1D4` | Hairline separators |
| Bronze | `#A9824B` | Accents and selection |
| Deep bronze | `#866237` | Stronger accent text |
| Bronze soft | `#F1E7D4` | Selected/highlight surfaces |
| Oxblood | `#7A2E2E` | Errors and destructive actions |
| Moss | `#5B7A5E` | Positive status |

Check text and focus contrast directly on translucent glass surfaces. Bronze is primarily an accent; do not assume every tint is safe for
small text. Color must not be the only indication of selection, recognition or errors.

## Typography and logo

**EB Garamond** supplies headlines, featured titles and display numerals. **Inter Variable / Inter**
handles body text, controls and metadata. Use system monospace for paths, code and times. Display
serifs should feel editorial, not ornamental; long paths need truncation with a way to inspect or
copy the original.

The logo is an alcove of the memory palace: a keystoned arch over a softly lit niche, two gilt-banded
volumes standing in it and a third leaning against the arch, the memory that refuses the grid, all on
a shelf line. The art of memory placed what it kept in the niches of an imagined building; the mark
is one such niche. It is drawn in gold on a lamp-lit ink rounded square (the night room's palette), in
the app icon and in the sidebar alike, so it does not invert with the theme. Preserve clear space
equal to one volume's width; the arch must stay legible at 16 px, where the bands drop out.
The mark is `src/components/Logo.tsx`; the 1024 px icon master is rendered from it, and
`pnpm tauri icon` generates `src-tauri/icons/` and `public/favicon.png` from that master.

## Light-glass surfaces

Light glass means **translucent parchment**, not a glossy dark dashboard. The shared tokens use
white-to-warm-white gradients, a lit top edge, a quiet bronze-gray border, soft shadow and a
`blur(20px) saturate(1.35)` backdrop. Strong surfaces use greater opacity for readable controls.
Retain paper-like cards and hairlines; use glass to establish hierarchy around navigation, panels
and overlays rather than burying every surface under blur.

Radius tokens range from 5 to 14 px. Maintain whitespace, restrained depth and a stable reading
surface behind animations. Check how glass degrades when backdrop filtering is unavailable.

## Motion

Motion explains cause and effect rather than decorating the archive. Shared presets in
`src/lib/motion.ts` include a 320 ms view entrance, 35 ms list stagger, spring inspector
(stiffness 380, damping 34, mass 0.9), and a soft-spring palette entering from scale 0.97.
Story sections use restrained rises/fades; count-ups and progress show changing state.

Respect `prefers-reduced-motion`: Framer Motion is wrapped in `MotionConfig reducedMotion="user"`
and CSS includes a reduced-motion override. Confirm the result manually; do not promise every
transition is literally instantaneous. Animation must never be the sole evidence that indexing,
a download or model inference actually completed.

## Review assets

The browser capture set is `docs/screenshots/01-library.png`, `02-search.png`, `03-inspector.png`,
`04-document.png`, `05-palette.png`, `06-indexing.png`, `07-settings.png` and the workflows review
`08-workflows.png` (visual layout board in `docs/brand-board.png`). Keep the sequence aligned with `scripts/shots.mjs`. `docs/demo.mp4` is a browser
sample interaction recording. Use sanitized data in captures; real paths and EXIF/GPS can disclose
private information. Native behavior requires the separate QA pass in `docs/TESTING.md`.

## 0.4 voice notes

- Ask answers *quote*; they do not *say*. Write "From your files" above quotes, never "Answer:" or
  an assistant persona. A local summary is labelled with the model's name and "on this computer".
- Meaning search is "finds passages by meaning", not "understands your files".
- Deleting language is exact: *forget* removes a card from the library; files are never deleted by
  Mnemoteca. Tidy shows copies; it does not clean up.
- Night is a reading room by lamplight: warm walnut and bronze, never pure black or blue-grey.
