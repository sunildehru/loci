// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PrivacySeal } from "./PrivacySeal";

afterEach(cleanup);

describe("<PrivacySeal>", () => {
  it("opens the privacy note, closes on Escape without reaching the app, and links to Settings", async () => {
    const onSettings = vi.fn();
    const appKeys = vi.fn();
    window.addEventListener("keydown", appKeys);
    render(<PrivacySeal onSettings={onSettings} />);

    const seal = screen.getByRole("button", { name: "Nothing leaves this machine" });
    expect(seal.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(seal);
    const note = screen.getByRole("dialog", { name: "Nothing leaves this machine" });
    expect(note.textContent).toContain("library.db");
    expect(note.textContent).toContain("Never your searches");

    fireEvent.keyDown(note, { key: "Escape" });
    expect(seal.getAttribute("aria-expanded")).toBe("false");
    // The note fades out before it leaves the page.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Escape closed the note only; the inspector or search behind it stays.
    expect(appKeys).not.toHaveBeenCalled();
    window.removeEventListener("keydown", appKeys);

    fireEvent.click(seal);
    fireEvent.click(screen.getByRole("button", { name: "Privacy in Settings" }));
    expect(onSettings).toHaveBeenCalledOnce();
  });
});
