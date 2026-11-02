# Mnemoteca — brand guide

> *mnēmē* (memory) + *thēkē* (repository). The suffix is the one in *bibliothēkē* — a library.

**Tagline:** A library for your memory.
**Alternates:** Remember everything. Find anything. / Your archive, finally navigable.

## Positioning

Mnemoteca is the private library for everything a person has read, saved, written and coded. It is
local-first, offline and calm — a librarian's index, not a chatbot. It competes with "second brain"
apps on a single promise: *nothing leaves your machine, and you can still find anything.*

## Voice

- The curator, not the assistant. Precise, unhurried, quietly confident.
- Concrete nouns. No hype words ("revolutionary", "supercharge", "AI-powered").
- "You" and "your library" — never "users" or "solutions".
- Errors explain what happened and what to do next.

## Name usage

| Context | Form |
|---|---|
| Product, app window, docs | **Mnemoteca** |
| Never | Mnemoteca™, MNEMOTECA, "the Mnemoteca app" |
| Command line | `mno` (e.g. `mno find "outage prediction"`) |
| Repository / org | `mnemoteca` |

## Vocabulary

| Term | Meaning |
|---|---|
| **Shelf** | A connected source folder |
| **Card** | One indexed item (a document, note, or file) |
| **Passage** | A chunk of a card — the unit of search |
| **Call** | A retrieval: a result or an assembled answer (roadmap) |
| **Margin** | A note you attach to a card (roadmap) |

## Colour

| Token | Hex | Use |
|---|---|---|
| Ink | `#14213D` | Text, primary buttons, logo tile |
| Parchment | `#F7F5F0` | App background |
| Paper | `#FFFDF8` | Cards, panels, inputs |
| Bronze | `#B08D57` | Accents, highlights, active states |
| Oxblood | `#7A2E2E` | Errors, destructive actions |
| Stone | `#8A8578` | Secondary text, metadata |

Contrast: Ink on Parchment 13.6:1, Stone on Parchment 4.6:1, Bronze on Paper 3.1:1 (large text and
accents only), Oxblood on Paper 7.4:1.

## Typography

- **Display:** EB Garamond — headlines, card titles, numerals in stats.
- **Interface:** Inter — labels, body, metadata.
- **Code and paths:** system monospace (`ui-monospace`, SF Mono, Menlo).

## Logo

A shelf of four book spines, one leaning, resting on a shelf line, in bronze on an ink rounded
square. It reads at 16 px and at 1024 px. Clear space equals the width of one spine.

Files: `src-tauri/icons/icon.png` (1024), plus the generated platform icons.

## Surfaces

Parchment background, paper surfaces, 1 px hairlines in `#E3DDCD`, 10 px radii, and shadows that
stay under 14% opacity. A 3.5% paper grain sits over the whole window.

## Motion

Motion explains cause and effect; it never decorates. Every transition has one job:

- **Navigation** — the view fades and rises 8 px (320 ms). The sidebar's active pill slides between
  destinations with a spring, so location feels continuous.
- **Inspector** — slides in from the right on a spring (380/34); content crossfades behind it.
- **Lists** — children enter in a 35 ms stagger, 12 px rise.
- **Selection** — filter pills and the result accent share a layout animation, so the highlight
  travels rather than jumping.
- **Palette** — scales from 0.97 with a soft spring over a blurred scrim; closes in 150 ms.
- **Feedback** — count-ups ease out over ~0.9 s, progress bars tween, toasts spring from the bottom.

Springs settle in 250–450 ms. Nothing loops except the indexing pulse and the empty-state rings.
`prefers-reduced-motion` collapses every animation to an instant state change.
