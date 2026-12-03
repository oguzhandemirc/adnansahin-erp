// =============================================================================
// Bekçi: ⓘ BALONU KENDİLİĞİNDEN AÇILMAZ (görsel tur 2026-12-03)
//   §1 Programatik odak (diyalog açılış odağı, `focus()`) balonu AÇMAZ — Sevkiyat Kur'da
//      "Çuval adedi ⓘ" balonu açılışta X düğmesini örtüyordu.
//   §2 Tab ile gelen odak AÇAR (klavye erişimi kalır).
//   §3 Tık AÇAR (dokunuş da tıktır; dokunmatikte fare üstü yok).
// =============================================================================
import { describe, it, expect } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { InfoHint } from "./info-hint";

const METIN = "Araca yüklenen gerçek çuval adedi";

function ciz() {
  render(
    <div>
      <input aria-label="önceki" />
      <InfoHint text={METIN} />
    </div>,
  );
  return screen.getByRole("button", { name: METIN });
}

describe("InfoHint — açılış yolları", () => {
  it("⭐ §1 programatik odak balonu açmaz", async () => {
    const btn = ciz();
    act(() => btn.focus());
    await new Promise((r) => setTimeout(r, 250));
    expect(document.activeElement).toBe(btn);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("⭐ §2 Tab ile odak balonu açar", async () => {
    ciz();
    await userEvent.click(screen.getByLabelText("önceki"));
    await userEvent.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(METIN);
  });

  // Dokunuş yolu jsdom'da sınanamıyor (PointerEvent.pointerType yok → her işaretçi "fare"
  // görünür); 2026-12-03'te Playwright dokunmatik bağlamında elle doğrulandı.
  it("§3 tık balonu açar", async () => {
    const btn = ciz();
    await userEvent.click(btn);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(METIN);
  });
});
