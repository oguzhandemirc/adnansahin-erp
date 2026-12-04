import { describe, it, expect } from "vitest";
import { activitySummary, activitySummaryText, SUMMARY_KEYS, type ActivitySummaryInput } from "./activity-summary";

// Aktivite kalanları (2026-12-04): fason sevk/kabul, sevkiyat, iş emri adımı,
// refakat kartı, metraj düzeltme, basılı belge — "ne oldu, hangi belge, ne kadar".
const SUB = "11111111-2222-4333-8444-555555555555";
const WO = "12345678-1234-4234-8234-123456789012";
const CUST = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

const row = (p: Partial<ActivitySummaryInput>): ActivitySummaryInput => ({
  action: "CREATE",
  tableName: "ROLL",
  recordLabel: null,
  ozet: {},
  changes: null,
  ...p,
});
const text = (p: Partial<ActivitySummaryInput>) => activitySummaryText(row(p));

describe("fason sevk ve kabul", () => {
  it("sevk: belge no · fasoncu · iş emri · top · metre (yükten)", () => {
    expect(
      text({
        tableName: "SUBCONTRACTOR_DISPATCH",
        recordLabel: "FS0412001",
        ozet: { dispatchNo: "FS0412001", subcontractorId: SUB, workOrderId: WO, rollCount: 12, totalQty: "600.5" },
        refLabels: { [SUB]: "Öz Boyahane", [WO]: "IE0412260003" },
      }),
    ).toBe("Fason sevk FS0412001 fasona gönderildi · Öz Boyahane · IE0412260003 · 12 top · 600,5 m");
  });
  it("kabul (yeni kayıt): dönen top + metre yükten, işaret yok", () => {
    const t = text({
      tableName: "SUBCONTRACTOR_RECEIPT",
      recordLabel: "FK0412001",
      ozet: { receiptNo: "FK0412001", subcontractorId: SUB, workOrderId: WO, rollCount: 2, totalQty: "60" },
      refLabels: { [SUB]: "Öz Boyahane", [WO]: "IE0412260003" },
    });
    expect(t).toBe("Fason kabul FK0412001 kabul edildi · Öz Boyahane · IE0412260003 · 2 top · 60 m döndü");
    expect(t).not.toContain("güncel bilgi");
  });
  it("kabul (eski kayıt): fasoncu ve sayılar bağlamdan (doğan toplar — değişmez, işaretsiz)", () => {
    expect(
      text({
        tableName: "SUBCONTRACTOR_RECEIPT",
        recordLabel: "FK0101001",
        ozet: { receiptNo: "FK0101001", workOrderId: WO },
        refLabels: { [WO]: "IE0101260001" },
        baglam: { subcontractorName: "Öz Boyahane", workOrderNo: "IE0101260001", rollCount: 3, totalQty: "148.25" },
      }),
    ).toBe("Fason kabul FK0101001 kabul edildi · Öz Boyahane · IE0101260001 · 3 top · 148,25 m döndü");
  });
  it("iptal: geri alınan top + sebep", () => {
    expect(
      text({
        tableName: "SUBCONTRACTOR_DISPATCH",
        action: "UPDATE",
        recordLabel: "FS0412001",
        ozet: { cancelled: true, cancelReason: "yanlış firma", rolledBackRollCount: 4 },
      }),
    ).toBe("Fason sevk FS0412001 iptal edildi — 4 top geri alındı — sebep: yanlış firma");
  });
});

describe("sevkiyat", () => {
  it("oluşturma (yeni kayıt): müşteri + çuval sayısı olay anından, işaret yok", () => {
    const t = text({
      tableName: "SHIPMENT",
      recordLabel: "SV0412001",
      ozet: { customerId: CUST, sackCount: 3 },
      refLabels: { [CUST]: "Metro Tekstil" },
    });
    expect(t).toBe("Sevkiyat SV0412001 oluşturuldu · Metro Tekstil · 3 çuval");
  });
  it("oluşturma (eski kayıt): bugünkü çuval/top/metre bağlamdan, '(güncel bilgi)' işaretli ve soluk", () => {
    const segs = activitySummary(
      row({
        tableName: "SHIPMENT",
        recordLabel: "SV0101001",
        ozet: { customerId: CUST },
        refLabels: { [CUST]: "Metro Tekstil" },
        baglam: { customerName: "Metro Tekstil", sackCount: 5, rollCount: 20, totalQty: "1000", guncel: true },
      }),
    );
    expect(segs.map((s) => s.text).join("")).toBe(
      "Sevkiyat SV0101001 oluşturuldu · Metro Tekstil · 5 çuval · 20 top · 1000 m (güncel bilgi)",
    );
    expect(segs[segs.length - 1]).toEqual({ text: " (güncel bilgi)", muted: true });
  });
  it("sevk (yeni kayıt): top + brüt metre + plaka olay anından", () => {
    expect(
      text({
        tableName: "SHIPMENT",
        action: "UPDATE",
        recordLabel: "SV0412001",
        ozet: { kind: "DISPATCH", rollCount: 20, totalQty: "1000", plateNumber: "34 ABC 12" },
      }),
    ).toBe("Sevkiyat SV0412001 sevk edildi · 20 top · 1000 m · plaka 34 ABC 12");
  });
  it("sevk (eski kayıt): top olay anından, metre bugünkü (işaretli)", () => {
    expect(
      text({
        tableName: "SHIPMENT",
        action: "UPDATE",
        recordLabel: "SV0101001",
        ozet: { kind: "DISPATCH", rollCount: 20 },
        baglam: { sackCount: 5, rollCount: 20, totalQty: "990", guncel: true },
      }),
    ).toBe("Sevkiyat SV0101001 sevk edildi · 20 top · 990 m (güncel bilgi)");
  });
});

describe("iş emri adımı ve refakat kartı", () => {
  it("adım: iş emri no + istasyon + taşınan top", () => {
    expect(
      text({
        tableName: "WORK_ORDER_STEP",
        action: "UPDATE",
        ozet: { status: "COMPLETED_FROM_QC2", movedRollCount: 3 },
        baglam: { workOrderNo: "IE0412260003", stationName: "Kurşun" },
      }),
    ).toBe("IE0412260003 iş emrinin Kurşun adımı tamamlandı · 3 top sonraki adıma geçti");
  });
  it("adım: acil işareti kaldırıldı", () => {
    expect(
      text({
        tableName: "WORK_ORDER_STEP",
        action: "UPDATE",
        ozet: { isUrgent: false },
        baglam: { workOrderNo: "IE0412260003", stationName: "Kurşun" },
      }),
    ).toBe("IE0412260003 iş emrinin Kurşun adımının acil işareti kaldırıldı");
  });
  it("adım: bağlam yoksa eski genel cümle", () => {
    expect(text({ tableName: "WORK_ORDER_STEP", action: "UPDATE", ozet: { status: "COMPLETED_FROM_QC2" } })).toBe(
      "İş Emri Adımı kaydı güncellendi",
    );
  });
  it("refakat kartı: kart no satırda, iş emri no eklenir", () => {
    const segs = activitySummary(
      row({
        tableName: "TRAVELER_CARD",
        action: "UPDATE",
        recordLabel: "RK0412001",
        ozet: { cardNumber: "RK0412001", event: "PRINT_REVISION" },
        baglam: { workOrderNo: "IE0412260003" },
      }),
    );
    const t = segs.map((s) => s.text).join("");
    expect(t).toContain("RK0412001");
    expect(t.endsWith(" · IE0412260003")).toBe(true);
    expect(segs[segs.length - 1]).toEqual({ text: "IE0412260003", strong: true });
  });
});

describe("gerçek veri ölçümünden (2026-12-04)", () => {
  it("refakat kartı no = iş emri no ise tekrar yazılmaz", () => {
    const t = text({
      tableName: "TRAVELER_CARD",
      action: "UPDATE",
      recordLabel: "IE3011260004",
      ozet: { cardNumber: "IE3011260004", event: "PRINT_EVENT" },
      baglam: { workOrderNo: "IE3011260004" },
    });
    expect(t.split("IE3011260004").length - 1).toBe(1);
  });
  it("eski sevkiyatın bugünkü sayıları sıfırsa yazılmaz, işaret de yok", () => {
    expect(
      text({
        tableName: "SHIPMENT",
        recordLabel: "SVK0212260017",
        ozet: { customerId: CUST },
        refLabels: { [CUST]: "Metro Tekstil" },
        baglam: { customerName: "Metro Tekstil", sackCount: 0, rollCount: 0, guncel: true },
      }),
    ).toBe("Sevkiyat SVK0212260017 oluşturuldu · Metro Tekstil");
  });
  it("kurşun bypass adımı: olay adı + top sayısı", () => {
    expect(
      text({
        tableName: "WORK_ORDER_STEP",
        action: "UPDATE",
        ozet: { event: "KURSUN_BYPASS_TAMBUR_COMPLETE_UNASSIGNED", rollCount: 1 },
        baglam: { workOrderNo: "IE2511260007", stationName: "Kurşun + KK2" },
      }),
    ).toBe("IE2511260007 iş emrinin Kurşun + KK2 adımı: kurşun tamburda kapandı (makine atanmamış) · 1 top");
  });
});

describe("metraj düzeltme ve basılı belge", () => {
  it("metraj: eski → yeni, fark, sebep", () => {
    expect(
      text({
        tableName: "ROLL_QTY_ADJUST",
        action: "UPDATE",
        recordLabel: "T0412001",
        ozet: { currentQty: 48.5, diffQty: -1.5, reason: "ölçüm hatası" },
      }),
    ).toBe("T0412001 topunun metrajı düzeltildi: 50 m → 48,5 m (−1,5 m) — sebep: ölçüm hatası");
  });
  it("belge: türü + no + yeniden düzenleme sürümü + sebep", () => {
    expect(
      text({
        tableName: "PRINTED_DOCUMENT",
        recordLabel: "IRS0412001",
        ozet: { docType: "SHIPMENT_DISPATCH", documentNo: "IRS0412001", event: "REISSUE", version: 2, reason: "plaka yanlış" },
      }),
    ).toBe("Sevk İrsaliyesi IRS0412001 yeniden düzenlendi (2. sürüm) — sebep: plaka yanlış");
  });
});

describe("sözleşme", () => {
  it("yeni özet anahtarları panel aynasında", () => {
    for (const k of ["dispatchNo", "receiptNo", "totalQty", "subcontractorId", "customerId", "sackCount", "currentQty", "diffQty", "docType", "movedRollCount"]) {
      expect(SUMMARY_KEYS).toContain(k);
    }
  });
});
