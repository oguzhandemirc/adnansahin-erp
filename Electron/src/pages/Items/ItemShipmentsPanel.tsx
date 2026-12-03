// Kumaş kartı "Sevkler" sekmesi: Ürün Sevk Ekstresi raporunun gövdesi, kumaş süzgeci BU kumaşa kilitli.
// Kart bir diyalog olduğundan durum URL'de değil yerelde yaşar (üstteki sayfanın süzgeçleriyle çakışmasın);
// tarih kontrollü `ReportDateFilter`, kalan eksenler raporun kendi `meta.secenekler`inden.
// Kapı (`report:sales` + rapor açık) çağıran tarafta: `ItemCardTabs`.
import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTabsStore } from "@/store/tabs";
import { ReportAxisBar, ReportDateFilter, ReportExportBar } from "@/pages/Reports/_components";
import { fmtDate } from "@/pages/Reports/_components/formatters";
import { axisParams, type AxisKey } from "@/pages/Reports/_hooks/reportAxisFilters";
import { useAxisNotes, type ReportAxesState } from "@/pages/Reports/_hooks/useReportAxes";
import { catalogDefaultDays } from "@/pages/Reports/_hooks/useReportDateRange";
import { backWindowIso, endOfDayIso, startOfDayIso, toYmd } from "@/pages/Reports/_lib/report-date";
import { ProductShipmentStatementBody } from "@/pages/Reports/Sales/ProductShipmentStatementPage";
import {
  buildProductShipmentExport,
  PRODUCT_SHIPMENT_KEY,
  PRODUCT_SHIPMENT_PATH,
  useProductShipmentStatement,
} from "@/pages/Reports/Sales/productShipmentStatement";

/** Sekmede seçilebilen eksenler — kumaş KİLİTLİ olduğu için seçicisi çizilmez. */
const TAB_AXES = ["colorId", "width", "customerId"] as readonly AxisKey[];
/** Süzgeç şerhinde kumaş da yazılsın (çıktı tek başına dolaşır). */
const NOTE_AXES = ["itemId", "colorId", "width", "customerId"] as readonly AxisKey[];

function defaultRange(): { from: string; to: string } {
  const w = backWindowIso(catalogDefaultDays(PRODUCT_SHIPMENT_KEY));
  return { from: toYmd(w.dateFrom), to: toYmd(w.dateTo) };
}

type Picked = Record<"colorId" | "width" | "customerId", string[]>;

/** Yerel eksen durumu — `ReportAxesState` sözleşmesiyle, kumaş sabit. */
function useLockedAxes(itemId: string): ReportAxesState {
  const [picked, setPicked] = useState<Picked>({ colorId: [], width: [], customerId: [] });
  return useMemo(() => {
    const sel = { customerId: picked.customerId, itemId: [itemId], colorId: picked.colorId, width: picked.width, subcontractorId: [], reasonCode: [], cariId: [], destination: "" as const };
    return {
      sel,
      params: axisParams(sel),
      set: (key: AxisKey, ids: string[]) => setPicked((p) => (key in p ? { ...p, [key]: ids } : p)),
      setDestination: () => {},
      any: true,
    };
  }, [itemId, picked]);
}

export function ItemShipmentsPanel({ item }: { item: { id: string; name: string } }) {
  const [range, setRange] = useState(defaultRange);
  const axes = useLockedAxes(item.id);
  const dateParams = useMemo(
    () => ({ dateFrom: range.from ? startOfDayIso(range.from) : undefined, dateTo: range.to ? endOfDayIso(range.to) : undefined }),
    [range],
  );
  const query = useProductShipmentStatement({ ...dateParams, ...axes.params });
  // Kart kendi kumaşını bilir: sunucu seçeneklerinde yoksa (pencerede sevk yok, yükleniyor, hata, 200+ kumaş) şerh ham UUID değil bu adı basar.
  const bilinen = useMemo(() => ({ itemId: [{ id: item.id, ad: item.name }] }), [item.id, item.name]);
  const { secenekler, notes } = useAxisNotes(query.data, axes.sel, NOTE_AXES, { bilinen });
  const openTab = useTabsStore((s) => s.openTab);
  const st = query.data?.data;
  const periodLabel = `${fmtDate(dateParams.dateFrom)} – ${fmtDate(dateParams.dateTo)}`;
  const spec = useMemo(
    () => () => (st ? buildProductShipmentExport({ st, periodLabel, filterNotes: notes }) : null),
    [st, periodLabel, notes],
  );
  const reportLink = () => {
    const q = new URLSearchParams({ itemId: item.id });
    if (dateParams.dateFrom) q.set("dateFrom", dateParams.dateFrom);
    if (dateParams.dateTo) q.set("dateTo", dateParams.dateTo);
    // Yeni sekmede: kumaş kartı diyaloğu ve altındaki liste kaybolmasın.
    openTab(`${PRODUCT_SHIPMENT_PATH}?${q.toString()}`, { forceNew: true });
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{item.name}</span> kumaşının sevkleri
        </p>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
          <ReportExportBar disabled={!st} buildSpec={spec} />
          <Button type="button" variant="outline" size="sm" onClick={reportLink}>
            <ExternalLink className="mr-1 h-4 w-4" />
            Raporda aç
          </Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-md border [&>div]:border-b-0">
        <ReportAxisBar
          reportKey={PRODUCT_SHIPMENT_KEY}
          axes={axes}
          secenekler={secenekler}
          eksenler={TAB_AXES}
          dateFilter={<ReportDateFilter reportKey={PRODUCT_SHIPMENT_KEY} value={range} onChange={setRange} bare stacked />}
        />
      </div>
      <ProductShipmentStatementBody query={query} notes={notes} onCustomerClick={(id) => axes.set("customerId", [id])} hideItemColumn />
    </div>
  );
}
