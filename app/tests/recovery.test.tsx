// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import App from "../frontend/src/App";
import { STORAGE_KEY, emptyState, withSnapshots } from "../frontend/src/state";
import { createDemoBundle } from "../shared/domain";

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());
describe("preserving unreadable or newly invalid saved input", () => {
  it("keeps malformed saved text after mount and draft editing, replacing it only after explicit demo load", async () => {
    const original = "{broken saved text";
    localStorage.setItem(STORAGE_KEY, original);
    render(<App />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
    expect(
      screen.getByRole("button", { name: "Download saved data" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "Automatic saving is paused",
    );
    fireEvent.change(screen.getByLabelText("Dataset contents"), {
      target: { value: "Unconfirmed new draft" },
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
    fireEvent.click(
      screen.getByRole("button", { name: /^Load Northwind Demo$/ }),
    );
    await waitFor(() =>
      expect(
        JSON.parse(localStorage.getItem(STORAGE_KEY)!).bundle.metric_records
          .length,
      ).toBe(3),
    );
    expect(
      screen.queryByRole("button", { name: "Download saved data" }),
    ).toBeNull();
  });
  it("preserves a formerly accepted bundle with incompatible policy units, then clears only after confirmation", async () => {
    const saved = withSnapshots({
      ...emptyState(),
      bundle: createDemoBundle(),
    });
    saved.bundle!.charter_clauses[0].unit = "fraction";
    const original = JSON.stringify(saved);
    localStorage.setItem(STORAGE_KEY, original);
    render(<App />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
    fireEvent.click(
      screen.getByRole("button", { name: /^Clear local data$/ }),
    );
    expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
    const dialog = screen.getByRole("dialog");
    const clear = Array.from(dialog.querySelectorAll("button")).find(
      (b) => b.textContent === "Clear local data",
    )!;
    fireEvent.click(clear);
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).bundle).toBeNull(),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
