import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";

/**
 * LİSTE ALTI TOPLAMI — filtrelenen listenin metrikleri (2026-12-04 kullanıcı isteği:
 * "data tablo varsa ve filtre deniyorsa onun metriklerini göstermemiz lazım").
 *
 * ⚠️ Sayılar SUNUCUDAN gelir (ilk sayfanın `summary` alanı, listeyle AYNI where).
 * Yüklü satırları istemcide toplamak YASAK: cursor'lu listede yalnız ilk sayfa
 * yüklüdür ve toplam kaydırdıkça değişen, defterle uyuşmayan bir sayı olurdu.
 * `summary` yoksa (eski backend) bileşen hiç çizilmez — yanlış sayı yerine boşluk.
 */
export interface ListSummaryItem {
  key: string;
  /** Sayıdan ÖNCE yazılan kısa ad ("Hedef"). Boşsa yalnız sayı + birim. */
  label?: string;
  value: number;
  /** Sayıdan SONRA yazılan birim ("m", "top", "iş emri"). */
  unit?: string;
  /** Dikkat isteyen sayı (ör. tartılmamış çuval > 0) — renkli basılır. */
  warn?: boolean;
  /**
   * Önceki öğenin DEVAMI (aynı nesnenin ikinci ölçüsü: "Çıkan 1960 m · 52 top").
   * Araya " · " girer ve boşluk daralır — çiftler okunurken karışmasın.
   */
  cont?: boolean;
}

// Liste ve şeritlerle AYNI biçim: gruplama YOK (tr-TR "." binlik ayracı metrede
// ondalık sanılıyor — OrdersStats/RollsStats emsali), en çok 1 ondalık.
const NUM = new Intl.NumberFormat("tr-TR", { useGrouping: false, maximumFractionDigits: 1 });

export function formatSummaryNumber(n: number): string {
  return NUM.format(n);
}

interface Props {
  items: ListSummaryItem[];
  /** ⓘ balonundaki açıklama — sayıların anlamı (ne sayılır, ne sayılmaz). */
  hint?: string;
  className?: string;
}

export function ListSummaryBar({ items, hint, className }: Props) {
  // Hepsi sıfırsa şerit bilgi taşımaz (liste zaten "kayıt yok" der) — çizilmez.
  if (items.length === 0 || items.every((it) => it.value === 0)) return null;
  return (
    <div
      role="status"
      aria-label="Filtreye göre toplam"
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground",
        className,
      )}
    >
      <span className="font-medium">Filtreye göre toplam:</span>
      {items.map((it) => (
        <span key={it.key} data-testid={`list-summary-${it.key}`} className={cn("whitespace-nowrap", it.cont && "-ml-2.5")}>
          {it.cont && <span aria-hidden="true">· </span>}
          {it.label ? `${it.label} ` : ""}
          <strong className={cn("font-semibold tabular-nums text-foreground", it.warn && "text-amber-600 dark:text-amber-400")}>
            {formatSummaryNumber(it.value)}
          </strong>
          {it.unit ? ` ${it.unit}` : ""}
        </span>
      ))}
      {hint && <InfoHint text={hint} />}
    </div>
  );
}
