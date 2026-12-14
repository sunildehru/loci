# Loci design

Loci is a tool you open to find something. Every screen is held to one question: does this
help someone find, recall or trust what they kept? The library is the interface; the chrome
recedes.

The direction came from looking at the tools people praise for feeling good to use: mymind (the
things you keep, shown as themselves, on a calm wall), Raycast (keyboard first, a list with a live
preview, confirmations that never interrupt) and Apple's own apps (restraint, light and dark as
equals). It replaced a print-inspired design (paper, engravings, serif everywhere) that looked
distinctive in screenshots but added friction to daily use.

## Principles

1. **Content first.** Show the files themselves: a photo as the photo, a passage as a quotation,
   code as code, a spreadsheet as a table. Figures about the library come second.
2. **One field.** Searching and asking start from a single field; a question is recognised and
   sent to Ask. The field says what Enter will do before you press it.
3. **Chrome recedes.** A 64 px rail for navigation, a 40 px title bar with only the view's name,
   search, theme and window controls.
4. **Colour means something.** One terracotta accent, taken from the arch mark, for selection and
   for the one thing that needs you. Shelf colours identify shelves. Everything else is neutral.
5. **Two voices of type.** The system's interface face (Segoe UI Variable, SF) for structure:
   titles, labels, controls. EB Garamond for what you read and type: search fields, quotations,
   passages, previews.
6. **Light and dark are twins,** built from the same tokens, neither an afterthought.
7. **Keyboard everywhere,** with the keys shown where the action is (preview actions, rail
   labels, palette).
8. **Motion explains.** Cards rise in as a page opens, a selection glides, the page area
   rubber-bands at its ends; the window itself never moves. Reduced motion is honoured.
9. **It behaves like a desktop app:** no browser context menu, the title bar drags the window,
   no browser reload or print keys.

## Not allowed

- Decoration that carries no information: ornaments, engravings, textures, decorative gradients.
- Glass, blur or translucency on content surfaces.
- Purple or blue-to-violet gradients, gradient text, glows.
- Rows of identical feature cards, or dashboards of numbers where the content could be shown.
- One icon standing for two things; generic icons where Lucide has the specific one.
- Spaced-capital eyebrow labels that repeat the title.
- Hard-coded interface text: every string comes from the catalog.

## Tokens

Light: canvas `#F6F5F2`, card `#FFFFFF`, ink `#1D1C1A`, secondary `#4F4C46` / `#76726B`, line
`#E5E2DB`, accent `#B8562B`. Dark: canvas `#171615`, card `#22211F`, ink `#EFECE6`, accent
`#E0794A`. Radii 4 / 6 / 8 / 12 px. Shadows are soft and short. The tokens live in
`src/styles/40-quiet.css`; the accent keeps its older `--bronze` names so every view follows it.

## Icons

[Lucide](https://lucide.dev) (ISC licence), 1.8 px strokes at 19 px in the rail.

## Identity

The arch mark (an alcove of the memory palace, see BRAND.md), the terracotta accent, the
shelves' colours, the serif voice of search and quotation, and Ask's promise made visible: every
answer is a sentence quoted from your own files, with its source.
