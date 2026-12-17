import { describe, expect, it } from "vitest";
import { ask, duplicates, monthCards, places, related, setSetting, timeline } from "./mock";

describe("sample Call, related, duplicates and time", () => {
  it("answers with quoted sentences that point at numbered sources", () => {
    const a = ask("what does battery storage change");
    expect(a.sources.length).toBeGreaterThan(0);
    expect(a.sentences[0].text).toMatch(/battery storage/i);
    expect(a.sources.some(s => s.n === a.sentences[0].source)).toBe(true);
    expect(ask("zzqx yyqv").sentences).toHaveLength(0);
  });
  it("relates cards by shared words and never returns the card itself", () => {
    const r = related(1);
    expect(r.every(h => h.card_id !== 1)).toBe(true);
  });
  it("groups the downloaded copy of a receipt as a look-alike", () => {
    const [group] = duplicates();
    expect(group.kind).toBe("similar");
    expect(group.cards.map(c => c.path).join(" ")).toMatch(/Downloads/);
  });
  it("buckets by month, newest first, and month cards add up", () => {
    const t = timeline();
    expect([...t].sort((a, b) => b.month.localeCompare(a.month))).toEqual(t);
    const total = t.reduce((n, b) => n + b.cards, 0);
    expect(t.reduce((n, b) => n + monthCards(b.month).length, 0)).toBe(total);
  });
  it("places only geotagged photos with valid coordinates", () => {
    for (const p of places()) { expect(Math.abs(p.lat)).toBeLessThanOrEqual(90); expect(Math.abs(p.lon)).toBeLessThanOrEqual(180); }
    expect(places().length).toBeGreaterThan(0);
  });
  it("refuses a model endpoint that is not on this computer", () => {
    expect(() => setSetting("llm.endpoint", "https://api.example.com")).toThrow(/this computer/);
    expect(setSetting("llm.endpoint", "http://localhost:11434").llm_endpoint).toBe("http://localhost:11434");
  });
});

import { onThisDay, yearsAgo } from "./mock";

describe("on this day", () => {
  it("measures whole calendar years, leap days included", () => {
    const from = new Date("2025-03-01T12:00:00Z");
    expect(yearsAgo(1, from)).toBe(365 * 86400);
    expect(yearsAgo(1, new Date("2024-03-01T12:00:00Z"))).toBe(366 * 86400);
  });
  it("finds only earlier years on today's date, newest first", () => {
    const found = onThisDay();
    expect(found.map(c => c.title)).toEqual(["Journal — the week the library began", "Reading notes — The Art of Memory"]);
  });
});
