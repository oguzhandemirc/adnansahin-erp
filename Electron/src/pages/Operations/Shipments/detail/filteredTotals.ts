import type { ShipmentDetailRoll, ShipmentDetailSack } from "../types";

/** Toplama girdisi — `useShipmentDetailFilter.filteredSacks` satırının yapısı. */
export interface TotalsEntry {
  /** `rolls` yalnız kısmi eşleşmeyi saymak için (uzunluğu) okunur. */
  sack: Pick<ShipmentDetailSack, "id" | "weightKg"> & { rolls: readonly unknown[] };
  rolls: Pick<ShipmentDetailRoll, "currentQty" | "returned">[];
}

export interface SackTotals {
  sackCount: number;
  rollCount: number;
  /** BRÜT metre: iade alınan top da sevk anındaki metrajıyla dahildir (çuval içeriği brüttür). */
  meters: number;
  /** Listede kalan çuvalların TAM tartısı (kg topa bölünmez; çuval başına tek tartı). */
  kg: number;
  /** Tartısız çuval adedi — kg toplamına girmez, ayrıca söylenir. */
  untaredSacks: number;
  /** Topların yalnız bir kısmı filtreye uyan çuval adedi — kg'ı bu çuvalların tamamını içerir. */
  partialSacks: number;
  /** Listede kalan toplardan sonradan iade alınanlar (brütün İÇİNDE). */
  returnedCount: number;
  returnedMeters: number;
}

/**
 * Sevkiyat detayında GÖRÜNEN çuval/top kümesinin toplamı. Detay ucu sevkiyatın bütün
 * çuval ve toplarını tek yanıtta verir (sayfalı değil), filtre istemcide süzer; bu yüzden
 * toplam da aynı süzülmüş kümeden, burada tek yerde hesaplanır. Filtre yokken sonuç
 * `summary` (rollCount · totalMeters · sackCount · totalKg) ile aynı sayılardır.
 */
export function summarizeSacks(entries: readonly TotalsEntry[]): SackTotals {
  const t: SackTotals = {
    sackCount: 0,
    rollCount: 0,
    meters: 0,
    kg: 0,
    untaredSacks: 0,
    partialSacks: 0,
    returnedCount: 0,
    returnedMeters: 0,
  };
  for (const { sack, rolls } of entries) {
    t.sackCount += 1;
    if (sack.weightKg == null) t.untaredSacks += 1;
    else t.kg += Number(sack.weightKg);
    if (rolls.length < sack.rolls.length) t.partialSacks += 1;
    for (const r of rolls) {
      const qty = Number(r.currentQty) || 0;
      t.rollCount += 1;
      t.meters += qty;
      if (r.returned) {
        t.returnedCount += 1;
        t.returnedMeters += qty;
      }
    }
  }
  // Kayan nokta artığını temizle (0,1 + 0,2 → 0,30000000000000004).
  t.meters = Math.round(t.meters * 1000) / 1000;
  t.kg = Math.round(t.kg * 1000) / 1000;
  t.returnedMeters = Math.round(t.returnedMeters * 1000) / 1000;
  return t;
}
