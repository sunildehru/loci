# Loci — brand guide, 0.4

> *loci*: the places of the memory palace. Formerly Mnemoteca; the identifier
> `com.mnemoteca.desktop` is kept so existing libraries are found.

**Tagline:** A library for your memory.

**Alternate:** Your archive, finally navigable.

## Positioning and claims

Loci is a private, local-first library for files you choose to index. It is a librarian’s index,
not a chatbot: find documents, rediscover photographs and return to the source. The 0.4 story is
**a quiet library you can see and ask**, not “everything understood automatically”.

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
| Product, window and docs | **Loci** |
| Repository | `loci` (github.com/sunildehru/loci) |
| Crate, CLI and data-folder identifiers | `mnemoteca` (kept so existing libraries and scripts keep working) |
| Avoid | LOCI, Loci™, “the Loci app”, “Loci AI” |

The code is Apache-2.0; the licence does not cover the name or the mark (section 6), so forks
and other products should not present themselves as Loci.

The command line is `mnemoteca` (lowercase, as typed). Call it "the command line" or "the CLI";
its MCP mode is "the MCP server".

| Term | Meaning |
|---|---|
| **Shelf** | A connected source folder. Watched for changes while the app is open, unless its rules say otherwise. |
| **Card** | One indexed file; its content may be extracted or filename-only. |
| **Passage** | A searchable chunk, including fallback filename/metadata text. |
| **Wall** | Home: recent files shown as what they are, under the find-or-ask field. |
| **Quick Look** | A large preview over the page (`Space`), without opening the inspector. |
| **Workflow** | A fixed local recipe you run on demand, with operation-backed step states. |
| **Saved search** | A locally retained phrase with its shelf scope and file type. |
| **Visual index** | Stored CLIP image embeddings, not OCR text. |
| **Ask** (internally *Call*) | Answers quoted verbatim from your files, each with a numbered source. Never "the AI says". |
| **Margin** | A note you attach to a card. Searchable; survives re-reading the file. |
| **Collection** | Cards gathered by hand, or a *smart* collection kept filled by a saved search. |
| **Tidy** | Identical files and look-alike photos, shown side by side. It never deletes. |
| **Rules** | A shelf's choices: what to leave out, whether to watch, what photo metadata to keep. |
| **Dark** / **Light** | The two themes, designed as twins. "System" follows the OS. |

## The library wall

Home is the library itself, not a dashboard about it. Each file appears as what it is: a photo as
the photo, a PDF as its real first page, a document by a line worth quoting or as a printed page,
code as code, a spreadsheet as its first rows. Quoted lines are the file's own words, never
generated summaries. Tabs (everything, recent, photos, documents, rediscover) filter the same
wall; times are file modification times, not proven acquisition times. One field above it
searches, or asks when what you type reads like a question.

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

The tokens live in `src/styles/40-quiet.css` (the accent keeps its historical `--bronze` names).
Light and dark are twins: the same roles, tuned separately.

| Role | Light | Dark | Use |
|---|---|---|---|
| Ink | `#1D1C1A` | `#EFECE6` | Primary text |
| Secondary ink | `#4F4C46` | `#C8C4BC` | Supporting text |
| Muted ink | `#76726B` | `#98948C` | Metadata |
| Canvas | `#F6F5F2` | `#171615` | The page |
| Card | `#FFFFFF` | `#22211F` | Files on the wall, panels |
| Line | `#E5E2DB` | `#2E2C29` | Hairlines |
| Accent (terracotta) | `#B8562B` | `#E0794A` | The one accent: selection, focus, the active place |
| Error | `#B3261E` | `#F2867A` | Errors and destructive actions |
| Positive | `#2F8A5B` | `#5FC48F` | Done, healthy |

There is one accent and it means "here" or "this one". Check text and focus contrast on the real
surface; color is never the only sign of selection, recognition or errors.

## Typography and logo

The interface uses the **system face** (Segoe UI Variable on Windows, SF Pro on macOS), so Loci
feels native. **EB Garamond** (bundled, OFL) is the reading voice: the find field, quoted lines,
documents and answers. **Cascadia Code** / SF Mono set paths and code. Inter and IBM Plex were
retired in 0.4. Long paths are truncated with a way to inspect or copy the original.

The mark is a *locus*: a keystoned arch over three volumes, the third leaning against the arch,
the memory that refuses the grid, all on a shelf line. It is drawn in warm gold on an ink rounded
square, in the app icon and the rail alike, so it does not invert with the theme. Keep clear space
equal to one volume's width; the arch must stay legible at 16 px, where the bands drop out. The
mark is `src/components/Logo.tsx` (the launch animation draws the same paths in
`src/components/Launch.tsx`). The platform icons in `src-tauri/icons/` come from
`pnpm tauri icon <master.png>`, with a master rendered from that SVG on its tile; `public/favicon.png`
is the same mark.

## Surfaces

Flat and quiet: a plain canvas, white cards with a soft shadow for things that are things (files,
panels, dialogs), hairlines for everything else, and no backdrop blur. Content provides the
color: photos, pages, the accent. The full system and its ban list are in
[`docs/DESIGN.md`](docs/DESIGN.md).

## Motion

Motion says where something came from or went, then gets out of the way. Shared presets are in
`src/lib/motion.ts`: views settle in over 300 ms (a few pixels along the direction of travel) and
the old one fades in 120 ms; the inspector arrives on a spring (stiffness 380, damping 34); the
palette and Quick Look scale in from about 0.95. Wall cards rise in a short stagger; photos lean in
slightly under the pointer. Overscrolling stretches only the page you are on. The launch animation
lasts under a second and any key or click skips it.

Respect `prefers-reduced-motion`: Framer Motion is wrapped in `MotionConfig reducedMotion="user"`,
CSS has a reduced-motion override, and the launch animation does not play. Animation is never the
only evidence that indexing, a download or model inference actually completed.

## Review assets

The browser capture set is `docs/screenshots/01-library.png` to `16-quick-look.png`, produced by
`scripts/shots.mjs`; keep the two in step. The one-page summary of the mark, colours, type and both
themes is `docs/brand-board.png`. Use sanitized data in captures; real paths and EXIF/GPS
can disclose private information. Native behavior requires the separate QA pass in
`docs/TESTING.md`.

## 0.4 voice notes

- Ask answers *quote*; they do not *say*. Write "From your files" above quotes, never "Answer:" or
  an assistant persona. A local summary is labelled with the model's name and "on this computer".
- Meaning search is "finds passages by meaning", not "understands your files".
- Deleting language is exact: *forget* removes a card from the library; files are never deleted by
  Loci. Tidy shows copies; it does not clean up.
- Dark is warm charcoal with the same terracotta, never pure black or blue-grey.
