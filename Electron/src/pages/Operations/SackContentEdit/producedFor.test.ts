import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import {
  notSelectedWarnings,
  otherCustomerProducedFor,
  preselectIds,
  producedForIds,
  useProducedForPreselect,
} from "./producedFor";
import type { OpenOrder, ProducedForOrder } from "./types";

// ═══════════════════════════════════════════════════════════════════════════
// BEKÇİ — Sevkiyat Kur "Bu çuvallar için üretildi" saf mantığı (2026-12-03)
//   §1 ön-seçim: aynı cari + şube TAM eşit (şubeli sevkiyatta) + açık statü + listede dönen;
//      §1b şubesiz İE siparişi şubeli sevkiyatta görünmez → ön-seçilmez (negatif sonda)
//   §2b liste yüklenmeden ön-seçim beklenir
//   §2 bayrak AÇIK → ön-seçim bir kez uygulanır, kullanıcı kaldırınca geri gelmez;
//      cari değişince yeni cari için bir kez daha
//   §3 bayrak KAPALI → ön-seçim YOK (bugünkü davranış)
//   §4 başka müşteri uyarısı yalnız farklı caride
//   §5 "seçili değil" uyarısı: başka sipariş aynı kumaş/renkte seçili + iş emri siparişi seçili değil;
//      renk farklıysa ya da hiçbir şey seçili değilse uyarı yok
//   §6 alan yok (eski backend) → her şey boş
// ═══════════════════════════════════════════════════════════════════════════

const pf = (o: Partial<ProducedForOrder> & { orderId: string }): ProducedForOrder => ({
  orderNumber: `SIP-${o.orderId}`, status: "OPEN", customerId: "c1", customerName: "ACME", branchId: null,
  meters: 100, rollCount: 3, specs: [{ itemId: "mitra", colorId: "krem" }], ...o,
});
const openOrder = (id: string, itemId: string, colorId: string | null): OpenOrder => ({
  order: { id, orderNumber: `SIP-${id}`, status: "OPEN", deadline: null, customer: { id: "c1", name: "ACME" }, branch: null },
  lines: [{
    lineId: `${id}-l`, item: { id: itemId, code: "X", name: itemId }, color: colorId ? { id: colorId, code: "C", name: colorId } : null,
    width: null, customerItemName: null, customerColorName: null, requested: 100, shipped: 0, openQty: 100, warehouseAvailable: 0, covered: false,
  }],
});

const ALL = new Set(["a", "b", "c", "d", "e", "x"]);

describe("producedFor — ön-seçim", () => {
  it("§1 yalnız aynı cari + şube uyumlu + açık statü", () => {
    const list = [
      pf({ orderId: "a" }),
      pf({ orderId: "b", customerId: "c2" }),
      pf({ orderId: "c", status: "COMPLETED" }),
      pf({ orderId: "d", branchId: "s2" }),
      pf({ orderId: "e", branchId: "s1" }),
    ];
    // Şubeli sevkiyat: yalnız TAM aynı şube — şubesiz "a" açık sipariş listesinde çıkmaz (§1b).
    expect(preselectIds(list, "c1", "s1")).toEqual(["e"]);
    expect(preselectIds(list, "c1", null)).toEqual(["a", "d", "e"]);
    expect(preselectIds(list, undefined, null)).toEqual([]);
  });

  it("§1b görünmeyen sipariş ön-seçilmez: şubesiz İE siparişi + şubeli sevkiyat; listede dönmeyen", () => {
    // NEGATİF SONDA: eski gevşek şube kuralı (şubesiz sipariş şubeli sevkiyata uyar) "a"yı seçerdi.
    expect(preselectIds([pf({ orderId: "a", branchId: null })], "c1", "s1")).toEqual([]);
    // Listede (300 kesmesi / sunucu süzgeci) dönmeyen sipariş de seçilmez.
    const list = [pf({ orderId: "a" }), pf({ orderId: "b" })];
    expect(preselectIds(list, "c1", null, new Set(["b"]))).toEqual(["b"]);
  });

  it("§2b liste yüklenmeden ön-seçim beklenir; gelince yalnız listedekiler", () => {
    const apply = vi.fn();
    const list = [pf({ orderId: "a" }), pf({ orderId: "b" })];
    const { rerender } = renderHook((p: { returnedIds: Set<string> | undefined }) =>
      useProducedForPreselect({ enabled: true, open: true, list, sackKey: "s", customerId: "c1", branchId: null, returnedIds: p.returnedIds, apply }),
      { initialProps: { returnedIds: undefined as Set<string> | undefined } },
    );
    expect(apply).not.toHaveBeenCalled();
    rerender({ returnedIds: new Set(["b"]) });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenLastCalledWith(["b"]);
  });

  it("§2 bayrak açık: bir kez uygulanır; kaldırılınca geri gelmez; cari değişince yeniden", () => {
    const apply = vi.fn();
    const list = [pf({ orderId: "a" }), pf({ orderId: "x", customerId: "c2" })];
    const { rerender } = renderHook((p: { customerId: string; list: ProducedForOrder[] }) =>
      useProducedForPreselect({ enabled: true, open: true, list: p.list, sackKey: "s1,s2", customerId: p.customerId, branchId: null, returnedIds: ALL, apply }),
      { initialProps: { customerId: "c1", list } },
    );
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenLastCalledWith(["a"]);
    // Aynı anahtar, yeni dizi nesnesi (yeniden çekim) → yeniden uygulanmaz (kullanıcının kaldırdığı geri gelmez).
    rerender({ customerId: "c1", list: [...list] });
    expect(apply).toHaveBeenCalledTimes(1);
    rerender({ customerId: "c2", list });
    expect(apply).toHaveBeenCalledTimes(2);
    expect(apply).toHaveBeenLastCalledWith(["x"]);
  });

  it("§3 bayrak kapalı: ön-seçim yok", () => {
    const apply = vi.fn();
    renderHook(() =>
      useProducedForPreselect({ enabled: false, open: true, list: [pf({ orderId: "a" })], sackKey: "s", customerId: "c1", branchId: null, returnedIds: ALL, apply }),
    );
    expect(apply).not.toHaveBeenCalled();
  });
});

describe("producedFor — uyarılar", () => {
  it("§4 başka müşteri uyarısı yalnız farklı caride", () => {
    const list = [pf({ orderId: "a" }), pf({ orderId: "b", customerId: "c2", customerName: "BAŞKA" })];
    expect(otherCustomerProducedFor(list, "c1").map((p) => p.orderId)).toEqual(["b"]);
    expect(otherCustomerProducedFor(list, undefined)).toEqual([]);
  });

  it("§4b başka müşterinin TAMAMLANMIŞ siparişi uyarı doğurmaz", () => {
    const list = [
      pf({ orderId: "kapali", customerId: "c2", status: "COMPLETED" }),
      pf({ orderId: "acik", customerId: "c2", status: "APPROVED" }),
    ];
    expect(otherCustomerProducedFor(list, "c1").map((p) => p.orderId)).toEqual(["acik"]);
  });

  it("§5 aynı kumaş/renkte başka sipariş seçili, iş emri siparişi değil → uyarı", () => {
    const list = [pf({ orderId: "wo" })];
    const orders = [openOrder("old", "mitra", "krem"), openOrder("wo", "mitra", "krem"), openOrder("bej", "mitra", "bej")];
    const base = { list, customerId: "c1", branchId: null, orders };
    expect(notSelectedWarnings({ ...base, selectedIds: new Set(["old"]) })).toEqual([
      "Bu çuvaldaki toplar SIP-wo için üretildi — o sipariş seçili değil.",
    ]);
    expect(notSelectedWarnings({ ...base, selectedIds: new Set(["old", "wo"]) })).toEqual([]);
    expect(notSelectedWarnings({ ...base, selectedIds: new Set(["bej"]) })).toEqual([]);
    expect(notSelectedWarnings({ ...base, selectedIds: new Set() })).toEqual([]);
    // Başka cari için üretilmiş sipariş bu uyarıya girmez (ayrı, belirgin uyarı var).
    expect(notSelectedWarnings({ ...base, list: [pf({ orderId: "wo", customerId: "c2" })], selectedIds: new Set(["old"]) })).toEqual([]);
  });

  it("§6 alan yoksa her şey boş", () => {
    expect(producedForIds(undefined).size).toBe(0);
    expect(preselectIds(undefined, "c1", null)).toEqual([]);
    expect(otherCustomerProducedFor(undefined, "c1")).toEqual([]);
    expect(notSelectedWarnings({ list: undefined, customerId: "c1", branchId: null, selectedIds: new Set(["x"]), orders: [] })).toEqual([]);
  });
});
