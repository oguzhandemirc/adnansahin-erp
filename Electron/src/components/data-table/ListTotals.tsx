// Liste alt şeridindeki "filtre toplamı" — tek satır, sade: "12 sevkiyat · 3400,5 m · 120 kg".
// Toplamı sayfa HESAPLAMAZ: her ekran kendi tam-küme kaynağından (sunucu özeti ya da
// istemcide TAM gelen liste) parçaları verir; bu bileşen yalnız basar. Sayı biçimi
// programın tek kuralıdır (`formatNumber`: binlik ayırıcı yok, ondalık virgül).
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface TotalPart {
  /** Sayı; `null` → parça hiç basılmaz (ör. tartısız kümede kg). */
  value: number | null | undefined;
  /** Birim/ad: "sevkiyat", "top", "m", "kg". */
  unit: string;
  /** Ondalık hane (varsayılan 0). */
  digits?: number;
}

/** Parçaların düz metni — testler ve `title` için tek biçim. */
export function totalsText(parts: TotalPart[]): string {
  return parts
    .filter((p) => p.value != null && Number.isFinite(p.value))
    .map((p) => `${formatNumber(p.value as number, p.digits ?? 0)} ${p.unit}`)
    .join(" · ");
}

/** `/rolls/stats` cevabından "N top · X m" parçaları (Envanter özetiyle aynı kaynak). */
export function rollStatsParts(s: { totalCount: number; totalQty: number } | undefined): TotalPart[] {
  if (!s) return [];
  return [
    { value: s.totalCount, unit: "top" },
    { value: s.totalQty, unit: "m", digits: 1 },
  ];
}

interface Props {
  parts: TotalPart[];
  /** Önek; varsayılan "Toplam". Seçimde "Seçili" gibi. */
  label?: string;
  /** Fareyle açılan açıklama (ör. "brüt — iade düşülmemiştir"). */
  title?: string;
  className?: string;
}

export function ListTotals({ parts, label = "Toplam", title, className }: Props) {
  const shown = parts.filter((p) => p.value != null && Number.isFinite(p.value));
  if (shown.length === 0) return null;
  return (
    <span
      data-testid="list-totals"
      title={title}
      className={cn("inline-flex flex-wrap items-baseline gap-x-1.5 text-xs text-muted-foreground", className)}
    >
      <span>{label}:</span>
      {shown.map((p, i) => (
        <span key={p.unit} className="whitespace-nowrap">
          {i > 0 ? <span aria-hidden className="mr-1.5">·</span> : null}
          <span className="font-semibold tabular-nums text-foreground">{formatNumber(p.value as number, p.digits ?? 0)}</span>{" "}
          {p.unit}
        </span>
      ))}
    </span>
  );
}
