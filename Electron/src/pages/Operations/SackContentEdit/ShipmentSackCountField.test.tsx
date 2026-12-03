import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";

// ═══════════════════════════════════════════════════════════════════════════
// BEKÇİ — Sevkiyat Kur "Çuval adedi" alanı kompakt (2026-12-03 kullanıcı isteği)
//   §1  Bayrak kapalıyken HİÇ çizilmez (bugünkü davranış).
//   §2  Açıklama metni DOM'da PARAGRAF olarak yok; ⓘ düğmesinin erişilebilir
//       adında (tooltip) yaşar; sistem sayısı placeholder'da.
// ═══════════════════════════════════════════════════════════════════════════

const enabled = vi.fn(() => true);
vi.mock("@/hooks/usePricingEnabled", () => ({
  useShipmentManualSackCountEnabled: () => enabled(),
}));

import { ShipmentSackCountField, sackCountHelpText } from "./ShipmentSackCountField";

beforeEach(() => {
  enabled.mockReset();
});

describe("ShipmentSackCountField", () => {
  it("§1 bayrak kapalı → çizilmez", () => {
    enabled.mockReturnValue(false);
    renderWithProviders(<ShipmentSackCountField value="" onChange={vi.fn()} systemCount={3} invalid={false} />);
    expect(screen.queryByLabelText("Araca yüklenen çuval adedi")).toBeNull();
  });

  it("§2 açıklama paragraf değil tooltip; sistem sayısı placeholder'da", () => {
    enabled.mockReturnValue(true);
    const { container } = renderWithProviders(
      <ShipmentSackCountField value="" onChange={vi.fn()} systemCount={3} invalid={false} />,
    );
    const input = screen.getByLabelText("Araca yüklenen çuval adedi") as HTMLInputElement;
    expect(input.placeholder).toBe("sistem: 3");
    expect(screen.getByText("Çuval adedi")).toBeTruthy();

    // Paragraf yok (negatif sonda: eski <p> geri gelirse kırmızı).
    const paragraphs = [...container.querySelectorAll("p")].map((p) => p.textContent ?? "");
    expect(paragraphs.some((t) => t.includes("tek çuval kaydına"))).toBe(false);
    expect(container.textContent).not.toContain("tek çuval kaydına");

    // Metin ⓘ düğmesinde (tooltip tetikleyicisi) yaşar.
    const info = screen.getByRole("button", { name: sackCountHelpText(3) });
    expect(info.getAttribute("aria-label")).toContain("sistem 3 çuval kaydı sayıyor");
    expect(info.getAttribute("aria-label")).toContain("irsaliyeye basılır");
  });
});
