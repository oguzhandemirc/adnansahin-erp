import { describe, it, expect } from "vitest";
import { activityListParams, normalizeFilters, quickDateRange } from "./activity-filter-state";
import { searchState } from "./useActivityList";
import { activeChips } from "./ActiveFilterChips";

// vitest.config TZ = Europe/Istanbul (UTC+3). 3 Aralık 2026 Perşembe, 10:00 yerel.
const NOW = new Date(2026, 11, 3, 10, 0, 0);

describe("tarih sınırı yerel gün (UTC kayması düzeltmesi)", () => {
  it("Bugün → önceki gün T21:00:00.000Z … bugün T20:59:59.999Z", () => {
    expect(quickDateRange("today", NOW)).toEqual({
      dateFrom: "2026-12-02T21:00:00.000Z",
      dateTo: "2026-12-03T20:59:59.999Z",
    });
  });
  it("Dün / Bu hafta (pazartesi) / Son 7 gün", () => {
    expect(quickDateRange("yesterday", NOW).dateFrom).toBe("2026-12-01T21:00:00.000Z");
    expect(quickDateRange("thisWeek", NOW).dateFrom).toBe("2026-11-29T21:00:00.000Z"); // Pzt 30.11 00:00 yerel
    expect(quickDateRange("last7", NOW).dateFrom).toBe("2026-11-26T21:00:00.000Z");
  });
});

describe("sunucu parametreleri", () => {
  it("q ve sort gönderilir, arayüz alanı (datePreset) gönderilmez", () => {
    const p = activityListParams({ q: "  T031226H0028 ", sort: "oldest", datePreset: "today", userId: "u1" });
    expect(p).toEqual({ q: "T031226H0028", sort: "oldest", userId: "u1" });
  });
  it("varsayılan sıralama gönderilmez (eski sunucuyla uyum)", () => {
    expect(activityListParams({ sort: "newest" })).toEqual({});
  });
  it("cihaz seçilince tarih yoksa 'Bu hafta' kurulur (backend kuralı)", () => {
    const n = normalizeFilters({ deviceId: "TAB-1" }, NOW);
    expect(n.dateFrom).toBe("2026-11-29T21:00:00.000Z");
    expect(n.datePreset).toBe("thisWeek");
  });
  it("boş değerler atılır", () => {
    expect(normalizeFilters({ q: "", userId: undefined }, NOW)).toEqual({});
  });
});

describe("arama başlığı", () => {
  const count = { loaded: 14, hasMore: false };
  it("bulunan: 'barkod · Top — N kayıt'", () => {
    const s = searchState("T031226H0028", { q: "T031226H0028", eslesen: [{ tableName: "ROLL", recordId: "x", label: "T031226H0028" }] }, count);
    expect(s).toEqual({ kind: "found", title: "T031226H0028 · Top — 14 kayıt" });
  });
  it("bulunamadı / eski sunucu", () => {
    expect(searchState("X", { q: "X", eslesen: [] }, count)).toEqual({ kind: "notFound", q: "X" });
    expect(searchState("X", undefined, count)).toEqual({ kind: "outdated" });
    expect(searchState(undefined, undefined, count)).toEqual({ kind: "none" });
  });
});

describe("etkin filtre çipleri", () => {
  it("okunur metin, kimlik değil", () => {
    const chips = activeChips(
      { q: "ÇV-1", userId: "u1", deviceId: "d1", datePreset: "today", dateFrom: "a", dateTo: "b", action: "DELETE" },
      { user: () => "Samet", device: () => "Tambur-1 Tablet" },
    ).map((c) => c.text);
    expect(chips).toEqual(["Arama: ÇV-1", "Tarih: Bugün", "Kullanıcı: Samet", "Tablet: Tambur-1 Tablet", "İşlem: Silme"]);
  });
});
