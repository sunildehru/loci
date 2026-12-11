import { describe, expect, it } from "vitest";
import { citations } from "./AskView";

describe("generated answers", () => {
  it("turns [n] markers into citation numbers and keeps the prose", () => {
    expect(citations("Rent is 950 EUR [1], due monthly [2][1].")).toEqual(["Rent is 950 EUR ", 1, ", due monthly ", 2, 1, "."]);
    expect(citations("No markers")).toEqual(["No markers"]);
    expect(citations("[x] is not a citation")).toEqual(["[x] is not a citation"]);
  });
});
