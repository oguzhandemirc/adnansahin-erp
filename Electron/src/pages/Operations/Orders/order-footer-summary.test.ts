// Liste altı toplam satırı — metin sözleşmesi (kaynak sunucu özeti, birim ayrımı).
import { describe, it, expect } from "vitest";
import { orderFooterSummary } from "./order-footer-summary";
import type { OrderStats } from "./service";

const base: OrderStats = {
  totalCount: 3,
  byStatus: {},
  totalOrderedQty: 4520.5,
  totalShippedQty: 3100,
  totalOpenQty: 1420.5,
  overdueCount: 0,
  dueThisWeekCount: 0,
  noWorkOrderCount: 0,
  amountByCurrency: {},
};

describe("orderFooterSummary", () => {
  it("veri yokken satır çizilmez", () => {
    expect(orderFooterSummary(undefined)).toBeNull();
  });

  it("metre sipariş + gönderilen tek satır (binlik ayırıcısız, şeritle aynı biçim)", () => {
    expect(orderFooterSummary(base)).toBe("4520,5 m sipariş · 3100 m gönderilen");
  });

  it("eski backend birim alanını göndermezse yalnız metre yazılır", () => {
    expect(orderFooterSummary({ ...base, unmeasuredOrderedByUnit: undefined })).toBe("4520,5 m sipariş · 3100 m gönderilen");
  });

  it("metre dışı kalem metreye katılmaz, birim başına ayrı yazılır", () => {
    expect(orderFooterSummary({ ...base, unmeasuredOrderedByUnit: { KG: 120, ADET: 7, MT: 0 } })).toBe(
      "4520,5 m sipariş · 3100 m gönderilen · ayrıca 120 kg + 7 adet sipariş (metreye katılmadı)",
    );
  });

  it("filtre sonucu boşsa sıfır yazılır (satır kaybolmaz)", () => {
    expect(orderFooterSummary({ ...base, totalCount: 0, totalOrderedQty: 0, totalShippedQty: 0, unmeasuredOrderedByUnit: {} })).toBe(
      "0 m sipariş · 0 m gönderilen",
    );
  });
});
