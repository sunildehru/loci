// Interface strings, by locale. English is complete and is the fallback for
// any key a translation has not covered yet; adding a language means adding
// one catalog below (see CONTRIBUTING.md). Strings with {name} placeholders
// are filled by t(key, { name }).

const en = {
  "nav.library": "Library",
  "nav.search": "Search",
  "nav.ask": "Ask",
  "nav.timeline": "Timeline",
  "nav.collections": "Collections",
  "nav.tidy": "Tidy",
  "nav.workflows": "Workflows",
  "nav.settings": "Settings",
  "nav.group.read": "Read",
  "nav.group.browse": "Browse",
  "nav.group.keep": "Keep",
  "shelves.title": "Shelves",
  "shelves.everything": "Everything",
  "shelves.add": "Add a shelf",
  "shelves.empty": "No shelves yet. Point {app} at a folder.",
  "storage.here": "On this machine",
  "storage.note": "{passages} passages · {shelves} shelves",
  "skip": "Skip to content",
  "ask.eyebrow": "Call · ask your library",
  "ask.title.before": "What would you like to ",
  "ask.title.em": "remember",
  "ask.lede": "Answers are sentences quoted from your own files, each with its source. Nothing is invented.",
  "ask.within": " Asking within {shelf}.",
  "ask.placeholder": "Ask in your own words…",
  "ask.label": "Question",
  "ask.go": "Ask",
  "ask.reading": "Reading",
  "ask.try": "Try",
  "ask.fromFiles": "From your files",
  "ask.summary": "Summary · {model} on this computer",
  "ask.notFound": "Not found in your library.",
  "ask.notFoundHint": "No passage answers that directly. You can still search for the words, or ask differently.",
  "ask.searchInstead": "Search instead",
  "ask.sources": "Sources",
  "ask.source": "Source {n}",
  "timeline.eyebrow": "Your library through time",
  "timeline.title": "Timeline",
  "timeline.lede": "Files by the month they were made: photographs by when they were taken, everything else by when it last changed.",
  "timeline.months": "Months",
  "timeline.places": "Places",
  "timeline.empty": "Nothing dated yet. Add a shelf and its files will line up here.",
  "timeline.files": "files",
  "timeline.photos": "photographs",
  "places.empty": "No photograph in this view kept a location.",
  "places.emptyHint": "Locations come from camera GPS, when a shelf's privacy rules keep it.",
  "places.note": "Drawn offline from your photos' coordinates: no map tiles, nothing requested from the network.",
  "collections.eyebrow": "Gathered by you",
  "collections.title": "Collections",
  "collections.lede": "Files you put together by hand, or a saved question that keeps itself up to date. Files stay where they are.",
  "collections.new": "New collection",
  "collections.namePlaceholder": "Name, e.g. Taxes 2024",
  "collections.queryPlaceholder": "Optional: keep it filled with a search, e.g. receipt year:2024 kind:image",
  "collections.smartHint": "A smart collection: always shows what the search finds.",
  "collections.manualHint": "A manual collection: add files from the inspector.",
  "collections.cancel": "Cancel",
  "collections.create": "Create",
  "collections.empty": "No collections yet.",
  "collections.emptyHint": "Start one here, or from any file's inspector under “Collections”.",
  "collections.rename": "Rename",
  "collections.delete": "Delete collection",
  "collections.smartEmpty": "Nothing matches this search right now.",
  "collections.manualEmpty": "Empty. Open any file and add it from the inspector.",
  "tidy.eyebrow": "Tidy",
  "tidy.title": "Copies and look-alikes",
  "tidy.lede": "Files with identical bytes, and photographs that look the same after resizing or re-saving. Nothing is deleted here: open the folder and decide.",
  "tidy.identicalSets": "identical sets",
  "tidy.heldByCopies": "held by extra copies",
  "tidy.lookalikeSets": "look-alike photo sets",
  "tidy.empty": "Nothing doubled up.",
  "tidy.emptyHint": "Scanned files are compared by their bytes and photographs by a perceptual fingerprint.",
  "tidy.identical": "Identical files",
  "tidy.lookalike": "Look alike",
  "tidy.oldest": "Oldest",
  "tidy.largest": "Largest",
  "tidy.show": "Show in folder",
} as const;

export type MessageKey = keyof typeof en;
type Catalog = Partial<Record<MessageKey, string>>;

const catalogs: Record<string, Catalog> = { en };

/** Best supported locale for a list of preferences ("pt-BR" falls back to "pt"). */
export function pickLocale(preferred: readonly string[], available = Object.keys(catalogs)): string {
  for (const tag of preferred) {
    const lower = tag.toLowerCase();
    if (available.includes(lower)) return lower;
    const base = lower.split("-")[0];
    if (available.includes(base)) return base;
  }
  return "en";
}

let active: Catalog = catalogs[pickLocale(typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language])];

export function setLocale(locale: string) {
  active = catalogs[pickLocale([locale])];
}

export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
  const template = active[key] ?? en[key];
  return template.replace(/\{(\w+)\}/g, (_, name: string) => (name in vars ? String(vars[name]) : `{${name}}`));
}

/** For tests and new catalogs: keys a catalog has not translated yet. */
export function missingKeys(catalog: Catalog): MessageKey[] {
  return (Object.keys(en) as MessageKey[]).filter(k => !(k in catalog));
}
