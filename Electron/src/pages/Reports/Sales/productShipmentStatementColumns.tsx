// Ürün Sevk Ekstresi tablolarının kolon tanımı — sayfadan AYRI: kolon listesi raporun sözleşmesidir.
// Sayısal sütunlar sağa hizalı, `tabular-nums`; biçim rapor biçimleyicisinden (`fmtInt`/`fmtNum`).
import type { ColumnDef } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { fmtDate, fmtInt, fmtNum } from "../_components/formatters";
import { codeName, totalLabel, widthText, type ProductShipmentCustomerRow, type ProductShipmentRow, type ProductShipmentSummary } from "./productShipmentStatement";

const Num = ({ children, strong }: { children: ReactNode; strong?: boolean }) => (
  <div className={`text-right tabular-nums${strong ? " font-medium" : ""}`}>{children}</div>
);
const head = (label: string) => () => <div className="whitespace-nowrap text-right">{label}</div>;
/** Metin hücresi tek satır: dar alanda (kumaş kartı) tablo kırılmaz, yatay kayar. */
const Text = ({ children }: { children: ReactNode }) => <span className="whitespace-nowrap">{children}</span>;

export const customerColumns: ColumnDef<ProductShipmentCustomerRow, unknown>[] = [
  { id: "customer", header: "Müşteri", cell: ({ row }) => <Text>{codeName(row.original.customerCode, row.original.customerName)}</Text> },
  { accessorKey: "shipmentCount", header: head("Sevkiyat"), cell: ({ row }) => <Num>{fmtInt(row.original.shipmentCount)}</Num> },
  { accessorKey: "rollCount", header: head("Top"), cell: ({ row }) => <Num>{fmtInt(row.original.rollCount)}</Num> },
  { accessorKey: "qty", header: head("Metre"), cell: ({ row }) => <Num strong>{fmtNum(row.original.qty)}</Num> },
  { accessorKey: "returnedQty", header: head("İade (m)"), cell: ({ row }) => <Num>{row.original.returnedQty > 0 ? fmtNum(row.original.returnedQty) : "—"}</Num> },
];

/**
 * Müşteri kolonları + satır sonunda "Özet" düğmesi (cari özeti penceresi). Düğme tıklaması
 * satıra yayılmaz: satır tıklaması "o müşteriye süz" olarak kalır.
 */
export const customerColumnsWithSummary = (
  onOpenSummary: (r: ProductShipmentCustomerRow) => void,
): ColumnDef<ProductShipmentCustomerRow, unknown>[] => [
  ...customerColumns,
  {
    id: "summary",
    header: () => <span className="sr-only">Cari özeti</span>,
    cell: ({ row }) => (
      <div className="text-right">
        <button
          type="button"
          className="whitespace-nowrap rounded px-1.5 py-0.5 text-xs text-primary underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={`${row.original.customerName} cari özetini aç`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenSummary(row.original);
          }}
        >
          Özet
        </button>
      </div>
    ),
  },
];

export const customerTotalRow = (s: ProductShipmentSummary, withSummaryColumn = false): ReactNode[] => [
  "TOPLAM",
  <Num key="s">{fmtInt(s.shipmentCount)}</Num>,
  <Num key="r">{fmtInt(s.rollCount)}</Num>,
  <Num key="q">{fmtNum(s.qty)}</Num>,
  <Num key="i">{fmtNum(s.returnedQty)}</Num>,
  ...(withSummaryColumn ? [""] : []),
];

export const rowColumns: ColumnDef<ProductShipmentRow, unknown>[] = [
  { accessorKey: "date", header: "Tarih", cell: ({ row }) => <span className="whitespace-nowrap">{fmtDate(row.original.date)}</span> },
  {
    accessorKey: "docNo",
    header: "Belge no",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">
        {row.original.docNo}
        {row.original.sourceKind === "DIRECT" ? (
          <span className="ml-1 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground" title="Fasondan doğrudan sevk">
            Doğrudan
          </span>
        ) : null}
      </span>
    ),
  },
  { id: "customer", header: "Müşteri", cell: ({ row }) => <Text>{codeName(row.original.customerCode, row.original.customerName)}</Text> },
  { id: "item", header: "Kumaş", cell: ({ row }) => <Text>{codeName(row.original.itemCode, row.original.itemName)}</Text> },
  { id: "color", header: "Renk", cell: ({ row }) => <Text>{codeName(row.original.colorCode, row.original.colorName)}</Text> },
  { accessorKey: "width", header: head("En (cm)"), cell: ({ row }) => <Num>{widthText(row.original.width)}</Num> },
  { accessorKey: "rollCount", header: head("Top"), cell: ({ row }) => <Num>{fmtInt(row.original.rollCount)}</Num> },
  { accessorKey: "qty", header: head("Metre"), cell: ({ row }) => <Num strong>{fmtNum(row.original.qty)}</Num> },
  { accessorKey: "returnedQty", header: head("İade (m)"), cell: ({ row }) => <Num>{row.original.returnedQty > 0 ? fmtNum(row.original.returnedQty) : "—"}</Num> },
];

/** Ekstre toplam satırı; `hideItem` = sekmede kumaş sütunu gizli (bir boş hücre eksik). */
export const rowTotalRow = (s: ProductShipmentSummary, omitted: number, hideItem = false): ReactNode[] => [
  <Text key="t">{totalLabel(omitted)}</Text>,
  ...Array<string>(hideItem ? 4 : 5).fill(""),
  <Num key="r">{fmtInt(s.rollCount)}</Num>,
  <Num key="q">{fmtNum(s.qty)}</Num>,
  <Num key="i">{fmtNum(s.returnedQty)}</Num>,
];
