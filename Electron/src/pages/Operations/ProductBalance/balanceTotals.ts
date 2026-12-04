// Kumaş Dengesi alt toplam satırı — EKRANDA GÖRÜNEN (filtrelenmiş) grupların toplamı.
// Liste tek istekte TAM gelir (cursor yok), süzme istemcide → toplamak doğru kümeyi verir.
import type { BalanceGroup } from "./types";

export interface BalanceTotals {
  groupCount: number;
  talep: number;
  depo: number;
  uretimde: number;
  uretilecek: number;
}

/**
 * Talep · Depo · Üretimde · Üretilecek en düzeyinde EKLENEBİLİR miktarlardır ve grup
 * başlığı zaten en satırlarının toplamıdır → grup başına BİR kez toplanır (spec'ler
 * ayrıca toplanırsa her en iki kez sayılırdı).
 *
 * ⚠️ HAM (ve yarı mamul, ham açığı) BİLEREK YOK: ham havuzu en'lere bölünmez ve renksiz
 * ham "boyanacak" diye aynı kumaşın HER renk grubuna joker sayılır (backend
 * `production-balance.service`). Grupların ham'ını toplamak aynı topu renk sayısı kadar
 * sayardı; doğru tekil toplam ekrandaki veriden çıkarılamaz.
 */
export function balanceTotals(groups: BalanceGroup[]): BalanceTotals {
  const t: BalanceTotals = { groupCount: groups.length, talep: 0, depo: 0, uretimde: 0, uretilecek: 0 };
  for (const g of groups) {
    t.talep += g.talep;
    t.depo += g.depo;
    t.uretimde += g.uretimde;
    t.uretilecek += g.uretilecek;
  }
  return t;
}
