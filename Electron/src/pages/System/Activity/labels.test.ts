// BEKÇİ — Aktivite detayında sevkiyat sipariş bağı (`SET_ORDERS`) Türkçe okunur.
// NEGATİF SONDA: `auditKindLabel` null döndürülünce üç kontrol kırmızı.
import { describe, it, expect } from "vitest";
import { auditKindLabel } from "./labels";

describe("auditKindLabel — SHIPMENT SET_ORDERS", () => {
  it("sipariş numarası yükte varsa numara basılır", () => {
    expect(
      auditKindLabel("SHIPMENT", { kind: "SET_ORDERS", orderIds: ["a", "b"], orderNumbers: ["SP-1", "SP-2"], dispatched: true }),
    ).toBe("Sevkiyat siparişe bağlandı: SP-1, SP-2 (sevk sonrası)");
  });

  it("yalnız id varsa (eski kayıt) id kalır", () => {
    expect(auditKindLabel("SHIPMENT", { kind: "SET_ORDERS", orderIds: ["uuid-1"], dispatched: false })).toBe(
      "Sevkiyat siparişe bağlandı: uuid-1",
    );
  });

  it("boş dizi = bağ kaldırıldı", () => {
    expect(auditKindLabel("SHIPMENT", { kind: "SET_ORDERS", orderIds: [] })).toBe("Sevkiyatın sipariş bağı kaldırıldı");
  });

  it("başka tablo / bilinmeyen kind / boş yük → null", () => {
    expect(auditKindLabel("ORDER", { kind: "SET_ORDERS", orderIds: ["a"] })).toBeNull();
    expect(auditKindLabel("SHIPMENT", { kind: "OTHER" })).toBeNull();
    expect(auditKindLabel("SHIPMENT", null)).toBeNull();
  });
});
