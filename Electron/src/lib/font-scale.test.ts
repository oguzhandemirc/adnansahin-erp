import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyFontScale, resolveFontScale } from "./font-scale";

const root = document.documentElement;

afterEach(() => {
  delete root.dataset.fontScale;
  delete root.dataset.density;
});

describe("resolveFontScale", () => {
  it("bilinen değerleri geçirir, bozuk/eksik değeri normal'e düşürür", () => {
    expect(resolveFontScale("large")).toBe("large");
    expect(resolveFontScale("xlarge")).toBe("xlarge");
    expect(resolveFontScale(undefined)).toBe("normal");
    expect(resolveFontScale("huge")).toBe("normal");
    expect(resolveFontScale(3)).toBe("normal");
  });
});

describe("applyFontScale", () => {
  it("büyük ölçeği <html data-font-scale> ile işaretler", () => {
    applyFontScale("xlarge");
    expect(root.dataset.fontScale).toBe("xlarge");
    applyFontScale("large");
    expect(root.dataset.fontScale).toBe("large");
  });

  it("normal (varsayılan) özniteliği kaldırır — bugünkü davranış, kural devreye girmez", () => {
    applyFontScale("xlarge");
    applyFontScale(undefined);
    expect(root.hasAttribute("data-font-scale")).toBe(false);
    applyFontScale("xlarge");
    applyFontScale("normal");
    expect(root.hasAttribute("data-font-scale")).toBe(false);
  });
});

describe("index.css yazı ölçeği kuralları", () => {
  const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");
  const screen = css.slice(css.indexOf("@media screen"));

  const sizeOf = (selector: string): string | null => {
    const at = screen.indexOf(`${selector} {`);
    if (at < 0) return null;
    return /font-size:\s*([0-9.]+px)/.exec(screen.slice(at))?.[1] ?? null;
  };

  it("rahat ve sıkışık yoğunlukta bileşik ölçek tanımlı (yalnız ekran)", () => {
    expect(sizeOf('html[data-font-scale="large"]')).toBe("17.5px");
    expect(sizeOf('html[data-font-scale="xlarge"]')).toBe("19px");
    expect(sizeOf('html[data-density="compact"][data-font-scale="large"]')).toBe("15.5px");
    expect(sizeOf('html[data-density="compact"][data-font-scale="xlarge"]')).toBe("16.5px");
  });

  it("baskıyı etkilemez: ölçek kuralları @media screen dışında yok", () => {
    const outside = css.slice(0, css.indexOf("@media screen"));
    expect(outside).not.toContain("data-font-scale");
  });
});
