// =============================================================================
// İş emri listesi "Sipariş" hücresi — "gönderilen / istenen m" (kullanıcı kararı 2026-12-04)
// =============================================================================
//  Eski hücrede büyük sayı AÇIK metreydi; kullanıcı onu "gönderilen" sandı. Yeni karar:
//  solda gönderilen (BRÜT sevk), sağda istenen, tek satır; kalan yalnız üstüne gelince.
//  Fazla gönderim olağandır → "Kalan yok · N m fazla gönderildi".
// NEGATİF SONDA (2026-12-04, elle bozulup koşuldu, geri alındı): hücre sol sayıda yeniden
//  `p.open` yazdı (eski gösterim) → "normal" ve "fazla" senaryoları kırmızı.
// =============================================================================
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrderedCell, orderedExportText } from "./OrderedCell";
import { unmeasuredNote, woOrderedFill, woOrderedHint, woOrderedParts } from "./order-allocation";
import { workOrderColumns, progressTitle } from "./columns";
import type { WorkOrder } from "./types";

const wo = (p: Partial<WorkOrder>): WorkOrder => ({ id: "w1", type: "ORDER_PRODUCTION", ...p }) as WorkOrder;

async function hoverNumbers(): Promise<HTMLElement> {
  await userEvent.setup().hover(screen.getByTestId("wo-ordered-numbers"));
  return screen.findByRole("tooltip");
}

describe("'Sipariş' hücresi — gönderilen / istenen, kalan baloncukta", () => {
  it("normal: 2159 / 3000 m tek satır; üstüne gelince 'Kalan: 841 m'", async () => {
    const w = wo({ orderedMeasuredMeters: 3000, orderedShippedMeters: 2159, orderedOpenMeters: 841, orderedUnmeasuredLines: 0 });
    render(<OrderedCell wo={w} />);
    expect(screen.getByTestId("wo-ordered-numbers")).toHaveTextContent(/^2159\/3000m$/);
    expect(screen.queryByText("841")).not.toBeInTheDocument();
    expect(await hoverNumbers()).toHaveTextContent("Kalan: 841 m");
    expect(orderedExportText(w)).toBe("2159 / 3000 m");
    expect(woOrderedFill(woOrderedParts(w)!)).toBe("partial");
  });

  it("tam: 1000 / 1000 m, 'Tamamı gönderildi', gönderilen yeşil", async () => {
    const w = wo({ orderedMeasuredMeters: 1000, orderedShippedMeters: 1000, orderedOpenMeters: 0, orderedUnmeasuredLines: 0 });
    render(<OrderedCell wo={w} />);
    expect(screen.getByTestId("wo-ordered-numbers")).toHaveTextContent(/^1000\/1000m$/);
    expect(screen.getAllByText("1000")[0]).toHaveClass("text-success");
    expect(await hoverNumbers()).toHaveTextContent("Tamamı gönderildi");
  });

  it("fazla: 1120 / 1000 m, 'Kalan yok · 120 m fazla gönderildi', gönderilen amber", async () => {
    const w = wo({ orderedMeasuredMeters: 1000, orderedShippedMeters: 1120, orderedOpenMeters: 0, orderedUnmeasuredLines: 0 });
    render(<OrderedCell wo={w} />);
    expect(screen.getByTestId("wo-ordered-numbers")).toHaveTextContent(/^1120\/1000m$/);
    expect(screen.getByText("1120")).toHaveClass("text-warning");
    expect(await hoverNumbers()).toHaveTextContent("Kalan yok · 120 m fazla gönderildi");
  });

  it("bir kalem fazla, öteki eksik: toplam tutsa da kalan söylenir (yeşil değil)", () => {
    const p = woOrderedParts(wo({ orderedMeasuredMeters: 2000, orderedShippedMeters: 2000, orderedOpenMeters: 200, orderedUnmeasuredLines: 0 }))!;
    expect(woOrderedHint(p)).toBe("Kalan: 200 m");
    expect(woOrderedFill(p)).toBe("partial");
  });

  it("hiç gönderilmedi: 0 soluk, 'Kalan: 500 m'", () => {
    const p = woOrderedParts(wo({ orderedMeasuredMeters: 500, orderedShippedMeters: 0, orderedOpenMeters: 500, orderedUnmeasuredLines: 0 }))!;
    expect(woOrderedHint(p)).toBe("Kalan: 500 m");
    expect(woOrderedFill(p)).toBe("empty");
  });

  it("metre dışı kalemli: metreye katılmaz, '+1 kalem' işareti ve baloncuğu kalır", async () => {
    const w = wo({ orderedMeters: 4600, orderedMeasuredMeters: 4000, orderedShippedMeters: 1500, orderedOpenMeters: 2500, orderedUnmeasuredLines: 1 });
    render(<OrderedCell wo={w} />);
    expect(screen.getByTestId("wo-ordered-numbers")).toHaveTextContent(/^1500\/4000m$/);
    expect(screen.getByText("+1 kalem")).toBeInTheDocument();
    expect(orderedExportText(w)).toBe("1500 / 4000 m (+1 metre dışı kalem)");
    await userEvent.setup().hover(screen.getByText("+1 kalem"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent(unmeasuredNote(1));
  });
});

describe("İş emri listesi — başlık açıklamaları", () => {
  it("'Sipariş' açıklaması yeni anlamı söyler (gönderilen / istenen, kalan baloncukta)", () => {
    const c = workOrderColumns.find((x) => x.id === "ordered")!;
    expect(c.meta?.description).toBe(
      "Bağlı siparişlere gönderilen metre / istenen metre; üstüne gelince kalan görünür. Örnek: 2159 / 3000 m = 3000 metre istendi, 2159 metresi gönderildi.",
    );
  });
  it("'İlerleme' parantezindeki sayılar baloncukta adlandırılır", () => {
    expect(progressTitle({ input: 512, output: 0 })).toBe("Çıkan 0 m / giren 512 m");
  });
});
