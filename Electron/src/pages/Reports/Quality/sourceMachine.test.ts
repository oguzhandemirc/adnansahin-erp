import { describe, expect, it } from "vitest";
import { matchesPickerQuery } from "@/components/forms/ListPickerModal";
import { fullDefectList, isEmptySourceMachineReport, orderSourceMachineRows, rowLabel, summaryHint, topDefectsSummary, type SourceMachineRow } from "./sourceMachine";
import { buildSourceMachineExport } from "./sourceMachineExport";

const row = (over: Partial<SourceMachineRow>): SourceMachineRow => ({
  kind: "MACHINE",
  machineId: "m",
  machineCode: "MAK1",
  ad: "Tezgâh",
  aktif: true,
  hamTop: 10,
  girisMetre: 500,
  hataliTop: 1,
  hataAdedi: 1,
  hataOrani: 10,
  hataTipleri: [],
  kk1SorunluTop: 2,
  kk1SorunAdedi: 3,
  kk1SorunOrani: 20,
  kk1SorunKirilimi: [],
  ...over,
});

describe("Makine Karnesi — satır sırası", () => {
  it("makineler sayısal ada göre, sonra Belirtilmemiş, en altta Makinesi bilinmiyor", () => {
    const rows = [
      row({ kind: "UNKNOWN", ad: "Makinesi bilinmiyor", hamTop: null }),
      row({ ad: "Tezgâh 10" }),
      row({ kind: "UNSPECIFIED", ad: "Belirtilmemiş" }),
      row({ ad: "Tezgâh 2" }),
    ];
    expect(orderSourceMachineRows(rows).map((r) => r.ad)).toEqual(["Tezgâh 2", "Tezgâh 10", "Belirtilmemiş", "Makinesi bilinmiyor"]);
  });

  it("girdiyi yerinde değiştirmez", () => {
    const rows = [row({ ad: "B" }), row({ ad: "A" })];
    orderSourceMachineRows(rows);
    expect(rows.map((r) => r.ad)).toEqual(["B", "A"]);
  });
});

describe("Makine Karnesi — kırılım özeti", () => {
  const k = [
    { defectTypeId: "1", ad: "Leke", adet: 2 },
    { defectTypeId: "2", ad: "Delik", adet: 4 },
    { defectTypeId: "3", ad: "Atkı kaçığı", adet: 2 },
  ];
  it("en sık iki tip + kalan sayısı; eşit adette ada göre", () => {
    expect(topDefectsSummary(k)).toBe("Delik (4) · Atkı kaçığı (2) +1");
    expect(topDefectsSummary(k, 1)).toBe("Delik (4) +2");
    expect(topDefectsSummary(k.slice(0, 1))).toBe("Leke (2)");
  });
  it("boş / null kırılım '—'", () => {
    expect(topDefectsSummary([])).toBe("—");
    expect(topDefectsSummary(null)).toBe("—");
    expect(fullDefectList(undefined)).toBe("—");
  });
  it("tam liste aynı sırayla", () => {
    expect(fullDefectList(k)).toBe("Delik: 4, Atkı kaçığı: 2, Leke: 2");
  });
});

describe("Makine Karnesi — etiket ve null biçimi", () => {
  it("pasif makineye '(pasif)' eklenir, makinesiz satır adı aynen", () => {
    expect(rowLabel(row({ aktif: false, ad: "T1" }))).toBe("T1 (pasif)");
    expect(rowLabel(row({ kind: "UNSPECIFIED", ad: "Belirtilmemiş", aktif: null }))).toBe("Belirtilmemiş");
  });

  it("çıktıda UNKNOWN satırının null kk1/top alanları '—', hata sayısı basılır", () => {
    const spec = buildSourceMachineExport({
      report: {
        satirlar: [row({ kind: "UNKNOWN", ad: "Makinesi bilinmiyor", machineId: null, aktif: null, hamTop: null, girisMetre: null, hataliTop: 3, hataOrani: null, kk1SorunluTop: null, kk1SorunAdedi: null, kk1SorunOrani: null })],
        ozet: { hamTop: 0, girisMetre: 0, hataliTop: 3, hataAdedi: 3, hataOrani: null, kk1SorunluTop: 0, kk1SorunAdedi: 0, kk1SorunOrani: null },
      },
      periodLabel: "01.11.2026 – 28.11.2026",
      machineLabel: null,
    });
    const r = spec.tables[0]!.rows[0]!;
    expect(r).toMatchObject({ hamTop: "—", girisMetre: "—", kk1SorunluTop: "—", kk1SorunOrani: "—", kk1: "—", hataliTop: 3, hataOrani: "—" });
    expect(spec.meta?.some((m) => m.startsWith("SÜZGEÇ"))).toBe(false);
  });
});

describe("liste seçicisi araması", () => {
  it("Türkçe büyük/küçük harf ve alt metin eşleşir", () => {
    expect(matchesPickerQuery({ id: "1", label: "İplik Tezgâhı", sub: "MAK7" }, "iplik")).toBe(true);
    expect(matchesPickerQuery({ id: "1", label: "Tezgâh", sub: "MAK7" }, "mak7")).toBe(true);
    expect(matchesPickerQuery({ id: "1", label: "Tezgâh", sub: null }, "  ")).toBe(true);
    expect(matchesPickerQuery({ id: "1", label: "Tezgâh", sub: null }, "örme")).toBe(false);
  });
});

describe("Makine Karnesi — boş dönem ve özet alt satırı", () => {
  const ozet0 = { hamTop: 0, girisMetre: 0, hataliTop: 0, hataAdedi: 0, hataOrani: null, kk1SorunluTop: 0, kk1SorunAdedi: 0, kk1SorunOrani: null };
  const sifir = (over: Partial<SourceMachineRow> = {}) => row({ hamTop: 0, girisMetre: 0, hataliTop: 0, hataAdedi: 0, hataOrani: null, kk1SorunluTop: 0, kk1SorunAdedi: 0, kk1SorunOrani: null, ...over });

  it("ham top yok ve yalnız sıfır satırları → boş (tablo boş durum metnini basar)", () => {
    expect(isEmptySourceMachineReport({ satirlar: [sifir(), sifir({ kind: "UNSPECIFIED", ad: "Belirtilmemiş" })], ozet: ozet0 })).toBe(true);
    expect(isEmptySourceMachineReport({ satirlar: [], ozet: ozet0 })).toBe(true);
  });

  it("ham top varsa ya da kohortsuz hata satırı (Makinesi bilinmiyor) varsa boş DEĞİL", () => {
    expect(isEmptySourceMachineReport({ satirlar: [row({})], ozet: { ...ozet0, hamTop: 10 } })).toBe(false);
    const unknown = sifir({ kind: "UNKNOWN", hamTop: null, kk1SorunAdedi: null, hataliTop: 3, hataAdedi: 3 });
    expect(isEmptySourceMachineReport({ satirlar: [sifir(), unknown], ozet: { ...ozet0, hataliTop: 3, hataAdedi: 3 } })).toBe(false);
  });

  it("alt satır: oran + adet; oran yoksa yalnız adet; ikisi de yoksa satır basılmaz", () => {
    expect(summaryHint("27,4%", 41, "41 sorun işareti")).toBe("27,4% · 41 sorun işareti");
    expect(summaryHint("0%", 0, "0 sorun işareti")).toBe("0% · 0 sorun işareti");
    expect(summaryHint(null, 3, "3 hata kaydı")).toBe("3 hata kaydı");
    expect(summaryHint(null, 0, "0 hata kaydı")).toBeUndefined();
  });
});
