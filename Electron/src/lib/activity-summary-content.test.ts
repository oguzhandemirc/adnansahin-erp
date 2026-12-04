import { describe, it, expect } from "vitest";
import { activitySummary, activitySummaryText, summaryFromData, SUMMARY_KEYS, type ActivitySummaryInput } from "./activity-summary";

// Aktivite ayrıntısı (2026-12-04): "neyin etiketi basıldı", "ne kesildi, ne kadar".
const P = "11111111-2222-4333-8444-555555555555"; // ana top
const SACK = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ITEM = "99999999-8888-4777-8666-555555555555";
const WO = "12345678-1234-4234-8234-123456789012";

const row = (p: Partial<ActivitySummaryInput>): ActivitySummaryInput => ({
  action: "CREATE",
  tableName: "ROLL",
  recordLabel: null,
  ozet: {},
  changes: null,
  ...p,
});
const text = (p: Partial<ActivitySummaryInput>) => activitySummaryText(row(p));

describe("etiket basımı — içerik", () => {
  const base = { tableName: "LABEL_PRINT_EVENT", recordLabel: "T0412" };
  it("olay anı içeriği: kumaş · renk · metre · kalite (kg ve şablon satırda yok)", () => {
    const t = text({
      ...base,
      ozet: {
        event: "LABEL_PRINTED", templateName: "Şablon A", peripheralName: "Yazıcı-1",
        labelContent: { barcode: "T0412", itemName: "PENYE", colorName: "GRİ", lengthMeters: 85.5, weightKg: 21.5, qualityGrade: "1.KALITE" },
      },
    });
    expect(t).toBe("T0412 barkodlu topun etiketi basıldı · PENYE · GRİ · 85,5 m · 1.KALITE");
  });
  it("eski kayıt: güncel bilgiden kurulur ve İŞARETLENİR", () => {
    const segs = activitySummary(row({ ...base, ozet: { event: "LABEL_PRINTED" }, guncel: { itemName: "PENYE", lengthMeters: 40 } }));
    expect(segs.map((s) => s.text).join("")).toBe("T0412 barkodlu topun etiketi basıldı · PENYE · 40 m (güncel bilgi)");
    expect(segs.at(-1)).toEqual({ text: " (güncel bilgi)", muted: true });
  });
  it("olay anı içeriği varken güncel bilgi KULLANILMAZ", () => {
    const t = text({ ...base, ozet: { event: "LABEL_PRINTED", labelContent: { itemName: "A", lengthMeters: 10 } }, guncel: { itemName: "B", lengthMeters: 99 } });
    expect(t).toContain("A · 10 m");
    expect(t).not.toContain("B");
    expect(t).not.toContain("güncel");
  });
  it("içerik hiç yoksa eski cümle (şablon + yazıcı)", () => {
    expect(text({ ...base, ozet: { event: "LABEL_PRINTED", templateName: "Ş", peripheralName: "Y" } })).toBe(
      "T0412 barkodlu topun etiketi basıldı — Ş (Y)",
    );
  });
  it("çuval etiketi: top adedi · toplam metre · müşteri; güncel bilgi eklenmez", () => {
    const t = text({
      ...base, recordLabel: "CV0412",
      ozet: { kind: "SACK", sackNo: "CV0412", labelContent: { rollCount: 12, lengthMeters: 1234.5, customerName: "Metro" } },
      guncel: { itemName: "YANLIŞ" },
    });
    expect(t).toBe("CV0412 çuvalının etiketi basıldı · 12 top · 1.234,5 m · Metro");
  });
});

describe("tambur kesimi", () => {
  it("açık kumaştan kesim: parça · içerik · kaynak top · kalan", () => {
    const segs = activitySummary(row({
      recordLabel: "F0412",
      ozet: {
        kind: "TAMBUR_CUT_FROM_OPEN_FABRIC", lengthMeters: 30, parentRemainingQty: 70, parentBarcode: "A0412", qualityGrade: "1.KALITE",
        childRoll: { barcode: "F0412", itemName: "PENYE", colorName: "GRİ", lengthMeters: 30, qualityGrade: "1.KALITE" },
      },
    }));
    expect(segs.map((s) => s.text).join("")).toBe("F0412 topu tamburda açık kumaştan kesildi · PENYE · GRİ · 30 m · 1.KALITE — kaynak A0412, kalan 70 m");
    expect(segs.find((s) => s.text === "A0412")?.strong).toBe(true);
  });
  it("eski kesim: kaynak kimliği ada çevrilir, kumaş güncel bilgiden + işaret; metre yükten", () => {
    const t = text({
      recordLabel: "F1",
      ozet: { kind: "TAMBUR_CUT_FROM_OPEN_FABRIC", lengthMeters: 25, parentOpenFabricId: P, parentRemainingQty: 0, qualityGrade: "A1" },
      refLabels: { [P]: "A1-ANA" },
      guncel: { itemName: "RİBANA", lengthMeters: 3, qualityGrade: "FIRE" },
    });
    expect(t).toBe("F1 topu tamburda açık kumaştan kesildi · RİBANA · 25 m · A1 — kaynak A1-ANA, kalan 0 m (güncel bilgi)");
  });
  it("depo kesimi alanları (cutLength, childQualityGrade)", () => {
    expect(text({ recordLabel: "F2", ozet: { kind: "TAMBUR_CUT_FROM_WAREHOUSE", cutLength: 12.25, childQualityGrade: "1.KALITE", parentBarcode: "W9", parentRemainingQty: 7.75 } })).toBe(
      "F2 topu tamburda depo topundan kesildi · 12,25 m · 1.KALITE — kaynak W9, kalan 7,75 m",
    );
  });
  it("çözülmemiş kimlik UUID olarak basılmaz", () => {
    const t = text({ recordLabel: "F3", ozet: { kind: "TAMBUR_CUT_FROM_OPEN_FABRIC", parentOpenFabricId: P, lengthMeters: 5 } });
    expect(t).not.toContain(P);
    expect(t).toBe("F3 topu tamburda açık kumaştan kesildi · 5 m");
  });
});

describe("kesimi bitirme ve geri alma", () => {
  it("kalan ayrı top: barkod + kalite", () => {
    expect(text({ action: "UPDATE", recordLabel: "A1", ozet: { remainingAction: "keep_1kalite", remainingQty: 12, remainingChildBarcode: "F9", remainingChildQuality: "1.KALITE" } })).toBe(
      "A1 topunun kesimi bitirildi — kalan 12 m F9 olarak ayrıldı (1.KALITE)",
    );
  });
  it("kalan atıldı / kalan yok", () => {
    expect(text({ action: "UPDATE", recordLabel: "A1", ozet: { remainingAction: "discard", remainingQty: 3 } })).toBe("A1 topunun kesimi bitirildi — kalan 3 m atıldı (kayıt dışı)");
    expect(text({ action: "UPDATE", recordLabel: "A1", ozet: { remainingAction: "keep_1kalite", remainingQty: 0 } })).toBe("A1 topunun kesimi bitirildi — kalan yok");
  });
  it("tek parça geri alma: iptal edilen parça + dönen metre", () => {
    expect(text({ action: "UPDATE", recordLabel: "A1", ozet: { event: "TAMBUR_UNDO_SINGLE", cancelledChildBarcode: "F9", restoredLen: 30, restoredTo: "PARENT" } })).toBe(
      "A1 topunun tambur kesimi geri alındı — F9 parçası iptal edildi, 30 m geri döndü",
    );
  });
});

describe("çuval okutma, top girişi, iş emrine alma, iptal", () => {
  it("okutma: çuval no + metre", () => {
    expect(text({ action: "UPDATE", recordLabel: "T9", ozet: { kind: "SACK_SCAN", sackId: SACK, lengthMeters: 40 }, refLabels: { [SACK]: "CV0001" } })).toBe(
      "T9 topu CV0001 çuvalına okutuldu · 40 m",
    );
  });
  it("çıkarma: hangi çuvaldan", () => {
    expect(text({ action: "UPDATE", recordLabel: "T9", ozet: { kind: "SACK_UNSCAN", fromSackId: SACK }, refLabels: { [SACK]: "CV0001" } })).toBe(
      "T9 topu CV0001 çuvalından çıkarıldı",
    );
  });
  it("top girişi: kumaş adı + metre + kg", () => {
    expect(text({ recordLabel: "T1", ozet: { itemId: ITEM, initialQty: 50, weightKg: 12 }, refLabels: { [ITEM]: "PENYE" } })).toBe(
      "T1 topu girildi · PENYE · 50 m · 12 kg",
    );
  });
  it("iş emrine alma", () => {
    expect(text({ action: "UPDATE", recordLabel: "T1", ozet: { status: "IN_PRODUCTION", workOrderId: WO, qtyIn: 50 }, refLabels: { [WO]: "IE0412" } })).toBe(
      "T1 topu IE0412 iş emrine alındı · 50 m",
    );
  });
  it("iptal ve fire + sebep", () => {
    expect(text({ action: "UPDATE", recordLabel: "T1", ozet: { mode: "CANCEL", reason: "Hatalı kayıt" } })).toBe("T1 topu iptal edildi — sebep: Hatalı kayıt");
    expect(text({ action: "UPDATE", recordLabel: "T1", ozet: { mode: "SCRAP" } })).toBe("T1 topu fireye ayrıldı");
  });
});

describe("ayrıntı özeti", () => {
  it("summaryFromData yeni anahtarları taşır (labelContent, childRoll, kimlikler)", () => {
    const s = summaryFromData({ labelContent: { itemName: "A" }, childRoll: { barcode: "F" }, sackId: SACK, variantMatch: "x" }, null);
    expect(s).toEqual({ labelContent: { itemName: "A" }, childRoll: { barcode: "F" }, sackId: SACK });
  });
  it("anahtar listesi sabit (backend SUMMARY_KEYS aynası)", () => {
    expect(SUMMARY_KEYS).toContain("labelContent");
    expect(SUMMARY_KEYS).toContain("remainingChildId");
    expect(new Set(SUMMARY_KEYS).size).toBe(SUMMARY_KEYS.length);
  });
});
