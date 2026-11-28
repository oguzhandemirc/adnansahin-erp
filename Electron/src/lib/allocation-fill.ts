/**
 * Liste "Bağlanan / Paylaştırılan" hücrelerinin doluluk durumu — saf kural.
 *
 * İki sayı da SUNUCUDAN gelir (backend `order-link-allocation.helper`); istemci toplamaz,
 * yalnız iki sayıyı karşılaştırıp hafif bir ton seçer:
 *   • `empty`   — hiç bağlanmamış (0)            → soluk
 *   • `partial` — bir kısmı                       → düz
 *   • `full`    — tamamı (yarım santim tolerans)  → yeşil
 *   • `over`    — tamamı aşıldı                   → amber
 *   • `open`    — tavan/toplam yok (null)         → düz
 */
export type AllocationFill = "empty" | "partial" | "full" | "over" | "open";

/** Metre karşılaştırmasında kesir gürültüsü (Decimal(12,3) → Number). */
const EPS = 0.0005;

export function allocationFill(allocated: number, total: number | null): AllocationFill {
  if (total == null || !(total > 0)) return allocated > EPS ? "open" : "empty";
  if (allocated <= EPS) return "empty";
  if (allocated > total + EPS) return "over";
  if (allocated >= total - EPS) return "full";
  return "partial";
}

export const ALLOCATION_FILL_CLASS: Record<AllocationFill, string> = {
  empty: "text-muted-foreground",
  partial: "",
  open: "",
  full: "text-success",
  over: "text-warning",
};
