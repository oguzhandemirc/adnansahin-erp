// Sevkiyatlar alt şeridi: özet listeyle AYNI istekten (aynı where) ve yalnız ilk sayfada istenir;
// eski sunucu top/çuval göndermezse o parçalar basılmaz, tartısız kümede kg yazılmaz.
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/services/apiClient", () => ({ default: { get: (...a: unknown[]) => get(...a) } }));

import { totalsText } from "@/components/data-table/ListTotals";
import { listShipmentsWithSummary, shipmentTotalsParts } from "./shipmentListSummary";

const params = { limit: 50, filters: { customerId: "c1", status: "DISPATCHED" }, search: "abc" };

describe("Sevkiyatlar listesi özeti", () => {
  beforeEach(() => get.mockReset().mockResolvedValue({ data: { success: true, data: [], pagination: {} } }));

  it("ilk sayfa: liste süzgeçleri + withSummary=true AYNI istekte", async () => {
    await listShipmentsWithSummary(params);
    const url = String(get.mock.calls[0]?.[0]);
    const qs = new URLSearchParams(url.split("?")[1]);
    expect(url.startsWith("/api/shipping/shipments?")).toBe(true);
    expect(qs.get("withSummary")).toBe("true");
    expect(qs.get("filter[customerId]")).toBe("c1");
    expect(qs.get("filter[status]")).toBe("DISPATCHED");
    expect(qs.get("search")).toBe("abc");
  });

  it("sonraki sayfa (cursor) özeti tekrar istemez", async () => {
    await listShipmentsWithSummary({ ...params, cursor: "abc123" });
    const qs = new URLSearchParams(String(get.mock.calls[0]?.[0]).split("?")[1]);
    expect(qs.get("cursor")).toBe("abc123");
    expect(qs.has("withSummary")).toBe(false);
  });

  it("şerit metni: sevkiyat · çuval · top · m · kg", () => {
    expect(
      totalsText(shipmentTotalsParts({ shipmentCount: 12, sackCount: 30, rollCount: 140, totalMeters: 6400.4, totalKg: 1520.25 })),
    ).toBe("12 sevkiyat · 30 çuval · 140 top · 6400 m · 1520,3 kg");
  });

  it("eski sunucu (adet yok) ve tartısız küme: o parçalar düşer", () => {
    expect(totalsText(shipmentTotalsParts({ shipmentCount: 2, totalMeters: 501, totalKg: 0 }))).toBe("2 sevkiyat · 501 m");
  });
});
