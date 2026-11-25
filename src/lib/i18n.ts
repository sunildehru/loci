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
  "welcome.title.before": "A library for your ",
  "welcome.title.em": "memory",
  "welcome.lede": "{app} reads the folders you choose and makes everything in them findable: by words, by meaning, by what a photo shows.",
  "welcome.local.title": "It stays on this computer",
  "welcome.local.body": "No account, no sync, no telemetry. The index is one file in the app’s data folder.",
  "welcome.readonly.title": "Your files are only read",
  "welcome.readonly.body": "Nothing is moved, renamed or changed. Forgetting a file removes it from the index, not from the disk.",
  "welcome.shelf.title": "Start with one folder.",
  "welcome.shelf.choose": "Choose a folder…",
  "welcome.shelf.drag": "or drag one onto this window",
  "welcome.watch.title": "It keeps up",
  "welcome.watch.body": "Shelves are watched while the app is open; edits appear without rescanning.",
  "welcome.rules.title": "You decide what is read",
  "welcome.rules.body": "Leave out patterns, respect .gitignore, keep or drop photo locations, per shelf.",
  "welcome.find.title": "Three ways to find things.",
  "welcome.models.lead": "Optional models make search smarter. Each is downloaded once, on request, and runs on this computer:",
  "welcome.models.open": "Open Recognition settings",
  "welcome.skip": "Skip",
  "welcome.close": "Close",
  "welcome.back": "Back",
  "welcome.continue": "Continue",
  "welcome.start": "Start reading",
  "cur.tags": "Tags",
  "cur.addTag": "Add a tag…",
  "cur.addTagLabel": "Add a tag",
  "cur.removeTag": "Remove tag {tag}",
  "cur.margin": "Margin",
  "cur.saving": "Saving…",
  "cur.saved": "Saved",
  "cur.searchable": "Searchable",
  "cur.notePlaceholder": "Why this matters, who it is from, what to do with it…",
  "cur.collections": "Collections",
  "cur.newCollection": "New collection",
  "cur.nameIt": "Name it…",
  "cur.newCollectionLabel": "New collection name",
  "cur.related": "Related",
  "cur.noRelated": "Nothing closely related yet.",
  "otd.title": "On this day",
  "otd.note": "{date}, in earlier years",
  "otd.yearAgo": "a year ago",
  "otd.yearsAgo": "{n} years ago",
  "theme.system": "Theme: follows your system",
  "theme.night": "Theme: night reading room",
  "theme.light": "Theme: daylight",
  "theme.change": "click to change",
  "search.syntax": "Search syntax",
  "search.syntaxFoot": "Plain words must all appear; if none match together, files with any of them are shown. Filters combine.",
  "search.showing": "Showing",
  "search.remove": "Remove {label}",
  "search.didYouMean": "Did you mean",
  "search.relaxed": "No file holds every word, so files with any of them are shown.",
  "search.foundBy": "Found by {channel}",
  "rules.freshness": "Freshness",
  "rules.watch": "Watch for changes",
  "rules.watchHint": "Re-read edited, added and removed files while the app is open.",
  "rules.gitignore": "Respect .gitignore",
  "rules.gitignoreHint": "Skip what .gitignore and .ignore files exclude.",
  "rules.size": "Skip files larger than",
  "rules.sizeHint": "0 keeps the default (24 MB, photos 64 MB).",
  "rules.privacy": "Photo privacy",
  "rules.gps": "Keep photo locations",
  "rules.gpsHint": "GPS from EXIF, for the Places map and has:gps.",
  "rules.round": "Round locations to ~1 km",
  "rules.roundHint": "Stores two decimal places instead of the exact point.",
  "rules.camera": "Keep camera details",
  "rules.cameraHint": "Camera, lens and exposure; searchable when kept.",
  "rules.leaveOut": "Leave out",
  "rules.unsaved": "Unsaved changes",
  "rules.saved": "Saved",
  "rules.saving": "Saving…",
  "rules.save": "Save rules",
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
