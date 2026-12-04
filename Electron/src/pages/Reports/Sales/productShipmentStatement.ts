// Ürün Sevk Ekstresi — servis tipleri + dışa aktarım spec'i.
// Backend `product-shipment-statement.report.service` ile birebir. Metreler BRÜT (`_shipped.ts`);
// iade düşülmez, sevk edildiği belgeye bağlı ayrı alandır.

import { useQuery } from "@tanstack/react-query";
import { reportsClient } from "../_services/reportsClient";
import type { ReportExportSpec } from "../_components/reportExport";
import { fmtDate } from "../_components/formatters";
import { formatNumber } from "@/lib/format";

export const PRODUCT_SHIPMENT_KEY = "sales/product-shipment-statement" as const;
export const PRODUCT_SHIPMENT_PATH = `/reports/${PRODUCT_SHIPMENT_KEY}`;
/** Sunucunun satır tavanı (`PRODUCT_SHIPMENT_MAX_ROWS`). */
export const PRODUCT_SHIPMENT_MAX_ROWS = 2000;

export interface ProductShipmentSummary {
  rollCount: number;
  qty: number;
  returnedRollCount: number;
  returnedQty: number;
  shipmentCount: number;
  customerCount: number;
  rowCount: number;
}

export interface ProductShipmentCustomerRow {
  customerId: string;
  customerName: string;
  customerCode: string | null;
  rollCount: number;
  qty: number;
  returnedRollCount: number;
  returnedQty: number;
  shipmentCount: number;
}

export interface ProductShipmentRow {
  date: string;
  sourceKind: "SHIPMENT" | "DIRECT";
  sourceId: string;
  docNo: string;
  customerId: string;
  customerName: string;
  customerCode: string | null;
  itemId: string | null;
  itemCode: string | null;
  itemName: string | null;
  colorId: string | null;
  colorCode: string | null;
  colorName: string | null;
  /** En (cm), normalize ondalık metin ("180", "152.5"); `null` = en kaydı yok. */
  width: string | null;
  rollCount: number;
  qty: number;
  returnedRollCount: number;
  returnedQty: number;
}

export interface ProductShipmentStatement {
  summary: ProductShipmentSummary;
  /** Metreye göre azalan. */
  byCustomer: ProductShipmentCustomerRow[];
  /** Tarihe göre artan; en çok 2000 satır. */
  rows: ProductShipmentRow[];
  rowsOmitted: number;
}

export const productShipmentStatementApi = {
  get: (p: Record<string, string | undefined>) => reportsClient.get<ProductShipmentStatement>(PRODUCT_SHIPMENT_KEY, p),
};

/** Sayfa ile kumaş kartı sekmesinin ORTAK sorgusu: aynı parametre → aynı önbellek girdisi. */
export function useProductShipmentStatement(params: Record<string, string | undefined>) {
  return useQuery({
    queryKey: ["reports", "sales", "product-shipment-statement", params],
    queryFn: () => productShipmentStatementApi.get(params),
    enabled: Boolean(params.dateFrom && params.dateTo),
    staleTime: 30_000,
  });
}

/** Ekranda da çıktıda da AYNI cümle. */
export const GROSS_NOTE =
  "Metreler brüttür; iade düşülmez, ayrı sütunda gösterilir. İade, sevk edildiği belgeye göre sayılır (İade Karnesi iade tarihine bakar).";

export function omittedNote(n: number): string | null {
  return n > 0
    ? `Ekstrede en yeni ${PRODUCT_SHIPMENT_MAX_ROWS} satır gösteriliyor; ${n} eski satır daha var — tarihi ya da filtreyi daraltın.`
    : null;
}

/** En gösterimi: "152.5" → "152,5" (en çok 3 hane — sunucu eni 3 haneye normalize eder); kayıt yoksa "—". */
export const widthText = (w: string | null): string => (w == null ? "—" : formatNumber(w, 3));

/** Toplam satırı her zaman TÜM kümeyi (özet) taşır; tablo kırpıldıysa bunu söyler. */
export const totalLabel = (omitted: number): string => (omitted > 0 ? "TOPLAM (tüm küme)" : "TOPLAM");

export const codeName = (code: string | null, name: string | null): string =>
  name ? (code ? `${code} · ${name}` : name) : (code ?? "—");

export function buildProductShipmentExport(opts: {
  st: ProductShipmentStatement;
  periodLabel: string;
  filterNotes?: string[];
}): ReportExportSpec {
  const { st, periodLabel, filterNotes = [] } = opts;
  const omitted = omittedNote(st.rowsOmitted);
  const s = st.summary;
  return {
    title: "Ürün Sevk Ekstresi",
    subtitle: periodLabel,
    orientation: "landscape",
    meta: [...filterNotes, GROSS_NOTE, ...(omitted ? [omitted] : [])],
    tables: [
      {
        name: "Müşteri Bazında",
        columns: [
          { header: "Müşteri", key: "customer", width: 30 },
          { header: "Sevkiyat", key: "shipmentCount", width: 10, numFmt: "#,##0", align: "right" },
          { header: "Top", key: "rollCount", width: 9, numFmt: "#,##0", align: "right" },
          { header: "Metre", key: "qty", width: 13, numFmt: "#,##0.0", align: "right" },
          { header: "İade (m)", key: "returnedQty", width: 12, numFmt: "#,##0.0", align: "right" },
        ],
        rows: st.byCustomer.map((c) => ({
          customer: codeName(c.customerCode, c.customerName),
          shipmentCount: c.shipmentCount,
          rollCount: c.rollCount,
          qty: c.qty,
          returnedQty: c.returnedQty,
        })),
        totalRow: { customer: "TOPLAM", shipmentCount: s.shipmentCount, rollCount: s.rollCount, qty: s.qty, returnedQty: s.returnedQty },
      },
      {
        name: "Ekstre",
        columns: [
          { header: "Tarih", key: "date", width: 11 },
          { header: "Belge no", key: "docNo", width: 16 },
          { header: "Müşteri", key: "customer", width: 26 },
          { header: "Kumaş", key: "item", width: 26 },
          { header: "Renk", key: "color", width: 18 },
          { header: "En (cm)", key: "width", width: 9, align: "right" },
          { header: "Top", key: "rollCount", width: 8, numFmt: "#,##0", align: "right" },
          { header: "Metre", key: "qty", width: 12, numFmt: "#,##0.0", align: "right" },
          { header: "İade (m)", key: "returnedQty", width: 11, numFmt: "#,##0.0", align: "right" },
        ],
        rows: st.rows.map((r) => ({
          date: fmtDate(r.date),
          docNo: r.sourceKind === "DIRECT" ? `${r.docNo} (doğrudan)` : r.docNo,
          customer: codeName(r.customerCode, r.customerName),
          item: codeName(r.itemCode, r.itemName),
          color: codeName(r.colorCode, r.colorName),
          width: widthText(r.width),
          rollCount: r.rollCount,
          qty: r.qty,
          returnedQty: r.returnedQty,
        })),
        totalRow: { date: totalLabel(st.rowsOmitted), rollCount: s.rollCount, qty: s.qty, returnedQty: s.returnedQty },
        ...(omitted ? { notes: [omitted] } : {}),
      },
    ],
  };
}
