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
