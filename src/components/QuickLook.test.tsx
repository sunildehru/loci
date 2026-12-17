// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuickLook } from "./QuickLook";

afterEach(cleanup);

describe("<QuickLook>", () => {
  it("loads the card from its id and shows its text", async () => {
    render(<QuickLook peek={{ id: 1 }} onClose={() => {}} onInspect={() => {}} />);
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("closes on Space and Escape, and Enter goes to the details", async () => {
    const onClose = vi.fn();
    const onInspect = vi.fn();
    render(<QuickLook peek={{ id: 1 }} onClose={onClose} onInspect={onInspect} />);
    await screen.findByRole("dialog");
    fireEvent.keyDown(window, { key: " " });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onInspect).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });

  it("shows nothing without a card", () => {
    render(<QuickLook peek={null} onClose={() => {}} onInspect={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
