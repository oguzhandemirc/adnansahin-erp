import { describe, it, expect } from "vitest";
import { activitySummaryText, labelChanges, summaryFromData, type ActivitySummaryInput } from "./activity-summary";

// Aktivite satırı DENETÇİ içindir: cümlede UUID, tablo adı, İngilizce alan adı yok.
const UUID = "3f1c2a9e-1b2c-4d5e-8f90-a1b2c3d4e5f6";
const row = (p: Partial<ActivitySummaryInput>): ActivitySummaryInput => ({
  action: "UPDATE",
  tableName: "SACK",
  recordLabel: null,
  ozet: {},
  changes: null,
  ...p,
});
const text = (p: Partial<ActivitySummaryInput>) => activitySummaryText(row(p));

describe("kural 1 — etiket basımı", () => {
  it("top etiketi: barkod + şablon + yazıcı", () => {
    expect(
      text({
        action: "CREATE",
        tableName: "LABEL_PRINT_EVENT",
        recordLabel: "T031226H0028",
        ozet: { event: "LABEL_PRINTED", barcode: "T031226H0028", templateName: "Şablon A", peripheralName: "Yazıcı-1" },
      }),
    ).toBe("T031226H0028 barkodlu topun etiketi basıldı — Şablon A (Yazıcı-1)");
  });
  it("çuval etiketi", () => {
    expect(text({ action: "CREATE", tableName: "LABEL_PRINT_EVENT", recordLabel: "ÇV-0123", ozet: { kind: "SACK", sackNo: "ÇV-0123" } })).toBe(
      "ÇV-0123 çuvalının etiketi basıldı",
    );
  });
  it("yazıcı adı yoksa dil yazılır", () => {
    expect(text({ tableName: "LABEL_PRINT_EVENT", recordLabel: "T1", ozet: { event: "LABEL_PRINTED", templateName: "Ş", language: "ZPL" } })).toContain("— Ş (ZPL)");
  });
});

describe("kural 2 — yazıcıya gönderim", () => {
  it("teslim / deneme / ulaşmadı", () => {
    const base = { action: "CREATE", tableName: "LABEL_NATIVE_PRINT", recordLabel: "T1" };
    expect(text({ ...base, ozet: { delivered: true } })).toBe("T1 topunun etiketi yazıcıya gönderildi (teslim edildi)");
    expect(text({ ...base, ozet: { simulated: true, delivered: false } })).toContain("(deneme baskısı)");
    expect(text({ ...base, ozet: { delivered: false } })).toContain("(yazıcıya ulaşmadı)");
  });
});

describe("kural 3 — çuval notu", () => {
  it("eski değer kayıtta YOKSA ok (→) kurulmaz", () => {
    const t = text({ recordLabel: "ÇV-0123", ozet: { kind: "SACK_NOTES", notes: "1" } });
    expect(t).toBe("ÇV-0123 çuvalının notu '1' olarak kaydedildi");
    expect(t).not.toContain("→");
  });
  it("eski değer varsa eski → yeni", () => {
    expect(text({ recordLabel: "ÇV-1", ozet: { kind: "SACK_NOTES", notes: "ikinci not", oldNotes: "ilk not" } })).toBe(
      "ÇV-1 çuvalının notu değiştirildi: 'ilk not' → 'ikinci not'",
    );
  });
  it("not silindi (notes null)", () => {
    expect(text({ recordLabel: "ÇV-1", ozet: { kind: "SACK_NOTES", notes: null } })).toBe("ÇV-1 çuvalının notu silindi");
  });
  it("önceden not yoksa 'not eklendi'", () => {
    expect(text({ recordLabel: "ÇV-1", ozet: { kind: "SACK_NOTES", notes: "a", oldNotes: null } })).toBe("ÇV-1 çuvalına not eklendi: 'a'");
  });
});

describe("kural 4 — tartım ve bilinen olaylar", () => {
  it("tartım kg + kaynak", () => {
    expect(text({ recordLabel: "ÇV-7", ozet: { kind: "WEIGH", weightKg: 41.2, source: "SCALE" } })).toBe("ÇV-7 çuvalı tartıldı: 41,2 kg (kantardan)");
    expect(text({ recordLabel: "ÇV-7", ozet: { kind: "WEIGH", weightKg: 40, source: "MANUAL" } })).toContain("(elle girildi)");
  });
  it("Adnan'ın sık olayları sade cümle", () => {
    expect(text({ tableName: "ROLL", recordLabel: "T9", ozet: { kind: "SACK_SCAN", barcode: "T9" } })).toBe("T9 topu çuvala okutuldu");
    expect(text({ action: "CREATE", tableName: "ROLL", recordLabel: "T9", ozet: { kind: "TAMBUR_CUT_FROM_OPEN_FABRIC" } })).toBe(
      "T9 topu tamburda açık kumaştan kesildi",
    );
    expect(text({ tableName: "WORK_ORDER", recordLabel: "İE-0042", ozet: { event: "ORDER_LINK_ADDED" } })).toBe("İE-0042 iş emrine sipariş bağlandı");
  });
  it("cümlesi olmayan ama Türkçesi olan olay", () => {
    expect(text({ tableName: "ROLL", recordLabel: "T9", ozet: { kind: "MANUAL_MOVE" } })).toBe("Elle taşıma: T9");
  });
  it("Türkçesi olmayan iç işaret ham basılmaz", () => {
    expect(text({ action: "CREATE", tableName: "SACK", recordLabel: "ÇV-1", ozet: { kind: "XYZ_INTERNAL" } })).toBe("Çuval ÇV-1 oluşturuldu");
  });
});

describe("kural 5 — alan değişiklikleri", () => {
  it("ilk iki alan, fazlası +N; teknik alan cümleye girmez", () => {
    const t = text({
      tableName: "SACK",
      recordLabel: "ÇV-1",
      changes: [
        { field: "labelDirty", old: false, new: true },
        { field: "status", old: "OPEN", new: "CLOSED" },
        { field: "notes", old: "a", new: "b" },
        { field: "weightKg", old: 1, new: 2 },
      ],
    });
    expect(t).not.toContain("labelDirty");
    expect(t).toMatch(/^Çuval ÇV-1 güncellendi — /);
    expect(t).toContain("(+1 değişiklik)");
    expect(t).toContain("→");
  });
  it("çözülmemiş UUID değer basılmaz", () => {
    const t = text({ recordLabel: "ÇV-1", changes: [{ field: "customerId", old: UUID, new: null }] });
    expect(t).not.toContain(UUID);
    expect(t).toContain("değiştirildi");
  });
});

describe("kural 6 — genel cümle", () => {
  it("numara varsa modül + numara + fiil", () => {
    expect(text({ action: "CREATE", tableName: "SHIPMENT", recordLabel: "SV-0012" })).toBe("Sevkiyat SV-0012 oluşturuldu");
  });
  it("recordLabel null iken UUID ve tablo adı GÖRÜNMEZ", () => {
    const t = text({ action: "DELETE", tableName: "SHIPMENT", recordLabel: null });
    expect(t).toBe("Sevkiyat kaydı silindi");
    const bilinmeyen = text({ action: "CREATE", tableName: "SOME_RAW_TABLE", recordLabel: UUID });
    expect(bilinmeyen).not.toContain(UUID);
    expect(bilinmeyen).not.toContain("SOME_RAW_TABLE");
  });
});

describe("detay yardımcıları", () => {
  it("summaryFromData eski notu yalnız oldData'da varsa taşır", () => {
    expect(summaryFromData({ kind: "SACK_NOTES", notes: "x", labelDirty: true }, null)).toEqual({ kind: "SACK_NOTES", notes: "x" });
    expect(summaryFromData({ kind: "SACK_NOTES", notes: "x" }, { notes: "y" }).oldNotes).toBe("y");
  });
  it("labelChanges kimliği refLabels ile adlandırır, çözülemeyeni 'tanımsız kayıt' yapar", () => {
    const out = labelChanges(
      [
        { field: "customerId", old: UUID, new: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" },
        { field: "variantId", old: null, new: UUID },
      ],
      { [UUID]: "Metro Tekstil" },
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.oldLabel).toBe("Metro Tekstil");
    expect(out[0]?.newLabel).toBe("tanımsız kayıt");
  });
});
