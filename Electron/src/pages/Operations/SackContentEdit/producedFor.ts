import { useEffect, useRef } from "react";
import type { OpenOrder, ProducedForOrder } from "./types";

/**
 * "Bu çuvallar için üretildi" — Sevkiyat Kur'un iş emri siparişi bilgisi (saf).
 *
 * Kaynak: önizleme yanıtının `producedForOrders` alanı (topun iş emri → iş emrinin
 * açık sipariş bağı, sunucuda türetilir). Top↔sipariş bağı DEĞİLDİR; yalnız öneri,
 * sıralama ve uyarı. Eski backend alanı göndermez → her şey boş, ekran bugünkü gibi.
 *
 * Tahsis önceliğini SUNUCU uygular (`shipping.preferWorkOrderOrder`); panel bayrak
 * açıkken yalnız ÖN-SEÇİM yapar. Bayrak kapalıyken ön-seçim YOK: ön-seçim seçili
 * sipariş kümesini, dolayısıyla tahsisi değiştirir — varsayılan bugünkü davranıştır.
 */

const CLOSED = new Set(["COMPLETED", "CANCELLED"]);

/**
 * Sipariş tablosunda GÖRÜNÜR (dolayısıyla operatörce kaldırılabilir) mi: aynı cari,
 * açık statü, şube açık sipariş ucunun süzgeciyle AYNI — sevkiyat şubeliyse sipariş
 * şubesi TAM eşit olmalı (uç `branchId` tam eşleşmeyle süzer; şubesiz sipariş o
 * listede çıkmaz). ⚠️ Sunucunun `assertOrdersBelong` gevşek kuralı (şubesiz sipariş
 * şubeli sevkiyata girer) burada KULLANILMAZ: görünmeyen siparişi ön-seçmek operatörün
 * göremediği ve kaldıramadığı bir seçim doğurur (inceleme 2026-12-03).
 */
function selectable(p: ProducedForOrder, customerId: string, branchId: string | null): boolean {
  if (p.customerId !== customerId) return false;
  if (branchId != null && p.branchId !== branchId) return false;
  return !CLOSED.has(p.status);
}

/** Tabloda üste sabitlenecek + rozet alacak sipariş kimlikleri (cari fark etmez; tablo zaten tek cari). */
export function producedForIds(list: readonly ProducedForOrder[] | undefined): Set<string> {
  return new Set((list ?? []).map((p) => p.orderId));
}

/**
 * Bayrak açıkken ön-seçilecek siparişler. `returnedIds` verilirse yalnız açık sipariş
 * listesinde GERÇEKTEN dönenler (300 kesmesi / sunucu süzgeci) — görünmeyen seçim doğmaz.
 */
export function preselectIds(
  list: readonly ProducedForOrder[] | undefined,
  customerId: string | undefined,
  branchId: string | null,
  returnedIds?: ReadonlySet<string>,
): string[] {
  if (!customerId) return [];
  return (list ?? [])
    .filter((p) => selectable(p, customerId, branchId) && (!returnedIds || returnedIds.has(p.orderId)))
    .map((p) => p.orderId);
}

/**
 * Toplar BAŞKA müşterinin AÇIK siparişi için üretildiyse o siparişler (iptal sunucuda zaten
 * dışarıda). Tamamlanmış sipariş uyarı doğurmaz: o sipariş artık mal beklemiyor, artan topun
 * başka müşteriye gitmesi olağan (görsel tur 2026-12-03: kapanmış İSABELLA siparişi ELİS
 * HOME çuvalında yanıltıcı kırmızı uyarı çıkarıyordu).
 */
export function otherCustomerProducedFor(
  list: readonly ProducedForOrder[] | undefined,
  customerId: string | undefined,
): ProducedForOrder[] {
  if (!customerId) return [];
  return (list ?? []).filter((p) => p.customerId !== customerId && !CLOSED.has(p.status));
}

/** Renk: ikisi de doluysa eşit olmalı, biri boşsa gevşek (sunucu `specMatch` ile aynı; en bakılmaz). */
const specFits = (spec: { itemId: string; colorId: string | null }, l: OpenOrder["lines"][number]) =>
  spec.itemId === l.item.id && (spec.colorId == null || l.color == null || spec.colorId === l.color.id);

/**
 * "Bu çuvaldaki toplar SIP… için üretildi — o sipariş seçili değil." uyarıları.
 * Koşul: iş emri siparişi seçilebilir ama SEÇİLİ DEĞİL ve seçili BAŞKA bir sipariş
 * aynı kumaş/renkte kalem taşıyor (yani metre oraya yazılacak). Engel değildir.
 * Seçili sipariş listede yoksa (arama/300 kesmesi) onun kalemi bilinmez → uyarı üretilmez.
 */
export function notSelectedWarnings(args: {
  list: readonly ProducedForOrder[] | undefined;
  customerId: string;
  branchId: string | null;
  selectedIds: ReadonlySet<string>;
  orders: readonly OpenOrder[];
}): string[] {
  const { list, customerId, branchId, selectedIds, orders } = args;
  const selectedOrders = orders.filter((o) => selectedIds.has(o.order.id));
  if (selectedOrders.length === 0) return [];
  return (list ?? [])
    .filter((p) => selectable(p, customerId, branchId) && !selectedIds.has(p.orderId))
    .filter((p) =>
      selectedOrders.some((o) => o.order.id !== p.orderId && o.lines.some((l) => p.specs.some((s) => specFits(s, l)))),
    )
    .map((p) => `Bu çuvaldaki toplar ${p.orderNumber} için üretildi — o sipariş seçili değil.`);
}

/**
 * Bayrak açıkken ön-seçimi BİR KEZ uygular (anahtar başına: çuval kümesi + cari + şube).
 * Kullanıcı kaldırırsa geri gelmez; cari/şube değişirse yeni cari için bir kez daha.
 */
export function useProducedForPreselect(args: {
  enabled: boolean;
  open: boolean;
  list: readonly ProducedForOrder[] | undefined;
  sackKey: string;
  customerId: string | undefined;
  branchId: string | null;
  /**
   * Açık sipariş listesinde dönen kimlikler; `undefined` = liste henüz yüklenmedi →
   * ön-seçim BEKLER (listeyi görmeden seçmek görünmez seçim doğurabilir).
   */
  returnedIds: ReadonlySet<string> | undefined;
  apply: (ids: string[]) => void;
}): void {
  const { enabled, open, list, sackKey, customerId, branchId, returnedIds, apply } = args;
  const applied = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      applied.current = null;
      return;
    }
    if (!enabled || !list || !customerId || !returnedIds) return;
    const key = `${sackKey}|${customerId}|${branchId ?? ""}`;
    if (applied.current === key) return;
    applied.current = key;
    const ids = preselectIds(list, customerId, branchId, returnedIds);
    if (ids.length > 0) apply(ids);
    // `apply` kararlı olmayabilir; anahtar değişmedikçe yeniden uygulanmaz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, open, list, sackKey, customerId, branchId, returnedIds]);
}
