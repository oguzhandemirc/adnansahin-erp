// Siparişler "İptaller dahil" + "Tamamlananlar dahil": varsayılan ikisi de GİZLİ, açılınca URL'e
// yazılır ve kullanıcının filtre kaydına (prefs.tableFilters) girer → panel yeniden açılınca kalır.
import { describe, it, expect, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import type { ReactNode } from "react";

vi.mock("@/pages/Customers/service", () => ({ customerService: {} }));
vi.mock("@/pages/Items/service", () => ({ itemService: {} }));
vi.mock("@/pages/Colors/service", () => ({ colorService: {} }));
vi.mock("@/pages/Operations/Shipments/service", () => ({ branchLookupService: {} }));

import { SHOW_COMPLETED_PARAM, orderStatsScopeLabel, useOrderListToggles } from "./useOrderListToggles";
import { ORDER_FILTERS, orderPersistConfig } from "./orders-filter-defs";
import { decodeStored, encodeForStore, restoredSubset } from "@/components/data-table/filter-row/filter-persist";

function wrap(initial: string) {
  return ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>;
}

function useProbe() {
  return { t: useOrderListToggles(), search: useLocation().search };
}

describe("useOrderListToggles", () => {
  it("kayıt/URL yokken ikisi de gizli: sunucuya hideCancelled + hideCompleted gider", () => {
    const { result } = renderHook(useProbe, { wrapper: wrap("/") });
    expect(result.current.t.showCancelled).toBe(false);
    expect(result.current.t.showCompleted).toBe(false);
    expect(result.current.t.forceFilters).toEqual({ hideCancelled: "true", hideCompleted: "true" });
  });

  it("Tamamlananlar dahil açılınca URL'e yazılır, gizleme düşer; iptal gizlemesi bağımsız kalır", () => {
    const { result } = renderHook(useProbe, { wrapper: wrap("/?filter[customerId]=c1") });
    act(() => result.current.t.setShowCompleted(true));
    expect(result.current.search).toContain(`${SHOW_COMPLETED_PARAM}=1`);
    expect(result.current.t.showCompleted).toBe(true);
    expect(result.current.t.forceFilters).toEqual({ hideCancelled: "true" });
    act(() => result.current.t.setShowCompleted(false));
    expect(result.current.search).not.toContain(SHOW_COMPLETED_PARAM);
    expect(result.current.t.forceFilters).toEqual({ hideCancelled: "true", hideCompleted: "true" });
  });

  it("ikisi de açıkken gizleme isteği gitmez", () => {
    const { result } = renderHook(useProbe, { wrapper: wrap("/?showCancelled=1&showCompleted=1") });
    expect(result.current.t.forceFilters).toEqual({});
  });
});

describe("orderStatsScopeLabel — şerit hangi kümeyi sayıyor", () => {
  const lbl = (q: string) => orderStatsScopeLabel(new URLSearchParams(q));
  it("varsayılan (tamamlanan gizli) → AÇIK SİPARİŞLER", () => expect(lbl("")).toBe("AÇIK SİPARİŞLER"));
  it("Tamamlananlar dahil → TÜM SİPARİŞLER", () => expect(lbl("showCompleted=1")).toBe("TÜM SİPARİŞLER"));
  it("durum filtresi seçiliyse gizleme yok → TÜM SİPARİŞLER", () => expect(lbl("filter[status]=COMPLETED")).toBe("TÜM SİPARİŞLER"));
  it("tarih seçiliyse tarih etiketi önceliklidir", () => expect(lbl("dateField=deadline&dateFrom=2026-01-01T00:00:00.000Z")).toBe("SEÇİLİ TARİH ARALIĞI"));
});

describe("kalıcılık — filtre kaydı", () => {
  const cfg = orderPersistConfig(ORDER_FILTERS, true);

  it("açık anahtarlar kaydedilir ve geri yüklenir (cari filtresiyle birlikte)", () => {
    const stored = encodeForStore(new URLSearchParams("filter[customerId]=c1&showCompleted=1&showCancelled=1&search=x"), cfg);
    expect(stored).toContain("showCompleted=1");
    expect(stored).toContain("showCancelled=1");
    expect(stored).not.toContain("search");
    const back = decodeStored({ query: stored, savedAt: "" }, cfg);
    expect(back?.get("showCompleted")).toBe("1");
    expect(back?.get("showCancelled")).toBe("1");
  });

  it("önceden kaydedilmiş (anahtarsız) tercih aynen geri gelir → iki anahtar da kapalı başlar", () => {
    const back = restoredSubset({ query: "filter[customerId]=c1", savedAt: "" }, cfg);
    expect(back.toString()).toBe("filter%5BcustomerId%5D=c1");
  });

  it("kayıt yokken varsayılan boş (gizli)", () => {
    expect(restoredSubset(undefined, cfg).toString()).toBe("");
  });
});
