import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, workOrderStatusTones } from "@/components/operations/StatusBadge";
import { DeadlineBadge } from "@/components/operations/DeadlineBadge";
import { SortableHeader } from "@/components/data-table/SortableHeader";
import { workOrderStatusLabels, workOrderTypeLabels } from "@/types/enums";
import { safeFormat } from "@/lib/format";
import type { WorkOrder } from "./types";
import { customerCellView } from "./customer-cell";
import { OrderedCell, orderedExportText } from "./OrderedCell";
import { WO_ALLOCATION_TITLE, woAllocationParts } from "./order-allocation";
import { ALLOCATION_FILL_CLASS } from "@/lib/allocation-fill";
import { cn } from "@/lib/utils";

/** "Paylaştırılan" sütunu kimliği — 2026-11-29'dan beri varsayılan AÇIK (1.3.23'te kapalı doğmuştu). */
export const ALLOCATION_COLUMN_ID = "allocation";
/** Varsayılanı kapalıdan açığa çevrilen sütunlar — eski saklı `false` yok sayılır (`lib/table-visibility`). */
export const WO_LEGACY_HIDDEN_COLUMNS: readonly string[] = [ALLOCATION_COLUMN_ID];

// İlerleme = üretimden ÇIKAN ÷ üretime GİREN (detay sağlık şeridiyle birebir aynı).
// Hedef metraj %99 girilmediğinden hedef-bazlı oran kullanılmaz. Tamamlanan-adım
// sayımı da ÇOKLU-DALDA yanıltıcıydı (adımlar yeniden açıldığı için hep ACTIVE → 0/N);
// çıkan/giren gerçek "ne kadar bitti"yi verir.
function progressOf(wo: WorkOrder): { input: number; output: number; pct: number; hasFlow: boolean } {
  const input = wo.inputMeters ?? 0;
  const output = wo.producedMeters ?? 0;
  const hasFlow = input > 0;
  const pct = hasFlow ? Math.min(100, Math.round((output / input) * 100)) : 0;
  return { input, output, pct, hasFlow };
}

const fmtM = (n: number) => n.toLocaleString("tr-TR", { useGrouping: false, maximumFractionDigits: 0 });

/** "İlerleme" hücresinin baloncuğu — parantezdeki iki sayının ne olduğu. */
export function progressTitle(p: { input: number; output: number }): string {
  return `Çıkan ${fmtM(p.output)} m / giren ${fmtM(p.input)} m`;
}

export const workOrderColumns: ColumnDef<WorkOrder>[] = [
  {
    accessorKey: "workOrderNumber",
    header: "İş Emri No",
    cell: ({ row }) => <span className="whitespace-nowrap font-mono text-sm">{row.original.workOrderNumber}</span>,
  },
  {
    id: "batches",
    header: "Parti",
    meta: { label: "Parti", description: "İş emrine giren top gruplarının numaraları. Örnek: P-102 +2 = üç parti var, ilki P-102." },
    cell: ({ row }) => {
      const shown = row.original.batches ?? [];
      if (shown.length === 0) return <span className="text-muted-foreground">—</span>;
      const total = row.original._count?.batches ?? shown.length;
      const extra = total - shown.length;
      return (
        <div className="flex items-center gap-1">
          {shown.map((b) => (
            <span key={b.id} className="whitespace-nowrap font-mono text-sm">
              {b.batchNumber}
            </span>
          ))}
          {extra > 0 && (
            // Farklı ton bilinçli: "+2" bir parti NUMARASI değil, sayaçtır —
            // aynı renkte olsaydı dördüncü bir numara gibi okunurdu.
            <Badge
              variant="muted"
              className="border-amber-500/40 bg-amber-500/10 px-1 text-xs font-semibold text-amber-700 dark:text-amber-300"
              title={`Toplam ${total} parti`}
            >
              +{extra}
            </Badge>
          )}
        </div>
      );
    },
  },
  {
    accessorKey: "type",
    header: "Tip",
    meta: { label: "Tip", description: "İş emrinin bir siparişe mi, stoğa mı üretildiği. Örnek: \"Siparişe Özel\" = en az bir siparişe bağlı." },
    cell: ({ row }) => (
      <Badge variant="muted" className="whitespace-nowrap text-xs">
        {workOrderTypeLabels[row.original.type] ?? row.original.type}
      </Badge>
    ),
  },
  {
    id: "product",
    header: "Kumaş / Renk",
    cell: ({ row }) => {
      const wo = row.original;
      if (!wo.targetItem && !wo.targetColor)
        return <span className="text-muted-foreground">—</span>;
      return (
        <div className="flex items-center gap-1.5 text-sm">
          <span className="max-w-[10rem] truncate font-medium" title={wo.targetItem?.name}>
            {wo.targetItem?.name ?? "—"}
          </span>
          {wo.targetColor && (
            <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
              <span
                className="h-2.5 w-2.5 rounded-full border"
                style={{ background: wo.targetColor.hex ?? "#fff" }}
              />
              {wo.targetColor.name}
            </span>
          )}
        </div>
      );
    },
  },
  {
    // MÜŞTERİ (kullanıcı isteği 2026-09-15): bağlı siparişlerin distinct müşterileri — 0 "—",
    // 1 ad, 2+ ilk ad + "+N" (tooltip hepsi). Bağsız (stok) iş emri boş. Tıklama satır detayına gider.
    id: "customer",
    header: "Müşteri",
    meta: { label: "Müşteri", exportValue: (wo: WorkOrder) => customerCellView(wo).all, description: "Bu iş emrinin bağlı olduğu siparişlerin müşterileri. Örnek: \"Ahmet Tekstil +1\" = iki müşteri var." },
    cell: ({ row }) => {
      const v = customerCellView(row.original);
      if (v.first === null) return <span className="text-muted-foreground">—</span>;
      return (
        <div className="flex items-center gap-1" title={v.all}>
          <span className="max-w-[10rem] truncate text-sm font-medium">{v.first}</span>
          {v.extra > 0 && (
            // Parti kolonuyla aynı sayaç tonu: "+2" bir müşteri adı değil, sayaçtır.
            <Badge
              variant="muted"
              className="border-amber-500/40 bg-amber-500/10 px-1 text-xs font-semibold text-amber-700 dark:text-amber-300"
            >
              +{v.extra}
            </Badge>
          )}
        </div>
      );
    },
  },
  {
    id: "fasonFirms",
    header: "Fason",
    meta: { label: "Fason", description: "Bu iş emrinin malının gittiği dış firmalar. Örnek: koyu rozet = mal şu an o firmada, açık rozet = daha önce gitmişti." },
    cell: ({ row }) => {
      const firms = row.original.fasonFirms ?? [];
      if (firms.length === 0) return <span className="text-muted-foreground">—</span>;
      return (
        <div className="flex items-center gap-1">
          {firms.map((f) => (
            // "Şu an orada" ile "gitmişti" AYNI renkte olsaydı planlamacı malın
            // hâlâ dışarıda olup olmadığını ayırt edemezdi.
            <Badge
              key={f.name}
              variant={f.current ? "secondary" : "muted"}
              className="max-w-[9rem] truncate whitespace-nowrap text-xs"
              title={f.current ? `${f.name} — mal şu an burada` : `${f.name} — işi yapmıştı`}
            >
              {f.name}
            </Badge>
          ))}
        </div>
      );
    },
  },
  {
    id: "progress",
    header: "İlerleme",
    meta: { label: "İlerleme", description: "Üretimden çıkan metrenin üretime giren metreye oranı. Örnek: %60 (600 / 1000 m) = giren 1000 metrenin 600 metresi çıktı." },
    cell: ({ row }) => {
      const p = progressOf(row.original);
      return (
        <div className="flex items-center gap-2 whitespace-nowrap">
          <div className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-foreground/60 transition-all" style={{ width: `${p.pct}%` }} />
          </div>
          {p.hasFlow ? (
            <span className="text-sm tabular-nums" title={progressTitle(p)}>
              <span className="font-medium">%{p.pct}</span>
              <span className="ml-1 text-muted-foreground">
                ({fmtM(p.output)} / {fmtM(p.input)} m)
              </span>
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </div>
      );
    },
  },
  {
    id: "ordered",
    header: "Sipariş",
    // 2026-12-04 (kullanıcı kararı): "gönderilen / istenen m" tek satır, kalan baloncukta; eski
    // gösterimde büyük sayı AÇIK'tı ve "gönderilen" sanılıyordu. KG metreye katılmaz.
    // Stok üretiminde (siparişe bağlı değil) değer yok → "—". Sıralama/süzme yok.
    meta: { label: "Sipariş", exportValue: orderedExportText, description: "Bağlı siparişlere gönderilen metre / istenen metre; üstüne gelince kalan görünür. Örnek: 2159 / 3000 m = 3000 metre istendi, 2159 metresi gönderildi." },
    cell: ({ row }) => <OrderedCell wo={row.original} />,
  },
  {
    // Siparişlere paylaştırılan / iş emri metresi (tavan) — detaydaki özetle aynı, sunucudan.
    // Varsayılan AÇIK (2026-11-29), sıralama/süzme yok. Çok bağ + metre yok → sönük "paylaştırılmadı".
    id: ALLOCATION_COLUMN_ID,
    header: "Paylaştırılan",
    enableSorting: false,
    meta: { label: "Paylaştırılan", exportValue: (wo: WorkOrder) => woAllocationParts(wo)?.text ?? "—", description: "Bu iş emrindeki kumaşın kaç metresi bağlı siparişe ayrıldı. Örnek: 351 / 351 = 351 metrenin tamamı ayrıldı." },
    cell: ({ row }) => {
      const p = woAllocationParts(row.original);
      if (!p) return <span className="text-muted-foreground">—</span>;
      return (
        <span className={cn("whitespace-nowrap tabular-nums text-sm", ALLOCATION_FILL_CLASS[p.fill])} title={WO_ALLOCATION_TITLE}>
          {p.text}
        </span>
      );
    },
  },
  {
    accessorKey: "targetQuantity",
    header: () => <SortableHeader field="targetQuantity" label="Hedef" />,
    meta: { label: "Hedef", description: "Bu iş emrinde üretilmesi planlanan metre. Örnek: 1000 m = 1000 metre üretilmesi hedeflendi." },
    cell: ({ row }) =>
      row.original.targetQuantity != null ? (
        <span className="tabular-nums text-sm">
          {row.original.targetQuantity.toLocaleString("tr-TR", { useGrouping: false })} m
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    accessorKey: "plannedEndDate",
    header: () => <SortableHeader field="plannedEndDate" label="Termin" />,
    meta: { label: "Termin", description: "İş emrinin bitmesi planlanan gün. Örnek: 05.12.2026 geçtiyse ve iş emri bitmediyse kırmızı görünür." },
    cell: ({ row }) => <DeadlineBadge deadline={row.original.plannedEndDate} stacked />,
  },
  {
    accessorKey: "createdAt",
    header: () => <SortableHeader field="createdAt" label="Oluşturma" />,
    meta: { label: "Oluşturma" },
    cell: ({ row }) => <span className="whitespace-nowrap text-sm">{safeFormat(row.original.createdAt, "dd.MM.yyyy")}</span>,
  },
  {
    accessorKey: "status",
    header: "Durum",
    meta: { label: "Durum", description: "İş emrinin şu anki durumu; yanındaki sarı rozet malın şu an bulunduğu fason firmadır. Örnek: \"Devam Ediyor\" = en az bir adım başladı." },
    cell: ({ row }) => {
      const fason = row.original.currentFasonStations ?? [];
      return (
        // Yan yana (2. satıra taşıp satır yüksekliğini bozmasın); amber rozet + tooltip
        // zaten "fasonda" olduğunu belli ediyor → "Fasonda:" öneki gereksiz.
        <div className="flex items-center gap-1.5">
          <StatusBadge
            status={row.original.status}
            labels={workOrderStatusLabels}
            tones={workOrderStatusTones}
            className="whitespace-nowrap"
          />
          {fason.length > 0 && (
            <Badge
              variant="outline"
              className="whitespace-nowrap border-amber-500/40 text-xs text-amber-700 dark:text-amber-400"
              title="Şu an mal bu fason istasyon(lar)ında"
            >
              {fason.join(", ")}
            </Badge>
          )}
        </div>
      );
    },
  },
];
