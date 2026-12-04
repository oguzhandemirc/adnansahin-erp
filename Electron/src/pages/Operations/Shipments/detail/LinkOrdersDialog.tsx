import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link2, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { InfoHint } from "@/components/ui/info-hint";
import { PermissionGate } from "@/components/PermissionGate";
import { ShipmentOrderSelect } from "@/pages/Operations/SackContentEdit/ShipmentOrderSelect";
import { ShipmentPreviewPanel } from "@/pages/Operations/SackContentEdit/ShipmentPreviewPanel";
import { sackHubService } from "@/pages/Operations/SackContentEdit/service";
import { invalidateSackHub } from "@/pages/Operations/SackContentEdit/useSackData";
import type { CreateShipmentPreview } from "@/pages/Operations/SackContentEdit/types";
import { shipmentService } from "../service";
import type { ShipmentDetail } from "../types";

/** Onay metni — kullanıcıya sevk edilmiş belgenin ne olacağını açıkça söyler. */
export const LINK_ORDERS_NOTE =
  "Sevkiyat numarası ve irsaliye numarası değişmez; irsaliye yeni sürüm olarak kaydedilir.";

/**
 * "Siparişe bağla" düğmesi bu sevkiyatta açılır mı?
 *
 * ⚠️ YALNIZ SİPARİŞİ OLMAYAN sevkiyatta: önizleme ucu (`/shipments/preview`)
 * sevkiyatın KENDİ etkin tahsislerini başka sevkiyatın ayırdığı metraj gibi
 * düşer; siparişi olan sevkiyatta "kaç m yazılacak" EKSİK görünür ve kullanıcı
 * yanlış rakamla onaylar. Sipariş değiştirme ayrı dilimin işi.
 */
export function canLinkOrders(d: Pick<ShipmentDetail, "status" | "orders" | "sacks">): boolean {
  return d.status !== "CANCELLED" && d.orders.length === 0 && d.sacks.length > 0;
}

/** Detay özet şeridindeki "Siparişe bağla" düğmesi + modalı; koşul tutmazsa hiç çizilmez. */
export function LinkOrdersAction({ d }: { d: ShipmentDetail }) {
  const [open, setOpen] = useState(false);
  if (!canLinkOrders(d)) return null;
  return (
    <PermissionGate permission="shipping:write">
      <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={() => setOpen(true)}>
        <Link2 className="h-3.5 w-3.5" /> Siparişe bağla
      </Button>
      {open && <LinkOrdersDialog d={d} open={open} onOpenChange={setOpen} />}
    </PermissionGate>
  );
}

/** Önizlemede sipariş satırlarına yazılacak toplam metre. */
export function allocatedMeters(p: CreateShipmentPreview | undefined): number {
  return (p?.lines ?? []).reduce((s, l) => s + Number(l.allocated || 0), 0);
}

/** Bağ kurulunca değişen her yüzey: sevkiyat, sipariş defteri, açık sipariş listesi, irsaliye sürümü. */
function invalidateAfterLink(qc: QueryClient, shipmentId: string): void {
  void qc.invalidateQueries({ queryKey: ["shipments"] });
  void qc.invalidateQueries({ queryKey: ["shipment-detail", shipmentId] });
  void qc.invalidateQueries({ queryKey: ["orders"] });
  void qc.invalidateQueries({ queryKey: ["packing", "open-orders"] });
  void qc.invalidateQueries({ queryKey: ["printed-doc"] });
  void qc.invalidateQueries({ queryKey: ["printed-doc-versions"] });
  void qc.invalidateQueries({ queryKey: ["printed-doc-html"] });
  invalidateSackHub(qc);
}

/** Hata gövdesinden kullanıcı cümlesi + `details.code` (body.code DEĞİL — zarf sözleşmesi). */
const errorCode = (err: unknown): unknown =>
  (err as { response?: { data?: { details?: { code?: unknown } } } }).response?.data?.details?.code;

/** Sevkiyatın sipariş kümesi diyalog açıkken değişti (409 `SHIPMENT_ORDERS_CHANGED`). */
export const isOrdersChanged = (err: unknown): boolean => errorCode(err) === "SHIPMENT_ORDERS_CHANGED";

function errorText(err: unknown): string | null {
  if (!err) return null;
  if (isOrdersChanged(err)) return "Sevkiyat değişti, yenileyin.";
  const body = (err as { response?: { data?: { message?: string; details?: { code?: unknown } } } }).response?.data;
  const msg = body?.message ?? (err as Error).message ?? "Bağlanamadı";
  const code = body?.details?.code;
  return typeof code === "string" ? `${msg} (${code})` : msg;
}

function useLinkPreview(d: ShipmentDetail, orderIds: string[], open: boolean) {
  return useQuery({
    queryKey: ["shipment-link-orders-preview", d.id, [...orderIds].sort().join(",")],
    queryFn: () =>
      sackHubService.previewShipment({
        sackIds: d.sacks.map((s) => s.id),
        customerId: d.customer.id,
        branchId: d.branch?.id ?? null,
        orderIds,
      }),
    enabled: open && orderIds.length > 0,
    gcTime: 0, // her açılışta taze — bayat rakamla onaylanmasın
  });
}

interface Props {
  d: ShipmentDetail;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}

/**
 * Sevkiyatı SONRADAN siparişe bağla (PLANNED ya da sevk edilmiş). Saha olayı:
 * sevkiyatçı malı siparişsiz sevk etti; bağlamanın panelde yolu yoktu.
 * Akış: açık sipariş seç → önizleme (satır başına yazılacak m + yazılamayan m)
 * → onay. 0 m yazılacaksa onay KAPALI (bağ kurulur ama defter değişmez).
 */
export function LinkOrdersDialog({ d, open, onOpenChange }: Props) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Açılışta görülen mevcut sipariş kümesi — sunucu arada değiştiyse 409 SHIPMENT_ORDERS_CHANGED.
  const [expected, setExpected] = useState<string[]>(() => d.orders.map((o) => o.id));
  useEffect(() => {
    if (!open) setSelected(new Set());
    else setExpected(d.orders.map((o) => o.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnız açılış anının kümesi
  }, [open]);
  const orderIds = [...selected];
  const previewQ = useLinkPreview(d, orderIds, open);
  const preview = previewQ.data?.data;
  const meters = allocatedMeters(preview);

  const mut = useMutation({
    mutationFn: () => shipmentService.setOrders(d.id, orderIds, expected),
    onSuccess: () => {
      toast.success(`${d.shipmentNo} siparişe bağlandı.`);
      invalidateAfterLink(qc, d.id);
      onOpenChange(false);
    },
    // Toast YOK (apiClient zaten toast'lar); küme değiştiyse detay tazelenir, satır içi kısa mesaj.
    onError: (e) => {
      if (isOrdersChanged(e)) void qc.invalidateQueries({ queryKey: ["shipment-detail", d.id] });
    },
  });

  const toggle = (id: string) =>
    setSelected((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const ready = orderIds.length > 0 && !!preview && !previewQ.isFetching;
  const zero = ready && meters <= 0.001;
  const canConfirm = ready && !zero && !mut.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4" /> Siparişe bağla · {d.shipmentNo}
          </DialogTitle>
          <DialogDescription>{d.customer.name}{d.branch ? ` · ${d.branch.name}` : ""}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-auto">
          <ShipmentOrderSelect customerId={d.customer.id} branchId={d.branch?.id ?? null} selectedIds={selected} onToggle={toggle} />
          {orderIds.length > 0 && <ShipmentPreviewPanel preview={preview} isLoading={previewQ.isLoading} />}
          {zero && (
            <Callout
              tone="danger"
              title={
                <span className="flex items-center gap-1.5">
                  0 m yazılacak — onay kapalı
                  <InfoHint text="Sevkiyattaki topların kumaş/renk/en bilgisi seçili sipariş satırlarıyla tutmuyor. Bağ kurulsa da sipariş defteri değişmez." />
                </span>
              }
            />
          )}
          {mut.error && <Callout tone="danger">{errorText(mut.error)}</Callout>}
        </div>
        <DialogFooter className="shrink-0 sm:items-center">
          <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            İrsaliye yeni sürüm olur
            <InfoHint text={LINK_ORDERS_NOTE} />
          </span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Vazgeç</Button>
          <Button disabled={!canConfirm} onClick={() => mut.mutate()}>
            {mut.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Bağla{ready && !zero ? ` (${Math.round(meters)} m)` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
