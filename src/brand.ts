/**
 * Every user-facing string that carries the brand lives here.
 * Renaming the product is a change to this file, not a refactor.
 */
export const brand = {
  name: "Mnemoteca",
  short: "Mnemoteca",
  tagline: "A library for your memory",
  etymology: "mnēmē (memory) + thēkē (repository) — Greek",
  cli: "mno",
  version: "0.1.0",
  strings: {
    searchPlaceholder: "Search your library — a phrase, a filename, a half-memory…",
    emptyLibraryTitle: "Your shelves are empty",
    emptyLibraryBody:
      "A shelf is a folder Mnemoteca can read: notes, papers, code, PDFs. Point it at one and everything inside becomes searchable, offline, on this machine.",
    addShelf: "Add a shelf",
    indexing: "Reading your shelf…",
    noResults: "Nothing on the shelves matches that yet",
    openFile: "Open file",
    reveal: "Show in folder",
  },
} as const;
