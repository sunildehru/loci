// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AskView } from "./AskView";

afterEach(cleanup);

describe("<AskView>", () => {
  it("quotes the answering sentence and links it to a numbered source", async () => {
    const onOpenCard = vi.fn();
    render(<AskView focusRequest={0} shelfId={null} shelfName={null} onOpenCard={onOpenCard} onSearch={() => {}} />);
    const box = screen.getByRole("textbox", { name: "Question" });
    fireEvent.change(box, { target: { value: "what does battery storage change" } });
    fireEvent.keyDown(box, { key: "Enter" });
    // The sentence appears twice by design: quoted, and inside its source.
    const found = await screen.findAllByText(/Battery storage changes the failure curve/);
    expect(found.some(el => el.tagName === "BLOCKQUOTE")).toBe(true);
    expect(found.some(el => el.className.includes("ask-source-passage"))).toBe(true);
    const cite = screen.getByRole("button", { name: "Source 1" });
    expect(cite).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button").find(b => b.className.includes("ask-source"))!);
    expect(onOpenCard).toHaveBeenCalledOnce();
  });

  it("says so plainly when nothing answers, and offers a search", async () => {
    const onSearch = vi.fn();
    render(<AskView focusRequest={0} shelfId={null} shelfName={null} onOpenCard={() => {}} onSearch={onSearch} />);
    const box = screen.getByRole("textbox", { name: "Question" });
    fireEvent.change(box, { target: { value: "zzqx yyqv" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(await screen.findByText("Not found in your library.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Search instead/ }));
    expect(onSearch).toHaveBeenCalledWith("zzqx yyqv");
  });
});
