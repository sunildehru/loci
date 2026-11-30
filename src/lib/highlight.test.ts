import { describe, expect, it } from "vitest";
import { highlight } from "./highlight";

const marked = (text: string, needles: string[]) => highlight(text, needles).filter(p => p.hit).map(p => p.text);

describe("highlight", () => {
  it("marks words from their start, whatever the case", () => {
    expect(marked("Receipts from the Receipt printer; nonreceipt stays plain.", ["receipt"])).toEqual(["Receipts", "Receipt"]);
  });
  it("ignores accents in either direction, like the index", () => {
    expect(marked("La renovación llega en marzo.", ["renovacion"])).toEqual(["renovación"]);
    expect(marked("cafe and café", ["café"])).toEqual(["cafe", "café"]);
  });
  it("marks a phrase as one span, ahead of its single words", () => {
    expect(marked("solar battery storage; a battery", ["battery", "solar battery"])).toEqual(["solar battery", "battery"]);
  });
  it("keeps every character of the original text", () => {
    const text = "Ünïcode — 한국어 text with ﬁ ligatures and émojis 🙂 renovación";
    expect(highlight(text, ["renovacion", "text"]).map(p => p.text).join("")).toBe(text);
    expect(marked(text, ["renovacion"])).toEqual(["renovación"]);
  });
  it("returns the text unmarked without needles", () => {
    expect(highlight("plain", [])).toEqual([{ text: "plain", hit: false }]);
    expect(highlight("", ["x"])).toEqual([]);
  });
});
