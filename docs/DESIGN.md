# Mnemoteca design

Mnemoteca looks like what it is: a private library, catalogued and printed for one reader. The
interface takes its decisions from printed matter, the catalogue, the folio, the index card, the
engraved frontispiece, rather than from the default look of web dashboards. This file is the
reference every screen is held to.

## Principles

1. **Paper and ink, not glass.** Surfaces are flat paper. Structure comes from hairline rules,
   margins and type, the way a page is built. No frosted glass, no blur behind panels.
2. **One hue.** Bronze is the only accent, with oxblood kept for stamps and destructive actions.
   Everything else is the warm neutral ramp of paper and ink. Shelves carry their bookcloth
   colours because they identify something real.
3. **Type does the work.** A deliberate pairing and a real scale: display sizes are much larger
   than body text, labels much smaller and spaced. Hierarchy comes from size, weight and space
   before boxes and borders.
4. **Real things, not decoration.** Images are actual historical engravings of libraries; charts
   draw the reader's own library; ornaments (fleuron, rules, stamps) come from bookmaking. A
   gradient appears only where it means light: the night lamp.
5. **Rules over cards.** Lists are ruled, like a ledger or an index. A card is used only for a
   thing that is a card (a catalogue card, a library card).
6. **Asymmetry with a grid.** Pages sit on a twelve-column measure with a wide main column and a
   narrow margin column for notes and figures, not rows of equal tiles.
7. **Calm, then quick.** Nothing moves without a reason; when something moves, it is short and
   eased like paper. Reduced motion is always honoured.

## Not allowed

These are review failures, not style preferences:

- Purple, indigo or blue-to-violet gradients; gradient text; neon glows.
- Glassmorphism or backdrop blur on content surfaces.
- Rows of identical feature cards; oversized rounded containers (radius above 10 px on a panel).
- A sans-serif used for everything; Inter as the interface face.
- Emoji as icons; generic icons where a specific one exists; one icon standing for two things
  (the old settings gear read as the theme's sun).
- Decorative blobs, aurora backgrounds, "glow" behind headings.
- Vague copy ("Supercharge your workflow"). Copy states what this library does for this reader.

## Type

| Role | Face | Notes |
|---|---|---|
| Display and reading | **EB Garamond** (OFL) | Mastheads, titles, quotations, folio text; old-style figures in running text. |
| Interface | **IBM Plex Sans** (OFL) | Controls, labels, metadata. Chosen for its archival, technical character and clear small sizes. |
| Figures and codes | **IBM Plex Mono** (OFL) | Call numbers, paths, counts in ledgers. |

Scale (px): 11 label · 13 UI · 15 body · 19 lead · 28 section · 44 title · 72 masthead. Labels are
11 px, uppercase, tracked 0.14 em. Reading measure is 60 to 70 characters.

## Colour

Paper `#F6F1E7`, card `#FDFAF3`, rule `#E3DACA`, ink `#1C1A17`, ink-2 `#3D3830`, ink-3 `#6E665A`,
bronze `#A9824B`, deep bronze `#866237`, oxblood `#9B3D30`. Night inverts the ramp to warm ink-dark
paper lit by one lamp; bronze lightens to `#D2A96E`. Text contrast is checked on the real
surface, never on a translucent one.

## Imagery

Engravings come from museum open-access collections under CC0 and are credited where shown:

- *Interior of a Library*, Daniel Marot the Elder, etching, published 1703 or 1712. The
  Metropolitan Museum of Art, Harris Brisbane Dick Fund, 1930. CC0.
  https://www.metmuseum.org/art/collection/search/426446
- *A Scholar in His Study ("Faust")*, Rembrandt van Rijn, etching, drypoint and burin, c. 1652.
  The Metropolitan Museum of Art, Gift of Henry Walters, 1917. CC0. Shown on Ask.
  https://www.metmuseum.org/art/collection/search/373045

They are prepared as printing plates: the ink lines are stored as a greyscale mask and printed in
the theme's ink, so the same plate reads as black ink by day and lamplit ink at night.

## Motion

Durations 150 to 450 ms, ease-out `cubic-bezier(.22,1,.36,1)`. Page turns between views,
highlights drawn like a pen stroke, stamps that land once. No hover bounces, no infinite loops
except a live indexing indicator.
