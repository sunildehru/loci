// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppearancePanel } from "./SettingsPanels";

afterEach(cleanup);

describe("<AppearancePanel>", () => {
  it("offers system, day and night as a radio group and reports the choice", () => {
    const onChoose = vi.fn();
    render(<AppearancePanel pref="system" onChoose={onChoose} />);
    const options = screen.getAllByRole("radio");
    expect(options.map(o => o.textContent)).toEqual(["Same as the system", "Day", "Night"]);
    expect(screen.getByRole("radio", { name: "Same as the system" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Night" }));
    expect(onChoose).toHaveBeenCalledWith("night");
  });
});
