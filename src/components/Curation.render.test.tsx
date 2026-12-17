// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cards, cardExtras } from "../lib/mock";
import { Curation } from "./Curation";

afterEach(cleanup);

describe("<Curation>", () => {
  it("adds a normalised tag and auto-saves the margin note", async () => {
    const card = cards[0];
    render(<Curation card={card} notify={vi.fn()} onOpenCard={() => {}} />);
    const tag = await screen.findByRole("textbox", { name: "Add a tag" });
    fireEvent.change(tag, { target: { value: "#Field Notes" } });
    fireEvent.keyDown(tag, { key: "Enter" });
    expect(await screen.findByText("#field-notes")).toBeTruthy();

    const note = screen.getByPlaceholderText(/Why this matters/);
    fireEvent.change(note, { target: { value: "Ask Rui about it" } });
    fireEvent.blur(note);
    expect(await screen.findByText("Saved")).toBeTruthy();
    expect(cardExtras(card.id).note).toBe("Ask Rui about it");
    expect(cardExtras(card.id).tags).toContain("field-notes");
  });
});
