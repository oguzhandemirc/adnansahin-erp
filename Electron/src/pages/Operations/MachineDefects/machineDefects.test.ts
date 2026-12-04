// =============================================================================
// Makine Hataları — saf mantık: sıralama · dönem ön ayarları · süzgeç ↔ URL ↔ istek · hücre/özet metinleri
// =============================================================================
import { describe, expect, it } from "vitest";
import type { SourceMachineRow } from "@/pages/Reports/Quality/sourceMachine";
import { endOfDayIso, startOfDayIso } from "@/pages/Reports/_lib/report-date";
import {
  activePreset,
  buildEventParams,
  buildListParams,
  DEFAULT_SORT,
  EVENT_PAGE_SIZE,
  eventRowKey,
  filterNotes,
  initialEventView,
  isQuiet,
  mergeEventPages,
  pickerSummary,
  presetRange,
  readFilters,
  rowHasActivity,
  sortMachineRows,
  toggleSort,
  topProblem,
  topProblems,
  toPickerOptions,
  writeFilters,
  type MachineDefectFilters,
  type MachineEvent,
} from "./machineDefects";

function row(over: Partial<SourceMachineRow>): SourceMachineRow {
  return {
    kind: "MACHINE", machineId: "m", machineCode: null, ad: "Tezgâh", aktif: true,
    hamTop: 10, girisMetre: 1000, hataliTop: 0, hataAdedi: 0, hataOrani: 0, hataTipleri: [],
    kk1SorunluTop: 0, kk1SorunAdedi: 0, kk1SorunOrani: 0, kk1SorunKirilimi: [],
    ...over,
  };
}
const NONE: MachineDefectFilters = { machineIds: [], defectTypeId: null, onlyProblem: false, q: "" };
const names = (rows: SourceMachineRow[]) => rows.map((r) => r.ad);

describe("sıralama", () => {
  const rows = [
    row({ ad: "Tezgâh 10", machineId: "a", kk1SorunOrani: 5 }),
    row({ kind: "UNKNOWN", machineId: null, ad: "Makinesi bilinmiyor", hamTop: null, kk1SorunOrani: null }),
    row({ ad: "Tezgâh 2", machineId: "b", kk1SorunOrani: 5 }),
    row({ kind: "UNSPECIFIED", machineId: null, ad: "Belirtilmemiş", kk1SorunOrani: 90 }),
    row({ ad: "Tezgâh 3", machineId: "c", kk1SorunOrani: 20 }),
    row({ ad: "Tezgâh 4", machineId: "d", kk1SorunOrani: null }),
  ];

  it("varsayılan KK1 % azalan; eşitlikte ad sayı-duyarlı (2 < 10); boş değer sona; makinesizler en altta", () => {
    expect(DEFAULT_SORT).toEqual({ key: "kk1SorunOrani", dir: "desc" });
    expect(names(sortMachineRows(rows, DEFAULT_SORT))).toEqual([
      "Tezgâh 3", "Tezgâh 2", "Tezgâh 10", "Tezgâh 4", "Belirtilmemiş", "Makinesi bilinmiyor",
    ]);
  });

  it("artan yönde de boş değer sona kalır, makinesizler yine altta (yüksek oranlı Belirtilmemiş öne çıkmaz)", () => {
    expect(names(sortMachineRows(rows, { key: "kk1SorunOrani", dir: "asc" }))).toEqual([
      "Tezgâh 2", "Tezgâh 10", "Tezgâh 3", "Tezgâh 4", "Belirtilmemiş", "Makinesi bilinmiyor",
    ]);
  });

  it("ada göre sıralama Türkçe ve sayı-duyarlı; girdiyi değiştirmez", () => {
    const before = names(rows);
    expect(names(sortMachineRows(rows, { key: "ad", dir: "asc" })).slice(0, 4)).toEqual(["Tezgâh 2", "Tezgâh 3", "Tezgâh 4", "Tezgâh 10"]);
    expect(names(rows)).toEqual(before);
  });

  it("son sorun tarihi en yeni önce; tarihsiz sona", () => {
    const r = [
      row({ ad: "A", sonSorunAt: "2026-11-01T08:00:00.000Z" }),
      row({ ad: "B", sonSorunAt: null }),
      row({ ad: "C", sonSorunAt: "2026-11-20T08:00:00.000Z" }),
    ];
    expect(names(sortMachineRows(r, { key: "sonSorunAt", dir: "desc" }))).toEqual(["C", "A", "B"]);
  });

  it("başlık tıklaması: aynı sütun yön çevirir; yeni sayı sütunu azalan, ad artan başlar", () => {
    expect(toggleSort(DEFAULT_SORT, "kk1SorunOrani")).toEqual({ key: "kk1SorunOrani", dir: "asc" });
    expect(toggleSort(DEFAULT_SORT, "hataOrani")).toEqual({ key: "hataOrani", dir: "desc" });
    expect(toggleSort(DEFAULT_SORT, "ad")).toEqual({ key: "ad", dir: "asc" });
  });
});

describe("dönem ön ayarları", () => {
  const now = new Date(2026, 10, 27, 15, 30); // Cuma 27.11.2026

  it("Bugün = günün başı → sonu; Bu hafta = pazartesi başı → bugün sonu", () => {
    expect(presetRange("today", now)).toEqual({ dateFrom: startOfDayIso("2026-11-27"), dateTo: endOfDayIso("2026-11-27") });
    expect(presetRange("week", now)).toEqual({ dateFrom: startOfDayIso("2026-11-23"), dateTo: endOfDayIso("2026-11-27") });
    const sunday = new Date(2026, 10, 29, 9, 0);
    expect(presetRange("week", sunday).dateFrom).toBe(startOfDayIso("2026-11-23"));
  });

  it("Son 30 gün rapor hook'unun varsayılan penceresiyle aynı; etkin ön ayar geri tanınır, elle aralık tanınmaz", () => {
    const r = presetRange("30d", now);
    expect(activePreset(r.dateFrom, r.dateTo, now)).toBe("30d");
    const t = presetRange("today", now);
    expect(activePreset(t.dateFrom, t.dateTo, now)).toBe("today");
    expect(activePreset(startOfDayIso("2026-10-01"), endOfDayIso("2026-10-05"), now)).toBeNull();
  });
});

describe("süzgeç ↔ URL ↔ istek", () => {
  it("URL yazımı ↔ okuması gidiş-dönüş; boş değer anahtarı düşürür, başka anahtarlara dokunmaz", () => {
    const f: MachineDefectFilters = { machineIds: ["a", "b"], defectTypeId: "t1", onlyProblem: true, q: " Tez " };
    const sp = writeFilters(new URLSearchParams("dateFrom=x&dateTo=y"), f);
    expect(sp.get("sourceMachineId")).toBe("a,b");
    expect(sp.get("dateFrom")).toBe("x");
    expect(readFilters(sp)).toEqual({ ...f, q: "Tez" });
    const cleared = writeFilters(sp, NONE);
    expect([...cleared.keys()].sort()).toEqual(["dateFrom", "dateTo"]);
    expect(readFilters(new URLSearchParams("sourceMachineId=,a,,"))).toMatchObject({ machineIds: ["a"] });
  });

  it("liste isteği: süzgeç yoksa yalnız tarih; varsa sunucu anahtarlarıyla", () => {
    const range = { dateFrom: "F", dateTo: "T" };
    const empty = buildListParams(range, NONE);
    expect(Object.entries(empty).filter(([, v]) => v !== undefined)).toEqual([["dateFrom", "F"], ["dateTo", "T"]]);
    expect(buildListParams(range, { machineIds: ["a", "b"], defectTypeId: "t", onlyProblem: true, q: " x " })).toEqual({
      dateFrom: "F", dateTo: "T", sourceMachineId: "a,b", defectTypeId: "t", sorunlu: "true", q: "x",
    });
  });

  it("yan panel isteği: görünüm → tur/sorunlu; tür süzgeci taşınır; sayfa boyu + imleç", () => {
    const range = { dateFrom: "F", dateTo: "T" };
    expect(buildEventParams(range, NONE, "all")).toMatchObject({ limit: String(EVENT_PAGE_SIZE), tur: undefined, sorunlu: undefined, cursor: undefined });
    expect(buildEventParams(range, NONE, "problem")).toMatchObject({ tur: undefined, sorunlu: "true" });
    expect(buildEventParams(range, NONE, "kk1", "c1")).toMatchObject({ tur: "kk1", sorunlu: undefined, cursor: "c1" });
    expect(buildEventParams(range, { ...NONE, onlyProblem: true }, "kk1")).toMatchObject({ tur: "kk1", sorunlu: "true" });
    expect(buildEventParams(range, { ...NONE, defectTypeId: "t" }, "hata")).toMatchObject({ tur: "hata", defectTypeId: "t" });
    expect(initialEventView(NONE)).toBe("all");
    expect(initialEventView({ onlyProblem: true })).toBe("problem");
  });

  it("satır anahtarı: makine kimliği · Belirtilmemiş → unspecified · Makinesi bilinmiyor tıklanamaz", () => {
    expect(eventRowKey({ kind: "MACHINE", machineId: "m1" })).toBe("m1");
    expect(eventRowKey({ kind: "UNSPECIFIED", machineId: null })).toBe("unspecified");
    expect(eventRowKey({ kind: "UNKNOWN", machineId: null })).toBeNull();
  });
});

describe("hücre ve özet metinleri", () => {
  it("en sık sorunlar: KK1 + sonradan hata aynı türde toplanır, adet azalan, en çok 5", () => {
    const r = row({
      kk1SorunKirilimi: [{ defectTypeId: "d", ad: "Delik", adet: 2 }, { defectTypeId: "l", ad: "Leke", adet: 3 }],
      hataTipleri: [{ defectTypeId: "d", ad: "Delik", adet: 2 }, { defectTypeId: null, ad: "Diğer", adet: 1 },
        { defectTypeId: "a", ad: "A", adet: 1 }, { defectTypeId: "b", ad: "B", adet: 1 }, { defectTypeId: "c", ad: "C", adet: 1 }],
    });
    expect(topProblems(r).map((d) => `${d.ad}:${d.adet}`)).toEqual(["Delik:4", "Leke:3", "A:1", "B:1", "C:1"]);
    expect(topProblem(r)?.ad).toBe("Delik");
    expect(topProblem(row({}))).toBeNull();
  });

  it("sönük hücre: 0, null ve tanımsız; dolu sayı sönük değil", () => {
    expect([isQuiet(0), isQuiet(null), isQuiet(undefined), isQuiet(3)]).toEqual([true, true, true, false]);
  });

  it("tezgâh düğmesi özeti ve seçenek dönüşümü (kimliksiz seçenek düşer)", () => {
    const opts = toPickerOptions([{ id: "a", ad: "Tezgâh 1", kod: "T1" }, { ad: "kimliksiz" }]);
    expect(opts).toEqual([{ id: "a", label: "Tezgâh 1", sub: "T1" }]);
    expect(pickerSummary([], opts)).toBe("Tümü");
    expect(pickerSummary(["a"], opts)).toBe("Tezgâh 1");
    expect(pickerSummary(["a", "b"], opts)).toBe("2 tezgâh");
  });

  it("çıktı süzgeç notları seçilen adlarla; süzgeç yoksa boş", () => {
    const o = { machines: [{ id: "a", label: "Tezgâh 1" }], types: [{ id: "t", label: "Delik" }] };
    expect(filterNotes(NONE, o)).toEqual([]);
    expect(filterNotes({ machineIds: ["a"], defectTypeId: "t", onlyProblem: true, q: "x" }, o)).toEqual([
      "FİLTRE — Tezgâh: Tezgâh 1.", "FİLTRE — Tür: Delik.", "FİLTRE — Yalnız sorunlu tezgâhlar.", 'FİLTRE — Arama: "x".',
    ]);
  });

  it("hareketsiz satır yan panelde istek atmaz; sayfalar birleşirken yinelenen olay tek kez", () => {
    expect(rowHasActivity(row({ hamTop: 0, hataAdedi: 0 }))).toBe(false);
    expect(rowHasActivity(row({ kind: "UNKNOWN", hamTop: null, hataAdedi: 2 }))).toBe(true);
    const e = (id: string, tur: MachineEvent["tur"] = "KK1"): MachineEvent => ({ tur, id, at: "", rollId: "r", barkod: null, metre: 0, sorunlar: [], istasyon: null, kullanici: null });
    const merged = mergeEventPages([{ items: [e("1"), e("2")], nextCursor: "c" }, { items: [e("2"), e("2", "HATA")], nextCursor: null }]);
    expect(merged.map((x) => `${x.tur}:${x.id}`)).toEqual(["KK1:1", "KK1:2", "HATA:2"]);
  });
});
