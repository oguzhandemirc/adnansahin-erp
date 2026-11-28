import { describe, expect, it } from "vitest";
import { canSaveSourceCorrection, isRawSourceRoll, sameIdSet, sourceDefectsText } from "./rollSourceService";

describe("ham top kaynak bilgisi — saf yardımcılar", () => {
  it("yalnız KK1 ham girişi (tedarikçi kabulü · elle giriş) kaynak satırı taşır", () => {
    expect(isRawSourceRoll("SUPPLIER_RECEIPT")).toBe(true);
    expect(isRawSourceRoll("MANUAL_ENTRY")).toBe(true);
    expect(isRawSourceRoll("TAMBUR_CUT")).toBe(false);
    expect(isRawSourceRoll(undefined)).toBe(false);
  });

  it("sorun metni virgüllü, boşsa '—'", () => {
    expect(sourceDefectsText([{ defectTypeId: "1", ad: "Delik" }, { defectTypeId: "2", ad: "Leke" }])).toBe("Delik, Leke");
    expect(sourceDefectsText([])).toBe("—");
    expect(sourceDefectsText(undefined)).toBe("—");
  });

  it("küme eşitliği sırayı önemsemez", () => {
    expect(sameIdSet(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameIdSet(["a"], ["a", "b"])).toBe(false);
    expect(sameIdSet([], [])).toBe(true);
  });

  it("kaydet kapısı: sebep ≥ 3 (kırpılmış), en az bir değişiklik, sorun ≤ 5", () => {
    const base = { reason: "yanlış makine", machineChanged: true, defectsChanged: false, defectCount: 0 };
    expect(canSaveSourceCorrection(base)).toBe(true);
    expect(canSaveSourceCorrection({ ...base, reason: "  ab " })).toBe(false);
    expect(canSaveSourceCorrection({ ...base, machineChanged: false })).toBe(false);
    expect(canSaveSourceCorrection({ ...base, machineChanged: false, defectsChanged: true, defectCount: 6 })).toBe(false);
    expect(canSaveSourceCorrection({ ...base, reason: "x".repeat(501) })).toBe(false);
  });
});
