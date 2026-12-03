import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Yan panel künye tablosu (sipariş + iş emri, 2026-12-03 sadeleştirme): iki sütun —
 * sol etiket, sağ değer. Bantlar (kimlik → miktar → durum/tarih) arasında TEK ince
 * ayraç; bant başlığı yok.
 */
export function KunyeRow({ label, children, testId }: { label: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className="contents" data-testid={testId}>
      <dt className="bg-muted/40 px-3 py-1.5 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 px-3 py-1.5 text-sm">{children}</dd>
    </div>
  );
}

/** Künye bandı — bantlar arasında tek ince ayraç (başlık yok). */
export function KunyeBand({ children, first }: { children: ReactNode; first?: boolean }) {
  return <dl className={cn("grid grid-cols-[8.5rem_minmax(0,1fr)]", !first && "border-t")}>{children}</dl>;
}
