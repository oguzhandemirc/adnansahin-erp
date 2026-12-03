import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppPreferences } from "@/types/preferences";
import { AppearanceControls } from "./AppearanceControls";

const setPreference = vi.fn();
let prefs: AppPreferences = {};

vi.mock("@/providers/PreferencesProvider", () => ({
  usePreferences: () => ({ prefs, setPreference }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ setTheme: vi.fn() }) }));

beforeEach(() => {
  setPreference.mockReset();
  prefs = {};
});

describe("AppearanceControls — yazı boyutu", () => {
  it("tercih yokken Normal seçili (bugünkü davranış)", () => {
    render(<AppearanceControls />);
    const group = screen.getByRole("radiogroup", { name: "Yazı boyutu" });
    const checked = Array.from(group.querySelectorAll('[aria-checked="true"]'));
    expect(checked.map((b) => b.textContent)).toEqual(["AaNormal"]);
  });

  it("kayıtlı tercih işaretli görünür", () => {
    prefs = { fontScale: "xlarge" };
    render(<AppearanceControls />);
    expect(screen.getByRole("radio", { name: /Çok büyük/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Normal/ })).toHaveAttribute("aria-checked", "false");
  });

  it("seçim kullanıcı tercihine yazılır (anında uygulanır, kalıcı)", async () => {
    render(<AppearanceControls />);
    await userEvent.click(screen.getByRole("radio", { name: /Büyük$/ }));
    expect(setPreference).toHaveBeenCalledWith({ fontScale: "large" });
  });
});
