import { describe, expect, it } from 'vitest';
import { decodeSaved, MAX_SAVED, toggleSaved, type SavedSearch } from './savedSearch';
const entry: SavedSearch = { query: 'Skyline', shelfId: 4, kind: 'image' };
describe('saved searches', () => {
  it('restores the query, shelf and type as one recipe', () => { expect(decodeSaved(JSON.stringify([entry]))).toEqual([entry]); });
  it('toggles case-insensitively without confusing different scopes', () => {
    const both = toggleSaved([entry], { ...entry, shelfId: null });
    expect(toggleSaved(both, { ...entry, query: ' SKYLINE ' })).toEqual([{ ...entry, shelfId: null }]);
  });
  it('ignores malformed storage, unknown types and duplicate entries', () => {
    for (const raw of ['not json', '{}', 'null']) expect(decodeSaved(raw)).toEqual([]);
    expect(decodeSaved(JSON.stringify([42, null, { ...entry, kind: 'wrong' }, { ...entry, shelfId: '4' }, entry, entry]))).toEqual([entry]);
  });
  it('keeps the most recent entries within a predictable limit', () => {
    const all = Array.from({length: MAX_SAVED}, (_, i) => ({...entry, query: String(i)}));
    expect(toggleSaved(all, entry)).toHaveLength(MAX_SAVED);
    expect(toggleSaved(all, entry)[0]).toEqual(entry);
  });
});
