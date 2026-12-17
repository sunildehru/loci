// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Welcome, WELCOMED_KEY } from "./Welcome";

afterEach(cleanup);

describe("<Welcome>", () => {
  it("walks three steps and remembers that it was seen", async () => {
    localStorage.removeItem(WELCOMED_KEY);
    const onClose = vi.fn();
    const onAddShelf = vi.fn();
    render(<Welcome open onClose={onClose} onAddShelf={onAddShelf} onSettings={() => {}} />);
    expect(screen.getByRole("dialog").textContent).toMatch(/A library for your/);
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    // Steps cross-fade (exit, then enter), so wait for the next one.
    fireEvent.click(await screen.findByRole("button", { name: /Choose a folder/ }));
    expect(onAddShelf).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(await screen.findByText(/Three ways to find things/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Start reading/ }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(localStorage.getItem(WELCOMED_KEY)).toBe("1");
  });

  it("can be skipped with Escape even before focus enters it", () => {
    const onClose = vi.fn();
    render(<Welcome open onClose={onClose} onAddShelf={() => {}} onSettings={() => {}} />);
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
