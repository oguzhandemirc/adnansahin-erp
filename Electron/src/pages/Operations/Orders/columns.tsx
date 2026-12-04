import type { ColumnDef } from "@tanstack/react-table";
import { AlertTriangle } from "lucide-react";
import { safeFormat } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/operations/StatusBadge";
import { DeadlineBadge } from "@/components/operations/DeadlineBadge";
import { SortableHeader } from "@/components/data-table/SortableHeader";
import { useOpenTarget } from "@/components/layout/tabs/use-tab-target";
import {
  collectLinkedWorkOrders,
  deriveWoRollup,
  deriveLineCoverage,
  woRollupLabels,
  woRollupTones,
} from "./work-order-rollup";
import { deriveDeadlineRisk } from "./deadline-risk";
import { neredeExportText } from "./order-nerede";
import { NeredeCell, SevkCell } from "./OrderNeredeCells";
import {
  dayText,
  distinctLineLabels,
  lineLabelsText,
  orderAllocationParts,
  orderAllocationText,
  orderMetreParts,
  orderMetreText,
  orderSevkText,
  ORDER_ALLOCATION_TITLE,
  totalAmountText,
} from "./order-cell-text";
import { ALLOCATION_FILL_CLASS } from "@/lib/allocation-fill";
import type { Order, OrderLine } from "./types";

function LineLabelsCell({
  lines,
  kind,
}: {
  lines: OrderLine[] | undefined;
  kind: "item" | "color";
}) {
  const labels = distinctLineLabels(lines, kind);
  if (labels.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  // İlk 3 etiketi virgülle ayrılmış göster; fazlası varsa "…" işareti koy.
  // Satıra tıklayınca yan panel (OrderDetailSheet) tüm kalemleri açar.
  const LIMIT = 3;
  const shown = labels.slice(0, LIMIT);
  const hasMore = labels.length > LIMIT;
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
      {shown.map((it, i) => (
        <span key={it.key} className="inline-flex items-center gap-1 text-xs">
          {kind === "color" && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full border"
              style={{ backgroundColor: it.hex ?? "transparent" }}
            />
          )}
          <span className="truncate">
            {it.label}
            {i < shown.length - 1 ? "," : ""}
          </span>
        </span>
      ))}
      {hasMore && (
        <span
          className="text-muted-foreground text-xs font-semibold"
          title="Daha fazla kalem — detay için satıra tıklayın"
        >
          …
        </span>
      )}
    </div>
  );
}

/** Dışa aktarma metni: yalnız rollup etiketi — NONE ise "—". Sayı Excel'de ayrı
 *  "İE sayısı" sütunundadır (metne gömülü sayı süzülemez/toplanamaz). */
function rollupExportText(order: Order): string {
  const { state } = deriveWoRollup(order.lines);
  return state === "NONE" ? "—" : woRollupLabels[state];
}

/**
 * "Üretim" (iş emri) rollup hücresi (named — rules-of-hooks: useOpenTarget hook'u).
 * Tek aktif WO'da rozet tıklanabilir (İE detayını açar); birden çok WO'da pasif
 * rozet + sayaç, navigasyon detay panelindeki listeden yapılır.
 */
function WorkOrderRollupCell({ order }: { order: Order }) {
  const openTarget = useOpenTarget();
  const rollup = deriveWoRollup(order.lines);
  if (rollup.state === "NONE") {
    return <span className="text-muted-foreground">—</span>;
  }
  // SUPERSEDED rollup'a girmez → tek aktif WO tıklanabilir hedeftir.
  const active = collectLinkedWorkOrders(order.lines).filter((w) => w.status !== "SUPERSEDED");
  const single = active.length === 1 ? active[0] : null;
  const badge = <StatusBadge status={rollup.state} labels={woRollupLabels} tones={woRollupTones} />;
  // "2/3 kalem" — rozetin tek başına söyleyemediği şey (madde 15). Tüm kalemler
  // bağlıysa oran YAZILMAZ: her satırda "3/3" görmek gürültüdür, eksik olan
  // durum görünmez kalırdı.
  const coverage = deriveLineCoverage(order.lines);
  const partial = coverage.total > 0 && coverage.linked < coverage.total;

  return (
    <div className="flex items-center gap-1">
      {single ? (
        // stopPropagation ŞART: satır onRowClick sheet açmasın. Yalnız sol/orta
        // tık dinlenir (onClick + onAuxClick); onContextMenu bağlanmaz → satır
        // sağ-tık context menüsü çalışmaya devam eder.
        <button
          type="button"
          className="cursor-pointer"
          title="Sol tık: bu sekmede · Shift/Ctrl+tık: yeni sekmede"
          onClick={(e) => {
            e.stopPropagation();
            openTarget(`/operations/work-orders/${single.id}`, e);
          }}
          onAuxClick={(e) => {
            if (e.button !== 1) return;
            e.stopPropagation();
            e.preventDefault();
            openTarget(`/operations/work-orders/${single.id}`, e);
          }}
        >
          {badge}
        </button>
      ) : (
        badge
      )}
      {/* Yalın "2" neyin sayısı olduğunu söylemiyordu (2026-12-04): kısaltma + baloncuk. */}
      {rollup.activeCount > 1 && (
        <Badge variant="muted" className="whitespace-nowrap" title={`${rollup.activeCount} iş emri`}>
          {rollup.activeCount} İE
        </Badge>
      )}
      {partial && (
        <Badge
          variant="outline"
          className="border-amber-500/40 text-xs text-amber-700 dark:text-amber-400"
          title={`${coverage.total} kalemin ${coverage.linked} tanesi bir iş emrine bağlı`}
        >
          {coverage.linked}/{coverage.total} kalem
        </Badge>
      )}
    </div>
  );
}

/** "Gönderilen" (eski adı "Metre") hücresi — Excel ile aynı parçalar (`orderMetreParts`); yüzde soluk. */
function MetreCell({ order }: { order: Order }) {
  const p = orderMetreParts(order);
  if (!p) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <span className="whitespace-nowrap tabular-nums text-xs">
      {p.qty} <span className="text-muted-foreground">({p.pct})</span>
    </span>
  );
}

/** "İş emrine bağlanan" sütunu kimliği — 2026-11-29'dan beri varsayılan AÇIK (1.3.23'te kapalı doğmuştu). */
export const ALLOCATED_COLUMN_ID = "allocated";
/** Sipariş listesinin varsayılan görünürlüğü (kullanıcı tercihi bunun üstüne yazar). */
/** Varsayılan görünürlük: hepsi açık (kullanıcı kararı 2026-11-29). */
export const ORDER_DEFAULT_VISIBILITY = {} as const;
/** Varsayılanı kapalıdan açığa çevrilen sütunlar — eski saklı `false` yok sayılır (`lib/table-visibility`). */
export const ORDER_LEGACY_HIDDEN_COLUMNS: readonly string[] = [ALLOCATED_COLUMN_ID];

/** "İş emrine bağlanan" hücresi — "120 / 500"; tamamı yeşil, aşım amber; ölçülemiyorsa "—". */
export function AllocationCell({ order }: { order: Order }) {
  const p = orderAllocationParts(order);
  if (!p) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <span className={cn("whitespace-nowrap tabular-nums text-xs", ALLOCATION_FILL_CLASS[p.fill])} title={ORDER_ALLOCATION_TITLE}>
      {p.text}
    </span>
  );
}

/**
 * Termin hücresi — DeadlineBadge'in soluna koşullu risk üçgeni. DeadlineBadge'e
 * dokunulmaz (WorkOrders ile paylaşılan saf tarih bileşeni); risk sinyali
 * termin + üretim durumu birleşimidir, burada türetilir.
 */
function DeadlineCell({ order }: { order: Order }) {
  const risk = deriveDeadlineRisk(order);
  return (
    <div className="flex items-center gap-1.5">
      {risk && (
        <span title={risk.label} className="inline-flex shrink-0">
          <AlertTriangle
            className={cn(
              "h-3.5 w-3.5",
              risk.overdue ? "text-destructive" : "text-warning",
            )}
          />
        </span>
      )}
      <DeadlineBadge deadline={order.deadline} />
    </div>
  );
}

/**
 * ⚠️ İŞ EMRİ KOLONU ÜRETİM MODÜLÜ KAPALIYKEN DÜŞER (`productionEnabled`,
 * varsayılan AÇIK — `financeEnabled` ile İLGİSİ YOK): alım-satım
 * firması üretim yapmıyor, o kolon her satırda "İş emri yok" basıyor ve
 * ekranın en geniş kolonlarından birini hiçbir bilgi taşımadan işgal ediyordu.
 * Fabrikada BİREBİR bugünkü (bekçi: orders-regime.test.ts).
 */
export function buildOrderColumns(pricingEnabled: boolean, productionEnabled = true): ColumnDef<Order>[] {
  return [
    // "Nerede?" de üretimle düşer: üretimsiz firmada her açık sipariş "İş emri açılmadı" derdi.
    ...(productionEnabled
      ? orderColumns
      : orderColumns.filter((c) => c.id !== "workOrder" && c.id !== "nerede")),
    ...(pricingEnabled
      ? [
          {
            id: "totalAmount",
            header: "Tutar",
            meta: { label: "Tutar", exportValue: (o: Order) => totalAmountText(o) ?? "" },
            cell: ({ row }) => {
              const text = totalAmountText(row.original);
              if (!text) {
                return <span className="text-muted-foreground text-xs">—</span>;
              }
              return <span className="tabular-nums text-xs">{text}</span>;
            },
          } as ColumnDef<Order>,
        ]
      : []),
  ];
}

export const orderColumns: ColumnDef<Order>[] = [
  {
    accessorKey: "orderNumber",
    header: "Sipariş No",
    cell: ({ row }) => <span className="whitespace-nowrap font-mono text-sm">{row.original.orderNumber}</span>,
  },
  {
    id: "customer",
    header: () => <SortableHeader field="customer" label="Müşteri" />,
    meta: { label: "Müşteri" },
    cell: ({ row }) =>
      row.original.customer?.name ?? <span className="text-muted-foreground">—</span>,
  },
  {
    id: "branch",
    header: () => <SortableHeader field="branch" label="Şube" />,
    meta: { label: "Şube" },
    cell: ({ row }) =>
      row.original.branch?.name ?? <span className="text-muted-foreground">—</span>,
  },
  {
    id: "items",
    header: "Kumaş",
    meta: { label: "Kumaş", exportValue: (o: Order) => lineLabelsText(o.lines, "item") },
    cell: ({ row }) => <LineLabelsCell lines={row.original.lines} kind="item" />,
  },
  {
    id: "colors",
    header: "Renk",
    meta: { label: "Renk", exportValue: (o: Order) => lineLabelsText(o.lines, "color") },
    cell: ({ row }) => <LineLabelsCell lines={row.original.lines} kind="color" />,
  },
  {
    accessorKey: "orderDate",
    header: () => <SortableHeader field="orderDate" label="Sipariş Tarihi" />,
    meta: { label: "Sipariş Tarihi", exportValue: (o: Order) => dayText(o.orderDate) },
    cell: ({ row }) => safeFormat(row.original.orderDate, "dd.MM.yyyy"),
  },
  {
    accessorKey: "deadline",
    header: () => <SortableHeader field="deadline" label="Termin" />,
    meta: { label: "Termin", exportValue: (o: Order) => dayText(o.deadline), description: "Müşteriye söz verilen teslim günü. Örnek: 05.12.2026 geçtiyse ve sipariş bitmediyse kırmızı görünür." },
    cell: ({ row }) => <DeadlineCell order={row.original} />,
  },
  {
    id: "lines",
    header: () => <SortableHeader field="lineCount" label="Kalem" />,
    meta: { label: "Kalem", exportValue: (o: Order) => o.lines?.length ?? 0, description: "Siparişteki ayrı ürün/renk satırlarının sayısı. Örnek: 3 = siparişte üç farklı kumaş ya da renk var." },
    cell: ({ row }) => <Badge variant="muted">{row.original.lines?.length ?? 0}</Badge>,
  },
  {
    // TEK sevk sütunu (eski "Sevk" + durum rozeti birleşti): günlük dil, BRÜT sevk;
    // ekran, Excel ve PDF aynı `orderSevkText`i yazar.
    id: "shipped",
    header: "Sevk durumu",
    meta: { label: "Sevk durumu", exportValue: (o: Order) => orderSevkText(o), description: "Siparişin ne kadarının müşteriye gönderildiğini günlük dille söyler. Örnek: \"Bir kısmı gönderildi\" = bir kısmı gitti, kalanı bekliyor." },
    cell: ({ row }) => <SevkCell order={row.original} />,
  },
  {
    // Gönderilen / istenen metre — gönderilmemiş siparişte de istenen metre görünür
    // (1.3.10'da cümleye dönünce listeden düşmüştü). Sıralama sevk edilen metreye göre.
    // Ad 2026-12-02'de "Metre" → "Gönderilen": yanındaki "İş emrine bağlanan" ile aynı
    // paydayı taşıdığı için iki sütun "aynı metre" gibi okunuyordu. `id` değişmez
    // (kayıtlı sütun tercihleri ve sıralama bozulmasın).
    id: "metre",
    header: () => <SortableHeader field="shippedQty" label="Gönderilen" />,
    meta: { label: "Gönderilen", exportValue: (o: Order) => orderMetreText(o), description: "Müşteriye gönderilen metre ile siparişin istenen metresi. Örnek: 350 / 1000 = 1000 metre istendi, 350 metresi müşteriye gönderildi." },
    cell: ({ row }) => <MetreCell order={row.original} />,
  },
  {
    // İş emirlerine bağlanan (paylaştırılan) / metre birimli kalem toplamı — iki sayı
    // sunucudan. Varsayılan AÇIK (2026-11-29), sıralama/süzme yok.
    id: ALLOCATED_COLUMN_ID,
    header: "İş emrine bağlanan",
    enableSorting: false,
    meta: { label: "İş emrine bağlanan", exportValue: (o: Order) => orderAllocationText(o), description: "İş emirlerinde bu siparişe ayrılan (bağlanan) metre ile siparişin istenen metresi; müşteriye gönderilen metre değildir. Örnek: 352 / 1000 = siparişin 352 metresi üretimde ayrılmış." },
    cell: ({ row }) => <AllocationCell order={row.original} />,
  },
  {
    id: "nerede",
    header: "Nerede?",
    meta: { label: "Nerede?", exportValue: (o: Order) => neredeExportText(o), description: "Siparişin malının şu an hangi aşamada olduğu. Örnek: \"Fasonda\" = malın bir kısmı şu an dış firmada işleniyor." },
    cell: ({ row }) => <NeredeCell order={row.original} />,
  },
  {
    id: "workOrder",
    header: "Üretim",
    meta: {
      label: "Üretim",
      description: "Bu sipariş için açılmış iş emirlerinin durumu. Örnek: \"Üretimde\" = en az bir kalemin iş emri çalışıyor.",
      exportValue: (o: Order) => rollupExportText(o),
      exportExtra: [{ label: "İE sayısı", value: (o: Order) => deriveWoRollup(o.lines).activeCount }],
    },
    cell: ({ row }) => <WorkOrderRollupCell order={row.original} />,
  },
];
