import { KINDS, type Kind } from './types';

export const SAVED_KEY = 'mnemoteca.saved-searches.v1';
export const MAX_SAVED = 24;
export type SavedSearch = { query: string; shelfId: number | null; kind: Kind | null };
export const searchKey = (s: SavedSearch) => JSON.stringify([s.query.trim().toLocaleLowerCase(), s.shelfId, s.kind]);

export function decodeSaved(raw: string | null): SavedSearch[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    return value.filter((s): s is SavedSearch => {
      if (!s || typeof s !== 'object' || typeof s.query !== 'string' || !s.query.trim() || s.query.length > 1000) return false;
      if (s.shelfId !== null && !(Number.isSafeInteger(s.shelfId) && s.shelfId > 0)) return false;
      if (s.kind !== null && !KINDS.includes(s.kind)) return false;
      const key = searchKey(s);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).slice(0, MAX_SAVED).map(s => ({ query: s.query.trim(), shelfId: s.shelfId, kind: s.kind }));
  } catch { return []; }
}

export function toggleSaved(all: SavedSearch[], next: SavedSearch): SavedSearch[] {
  const key = searchKey(next);
  return all.some(s => searchKey(s) === key) ? all.filter(s => searchKey(s) !== key) : [ { ...next, query: next.query.trim() }, ...all ].slice(0, MAX_SAVED);
}
