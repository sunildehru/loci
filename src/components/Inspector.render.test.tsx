// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cards } from "../lib/mock";
import { Inspector } from "./Inspector";

afterEach(cleanup);
// jsdom has no layout, so no scrolling; the marks are what is under test.
beforeAll(() => { Element.prototype.scrollIntoView = vi.fn(); });

const doc = { ...cards.find(c => c.kind === "doc")!, kind: "doc" as const };
const body = [
  "The greenhouse fan runs at dawn.",
  "Humidity is logged hourly. The Greenhouse door sticks.",
  ...Array.from({ length: 14 }, (_, i) => `Filler paragraph ${i + 1}.`),
  "Late note: greenhouses need shade cloth in July.",
].join("\n\n");

function show(terms: string[]) {
  return render(
    <Inspector card={doc} detail={{ card: doc, body, chunks: 3 }} loading={false} onClose={() => {}} onOpen={() => {}}
      onReveal={() => {}} onOpenCard={() => {}} onForget={() => {}} notify={vi.fn()} highlightTerms={terms} />,
  );
}

describe("<Inspector> match marking", () => {
  it("marks every match, counts them and steps through them", () => {
    const { container } = show(["greenhouse"]);
    const marks = () => [...container.querySelectorAll(".inspector-body mark")];
    // Three, including one past the usual twelve paragraphs.
    expect(marks().map(m => m.textContent)).toEqual(["greenhouse", "Greenhouse", "greenhouses"]);
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(marks()[0].className).toBe("current");

    fireEvent.click(screen.getByRole("button", { name: "Next match" }));
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(marks()[1].className).toBe("current");

    fireEvent.click(screen.getByRole("button", { name: "Previous match" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous match" }));
    expect(screen.getByText("3 of 3")).toBeTruthy();
  });

  it("shows the passage count and no marks without a search", () => {
    const { container } = show([]);
    expect(container.querySelectorAll(".inspector-body mark")).toHaveLength(0);
    expect(screen.getByText("3 passages")).toBeTruthy();
    // Without matches to reach, the text stops at twelve paragraphs.
    expect(container.querySelectorAll(".inspector-body p")).toHaveLength(12);
  });

  it("opens as a folio and remembers it", () => {
    localStorage.removeItem("mnemoteca.folio");
    const { container, unmount } = show([]);
    const toggle = screen.getByRole("button", { name: "Read as a folio" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(container.querySelector(".inspector.folio")).toBeTruthy();
    // Tags and the note move to the margin column beside the text.
    expect(container.querySelector(".inspector-margin .curation")).toBeTruthy();
    unmount();
    const again = show([]);
    expect(again.container.querySelector(".inspector.folio")).toBeTruthy();
    localStorage.removeItem("mnemoteca.folio");
  });
});
