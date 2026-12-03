import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { safeFormat } from "@/lib/format";
import { cn } from "@/lib/utils";
import { fireConfetti } from "@/lib/confetti";
import { Lock, Pencil, Ban, Factory } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InfoHint } from "@/components/ui/info-hint";
import { AnimatedProgress } from "@/components/motion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PermissionGate } from "@/components/PermissionGate";
import { StatusBadge } from "@/components/operations/StatusBadge";
import { DeadlineBadge } from "@/components/operations/DeadlineBadge";
import { CoveragePanel } from "@/pages/Operations/WorkOrders/CoveragePanel";
import { lineOpenMeasured } from "@/pages/Operations/WorkOrders/order-fulfillment";
import { isMeasuredUnit } from "@/lib/item-unit";
import {
  orderMetreProgress,
  orderQtyText,
  orderSevkTone,
  orderStatusBadgeText,
} from "./order-cell-text";
import { buildPicked, type PickedOrderLine } from "@/pages/Operations/WorkOrders/OrderPickerDialog";
import { orderService } from "./service";
import { returnsService } from "@/pages/Operations/Returns/service";
import { OrderCancelDialog } from "./OrderCancelDialog";
import { OrderLineCancelDialog } from "./OrderLineCancelDialog";
import { LinkedWorkOrdersCard } from "./LinkedWorkOrdersCard";
import { RecordInfoButton } from "@/components/RecordInfoButton";
import { KunyeBand as Band, KunyeRow as Row } from "@/components/operations/KunyeTable";
import { OrderShipmentsCard } from "./OrderShipmentsCard";
import { OrderNeredeCard } from "./OrderNeredeCard";
import type { Order, OrderLine } from "./types";
import { useOrderLineCustomerNames } from "./useOrderLineCustomerNames";

/** Tek iş emri = tek kumaş+renk+en. Kalem imzası bu üçlüden türer. */
const lineSig = (l: OrderLine) => `${l.itemId}::${l.colorId ?? ""}::${l.width ?? ""}`;
/**
 * Açık (sevk edilmemiş) metre — 0 ise kalem iş emrine alınamaz.
 *
 * Formül TEK YERDE: `order-fulfillment.lineOpenMeasured` (kanonik; KG/ADET → null).
 * İptal edilmiş kalemin AÇIĞI YOKTUR: iş emri seçimine girmemeli ve "sevk bekliyor"
 * gibi görünmemeli (2026-08-27). KG/ADET satırda açık metraj ÖLÇÜLMEZ (null): satır
 * yine iş emrine alınabilir, picker "ölçülmüyor" basar — metreye düşülmez.
 */
const lineRem = (l: OrderLine): number | null =>
  l.cancelledAt != null ? 0 : lineOpenMeasured(l);
/**
 * İş emrine alınabilecek TEK açık kalem varsa onun kimliği (yoksa ya da birden fazlaysa null).
 * Uygunluk `woEligible` ve kalem satırındaki seçim kutusuyla AYNI: sipariş Onaylı/Kısmi sevk,
 * kalem açık (`lineRem` null ya da > 0).
 */
function soleOpenLineIdOf(order: Order | null | undefined, canCreate: boolean): string | null {
  if (!canCreate || !order) return null;
  if (order.status !== "APPROVED" && order.status !== "PARTIAL_SHIPPED") return null;
  const openLines = order.lines.filter((l) => {
    const rem = lineRem(l);
    return rem === null || rem > 0;
  });
  return openLines.length === 1 ? (openLines[0]?.id ?? null) : null;
}
/** Çapaya göre hangi nitelikler farklı — overlay'de "neden seçilemez" metni için. */
const diffLabel = (anchor: OrderLine, line: OrderLine) => {
  const parts: string[] = [];
  if (anchor.itemId !== line.itemId) parts.push("kumaş");
  if ((anchor.colorId ?? "") !== (line.colorId ?? "")) parts.push("renk");
  if ((anchor.width ?? "") !== (line.width ?? "")) parts.push("en");
  return parts.length ? `Farklı ${parts.join(" + ")}` : "Farklı spec";
};

/** Aktif kalemlerin birim başına toplamı ("6.000 m · 120 kg") — kg/adet metreye katılmaz. */
function qtyByUnit(lines: OrderLine[]): string {
  const sums = new Map<string, number>();
  for (const l of lines) {
    const u = l.unit ?? "MT";
    sums.set(u, (sums.get(u) ?? 0) + (Number(l.quantity) || 0));
  }
  if (sums.size === 0) return "—";
  return [...sums.entries()].map(([u, n]) => orderQtyText(n, u)).join(" · ");
}

const WO_SELECT_HINT =
  "Aynı kumaş · renk · en kombinasyonundaki kalemleri işaretle, ardından İş emri oluştur. Uyumsuz kalemler otomatik gri olur.";
const MANUAL_CLOSE_HINT = "Manuel Kapat, eksik sevkiyat olsa bile siparişi tamamlanmış işaretler.";
const UNMEASURED_HINT = "kg/adet kalemin sevki metre defterinden ölçülmez; sevk ve açık yalnız metre kalemlerinden.";

interface Props {
  order: Order | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit?: (order: Order) => void;
  /** "Bu kumaştan iş emri oluştur" — tek kumaşın açık kalemlerini WO formuna seed'ler. */
  onCreateWorkOrder?: (lines: PickedOrderLine[]) => void;
  /** Karşılaştırma yüzeylerinde sipariş SOLDAN açılır (sevkiyat sağda kalsın). */
  side?: "left" | "right";
  /** İki panel aynı anda açıkken karartma çizilmez — bkz. `ui/sheet`. */
  hideOverlay?: boolean;
}

/**
 * Sipariş yan paneli (2026-12-03 sadeleştirme). Sıra SABİT:
 *   başlık (no + durum rozeti + ⓘ kayıt bilgisi)
 *   → künye tablosu: kimlik (müşteri, şube, kumaş/renk/en kalemleri)
 *     · miktar (sipariş, sevk edilen, açık, iade) · tarih (sipariş, termin, kapanış/iptal)
 *   → Üretim kapsama → Nerede? → Bağlı iş emirleri → Sevkiyatlar → eylemler.
 * Her bilgi BİR kez yazılır: sevk miktarı yalnız künyede (rozet ve sevkiyat kartı tekrar etmez),
 * iş emri numaraları yalnız "Bağlı İş Emirleri"nde; uzun açıklamalar ⓘ'de.
 */
export function OrderDetailSheet({
  order,
  open,
  onOpenChange,
  onEdit,
  onCreateWorkOrder,
  side = "right",
  hideOverlay,
}: Props) {
  const qc = useQueryClient();
  const [closeOpen, setCloseOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  /** Açık kalem-iptal diyaloğunun hedefi (null = kapalı). */
  const [cancelLineId, setCancelLineId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [selectedLineIds, setSelectedLineIds] = useState<Set<string>>(new Set());

  // Tek açık kalem varsa iş emri için kendiliğinden seçili gelir (2026-12-04 kullanıcı:
  // "zaten bir kalem varsa direkt İş emri oluştur'a basılabilmeli"). Seçim kutusu yine
  // görünür; kullanıcı kaldırabilir.
  const soleOpenLineId = soleOpenLineIdOf(order, Boolean(onCreateWorkOrder));

  // Panel başka siparişe geçince veya kapanınca kalem seçimini sıfırla.
  useEffect(() => {
    setSelectedLineIds(soleOpenLineId ? new Set([soleOpenLineId]) : new Set());
  }, [order?.id, open, soleOpenLineId]);

  const closeMut = useMutation({
    mutationFn: ({ id, r }: { id: string; r: string }) => orderService.manualClose(id, r),
    onSuccess: () => {
      toast.success("Sipariş elle kapatıldı.");
      fireConfetti();
      void qc.invalidateQueries({ queryKey: ["orders"] });
      setCloseOpen(false);
      setReason("");
      onOpenChange(false);
    },
  });

  // Bu siparişe gelen (aktif) iade özeti — bilgilendirici (sevk muhasebesini değiştirmez).
  const returnsSummary = useQuery({
    queryKey: ["returns", "order-summary", order?.id],
    queryFn: () => returnsService.summaryForOrder(order!.id),
    enabled: open && !!order?.id,
    staleTime: 30_000,
  });

  // Müşterideki kumaş/renk adı: renk adını sunucu çözer (kumaşa özel ad dahil); eski backend'de genel ad yedeği.
  const customerNames = useOrderLineCustomerNames(order, open);

  // İlerlemenin PAYDASI aktif kalemlerden gelir (iptal kalemin yalnız sevk edilmiş kısmı):
  // tamamı sevk edilmiş sipariş %100 görünür. Yalnız metre kalemleri (kg/adet ölçülmez).
  const activeLines = order?.lines.filter((l) => l.cancelledAt == null) ?? [];
  const cancelledLineCount = (order?.lines.length ?? 0) - activeLines.length;
  const unmeasuredLineCount = activeLines.filter((l) => !isMeasuredUnit(l.unit)).length;
  const metreProgress = order ? orderMetreProgress(order) : null;
  const openMetre = metreProgress ? Math.max(0, metreProgress.requested - metreProgress.shipped) : null;
  const multiLine = (order?.lines.length ?? 0) > 1;
  const closedOrCancelled = order?.status === "COMPLETED" || order?.status === "CANCELLED";

  const isEditable = order && (order.status === "APPROVED" || order.status === "PARTIAL_SHIPPED");
  const isCancellable = order && order.status !== "COMPLETED" && order.status !== "CANCELLED";
  const canClose = order && (order.status === "PENDING" || order.status === "APPROVED" || order.status === "PARTIAL_SHIPPED");
  // İş emri kalem bazında açılır (tek WO = tek kumaş/renk/en). Durum uygun + handler
  // varsa kalemler seçilebilir; seçimden tek "İş emri oluştur" ile WO başlatılır.
  const woEligible =
    Boolean(onCreateWorkOrder) &&
    Boolean(order) &&
    (order!.status === "APPROVED" || order!.status === "PARTIAL_SHIPPED");

  // Seçili kalemler + "çapa" imza: ilk seçilen kalemin kumaş/renk/en imzası. Bu
  // imzaya uymayan açık kalemler söner (tek WO = tek spec).
  const selectedLines = order ? order.lines.filter((l) => selectedLineIds.has(l.id)) : [];
  const anchor = selectedLines[0];
  const anchorSig = anchor ? lineSig(anchor) : null;
  const selectedCount = selectedLines.length;

  const toggleLine = (lineId: string) => {
    setSelectedLineIds((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
  };

  // Seçili kalemleri (hepsi aynı imza) WO formuna seed'le; panel açık kalır.
  const handleCreateWo = () => {
    if (!order || selectedLineIds.size === 0) return;
    const picked = order.lines
      .filter((l) => selectedLineIds.has(l.id))
      .map((l) => buildPicked(order, { ...l, openQty: lineRem(l) }));
    onCreateWorkOrder?.(picked);
    setSelectedLineIds(new Set());
  };

  const badgeText = order ? orderStatusBadgeText(order) : "";
  const location = order?.branch ? [order.branch.district, order.branch.city].filter(Boolean).join(" / ") : "";
  // Kayıt günü sipariş gününden farklıysa (geriye tarihli giriş) ayrıca yazılır; aynıysa tekrar olur.
  const createdDay = safeFormat(order?.createdAt, "dd.MM.yyyy", "");
  const showCreated = Boolean(order && createdDay && createdDay !== safeFormat(order.orderDate, "dd.MM.yyyy", ""));
  const hasActions = Boolean(woEligible || isEditable || canClose || isCancellable);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        hideOverlay={hideOverlay}
        className={cn("w-full overflow-auto sm:max-w-2xl", hasActions && "pb-0")}
      >
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2 pr-6">
            <span className="whitespace-nowrap font-mono">{order?.orderNumber}</span>
            {order && (
              <>
                <StatusBadge
                  status={badgeText}
                  tones={{ [badgeText]: orderSevkTone(order) }}
                  className="whitespace-nowrap"
                />
                {/* ⓘ — kim oluşturdu / en son kim değiştirdi (2026-08-17). */}
                <RecordInfoButton
                  table="ORDER"
                  id={order.id}
                  createdAt={order.createdAt}
                  updatedAt={order.updatedAt}
                />
              </>
            )}
          </SheetTitle>
          {/* a11y açıklaması (Radix Description zorunlu); görsel kimlik künyede. */}
          <SheetDescription className="sr-only">
            {order?.customer?.name}
            {order?.branch ? ` — Şube: ${order.branch.name}` : ""}
          </SheetDescription>
        </SheetHeader>

        {order && (
          <div className="mt-4 space-y-4">
            <div className="overflow-hidden rounded-lg border" data-testid="order-kunye">
              {/* ── Kimlik ── */}
              <Band first>
                <Row label="Müşteri" testId="kunye-musteri">
                  <span className="font-semibold">{order.customer?.name ?? "—"}</span>
                  {order.customer?.code && (
                    <span className="ml-2 whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {order.customer.code}
                    </span>
                  )}
                </Row>
                {order.branch && (
                  <Row label="Şube">
                    <span className="font-medium">{order.branch.name}</span>
                    {location && <span className="text-muted-foreground"> · {location}</span>}
                    {order.branch.code && (
                      <span className="ml-2 whitespace-nowrap text-xs text-muted-foreground">
                        İhracat kodu <span className="font-mono text-foreground">{order.branch.code}</span>
                      </span>
                    )}
                  </Row>
                )}
                <Row
                  label={
                    multiLine
                      ? `Kalemler (${activeLines.length}${cancelledLineCount > 0 ? ` + ${cancelledLineCount} iptal` : ""})`
                      : "Kumaş"
                  }
                >
                  <ul className="divide-y">
                    {order.lines.map((line) => {
                      const cancelled = line.cancelledAt != null;
                      const rem = lineRem(line);
                      const lineOpen = rem === null || rem > 0;
                      const isSel = selectedLineIds.has(line.id);
                      const dimmed =
                        woEligible && lineOpen && anchorSig !== null && lineSig(line) !== anchorSig;
                      // Çapadan farkın nedeni (kumaş/renk/en) — overlay metninde gösterilir.
                      const why = dimmed && anchor ? diffLabel(anchor, line) : null;
                      // Müşterideki kumaş/renk adı (1-shot override veya master alias).
                      const cust = customerNames(line);
                      return (
                        <li
                          key={line.id}
                          data-testid="order-line"
                          className={cn(
                            "relative py-1 first:pt-0 last:pb-0",
                            isSel && "bg-primary/5",
                            dimmed && "cursor-not-allowed select-none grayscale",
                            // İptal edilmiş kalem SİLİNMEZ ama sönük ve salt-okunur.
                            cancelled && "opacity-70",
                          )}
                        >
                          {dimmed && (
                            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-md bg-muted-foreground/30 backdrop-grayscale">
                              <span className="rounded-md bg-foreground/80 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-background shadow-sm">
                                {why} — seçilemez
                              </span>
                            </div>
                          )}
                          <div className="flex items-start gap-2">
                            {/* Seçim kutusu YALNIZ açık (sevk edilmemiş) kalemde çıkar. */}
                            {woEligible && lineOpen && (
                              <Checkbox
                                checked={isSel}
                                disabled={dimmed}
                                onCheckedChange={() => toggleLine(line.id)}
                                className="mt-0.5 shrink-0"
                                aria-label="Kalemi iş emri için seç"
                                title={dimmed ? why ?? undefined : undefined}
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                <span className={cn("font-semibold", cancelled && "line-through")}>
                                  {line.item?.name}
                                </span>
                                {line.color && (
                                  <span className="inline-flex items-center gap-1">
                                    <span className="text-muted-foreground">·</span>
                                    {line.color.hex && (
                                      <span
                                        className="h-2 w-2 rounded-full ring-1 ring-border"
                                        style={{ backgroundColor: line.color.hex }}
                                      />
                                    )}
                                    {line.color.name}
                                  </span>
                                )}
                                {line.width != null && (
                                  <span className="whitespace-nowrap">
                                    <span className="text-muted-foreground">· </span>
                                    {line.width} cm
                                  </span>
                                )}
                                {cancelled && (
                                  <Badge variant="destructive" className="gap-1 whitespace-nowrap text-xs">
                                    <Ban className="h-2.5 w-2.5" />
                                    İptal
                                  </Badge>
                                )}
                                {woEligible && !lineOpen && !cancelled && (
                                  <Badge variant="muted" className="whitespace-nowrap text-xs">
                                    Sevk edildi
                                  </Badge>
                                )}
                              </div>
                              {(cust.item || cust.color) && (
                                <div
                                  className="text-xs text-muted-foreground"
                                  title={cust.colorScope === "ITEM" ? "Renk adı bu müşterinin yalnız bu kumaştaki adı" : undefined}
                                >
                                  Müşteride: {[cust.item, cust.color].filter(Boolean).join(" · ")}
                                </div>
                              )}
                              {line.requiredProperties && line.requiredProperties.length > 0 && (
                                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                  {line.requiredProperties.map((p) => (
                                    <Badge key={p.propertyId} variant="muted" className="text-xs">
                                      {p.property.name}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                              {line.cutNote && (
                                <div className="mt-0.5 text-xs">
                                  <span className="text-muted-foreground">Kesim notu:</span> {line.cutNote}
                                </div>
                              )}
                              {line.unitPrice && (
                                <div className="text-xs text-muted-foreground">
                                  Birim fiyat {line.unitPrice} {order.currency}
                                </div>
                              )}
                              {cancelled && line.cancelReason && (
                                <div className="text-xs text-muted-foreground">
                                  İptal sebebi: {line.cancelReason}
                                </div>
                              )}
                            </div>
                            {/* Çok kalemde kalem miktarı + açık sağda; tek kalemde miktar bandında. */}
                            {multiLine && (
                              <div className="shrink-0 text-right tabular-nums">
                                <div className="whitespace-nowrap font-medium">
                                  {orderQtyText(Number(line.quantity), line.unit)}
                                </div>
                                {!cancelled && rem != null && rem > 0 && rem < Number(line.quantity) && (
                                  <div className="whitespace-nowrap text-xs text-muted-foreground">
                                    açık {orderQtyText(rem, "MT")}
                                  </div>
                                )}
                              </div>
                            )}
                            {/* Kalem iptali — yalnız AKTİF kalemde ve `order:write` ile. */}
                            {!cancelled && order.status !== "CANCELLED" && (
                              <PermissionGate permission="order:write">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                                  title="Bu kalemi iptal et"
                                  aria-label="Kalemi iptal et"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCancelLineId(line.id);
                                  }}
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                </Button>
                              </PermissionGate>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </Row>
              </Band>

              {/* ── Miktar ── */}
              <Band>
                <Row
                  label={
                    <span className="inline-flex items-center gap-1">
                      Sipariş
                      {unmeasuredLineCount > 0 && <InfoHint text={UNMEASURED_HINT} />}
                    </span>
                  }
                  testId="kunye-siparis"
                >
                  <span className="font-semibold tabular-nums">
                    {metreProgress && unmeasuredLineCount === 0
                      ? orderQtyText(metreProgress.requested, "MT")
                      : qtyByUnit(activeLines)}
                  </span>
                </Row>
                {metreProgress && !(order.status === "CANCELLED" && metreProgress.shipped === 0) && (
                  <Row label="Sevk edilen" testId="kunye-sevk">
                    <div className="flex items-center gap-3">
                      <span className="whitespace-nowrap font-semibold tabular-nums">
                        {orderQtyText(metreProgress.shipped, "MT")}{" "}
                        <span className="font-normal text-muted-foreground">%{metreProgress.pct}</span>
                      </span>
                      <AnimatedProgress value={metreProgress.pct} className="h-1.5 flex-1" />
                    </div>
                  </Row>
                )}
                {openMetre != null && order.status !== "CANCELLED" && (
                  <Row label="Açık" testId="kunye-acik">
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        openMetre > 0 && !closedOrCancelled && "text-warning",
                      )}
                    >
                      {orderQtyText(openMetre, "MT")}
                    </span>
                  </Row>
                )}
                {returnsSummary.data && returnsSummary.data.count > 0 && (
                  <Row label="İade">
                    <span className="tabular-nums">
                      {returnsSummary.data.count} top · {orderQtyText(returnsSummary.data.totalQty, "MT")}
                    </span>
                  </Row>
                )}
              </Band>

              {/* ── Tarih ── */}
              <Band>
                <Row label="Sipariş tarihi">
                  <span className="tabular-nums">{safeFormat(order.orderDate, "dd.MM.yyyy")}</span>
                </Row>
                <Row label="Termin" testId="kunye-termin">
                  {/* Kapanmış siparişte "kaç gün kaldı" anlamsız: yalnız tarih. */}
                  {closedOrCancelled || !order.deadline ? (
                    <span className="tabular-nums">{safeFormat(order.deadline, "dd.MM.yyyy")}</span>
                  ) : (
                    <DeadlineBadge deadline={order.deadline} className="[&>span:first-child]:text-sm" />
                  )}
                </Row>
                {showCreated && (
                  <Row label="Kayıt">
                    <span className="tabular-nums">{safeFormat(order.createdAt, "dd.MM.yyyy HH:mm")}</span>
                  </Row>
                )}
                {order.completedAt && (
                  <Row label="Kapanış">
                    <span className="tabular-nums">{safeFormat(order.completedAt, "dd.MM.yyyy HH:mm")}</span>
                    {order.manualCloseReason && (
                      <div className="text-xs text-muted-foreground">Sebep: {order.manualCloseReason}</div>
                    )}
                  </Row>
                )}
                {order.status === "CANCELLED" && order.cancelledAt && (
                  <Row label="İptal">
                    <span className="tabular-nums">{safeFormat(order.cancelledAt, "dd.MM.yyyy HH:mm")}</span>
                    {order.cancelReason && (
                      <div className="text-xs text-muted-foreground">Sebep: {order.cancelReason}</div>
                    )}
                  </Row>
                )}
              </Band>
            </div>

            {/* Kapsama: sevk − WO − serbest depo = net açık. İstenen/Sevk künyede yazılı → burada gizli.
                İptal ya da tamamlanmış siparişte "ne kadar üretmeli" sorusu yok. */}
            {!closedOrCancelled && (
              <CoveragePanel
                lineIds={order.lines.filter((l) => l.cancelledAt == null).map((l) => l.id)}
                hideOrderTotals
              />
            )}

            {/* Nerede? (c4 kartı; iç mantığı ayrı) — yalnız süren siparişte: kapanmış/iptal siparişte
                kart başlık rozetini ve künyeyi tekrar eder ("Sipariş iptal edildi" üç kez yazılıyordu).
                Sevk edilen miktar künyede yazılı → kartın "Müşteriye: …" satırı burada gizli. */}
            {!closedOrCancelled && (
              <OrderNeredeCard orderId={order.id} status={order.status} open={open} showSevk={false} />
            )}

            {/* Bağlı iş emirleri — İE numaraları YALNIZ burada (kalemde tekrar edilmez). */}
            <LinkedWorkOrdersCard lines={order.lines} onNavigate={() => onOpenChange(false)} />

            {/* Sevkiyatlar — hangi belgelerle sevk edildi / bekliyor. */}
            <OrderShipmentsCard orderId={order.id} open={open} onNavigate={() => onOpenChange(false)} />

            {hasActions && (
              <div className="sticky bottom-0 z-20 -mx-6 flex flex-wrap items-center gap-2 border-t bg-background px-6 py-3">
                {woEligible && (
                  <PermissionGate permission="workorder:write">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleCreateWo}
                      disabled={selectedCount === 0}
                      title={selectedCount === 0 ? "Önce birleştirilecek uyumlu kalemleri seç" : undefined}
                      className="gap-1.5 bg-success text-success-foreground shadow-sm hover:bg-success/85"
                    >
                      <Factory className="h-3.5 w-3.5" />
                      İş emri oluştur{selectedCount > 0 ? ` (${selectedCount})` : ""}
                    </Button>
                    <InfoHint text={WO_SELECT_HINT} />
                  </PermissionGate>
                )}
                <PermissionGate permission="order:write">
                  {isEditable && onEdit && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onEdit(order)}
                      className="gap-1.5 bg-info text-info-foreground shadow-sm hover:bg-info/85"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Düzenle
                    </Button>
                  )}
                  {canClose && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setCloseOpen(true)}
                        className="gap-1.5 bg-warning text-white shadow-sm hover:bg-warning/85"
                      >
                        <Lock className="h-3.5 w-3.5" /> Manuel Kapat
                      </Button>
                      <InfoHint text={MANUAL_CLOSE_HINT} />
                    </>
                  )}
                  {isCancellable && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setCancelOpen(true)}
                      className="ml-auto gap-1.5 bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/85"
                    >
                      <Ban className="h-3.5 w-3.5" /> İptal Et
                    </Button>
                  )}
                </PermissionGate>
              </div>
            )}
          </div>
        )}

        <OrderLineCancelDialog
          open={Boolean(cancelLineId)}
          onOpenChange={(o) => !o && setCancelLineId(null)}
          orderId={order?.id ?? null}
          lineId={cancelLineId}
          onCancelled={() => setCancelLineId(null)}
        />

        <OrderCancelDialog
          open={cancelOpen}
          onOpenChange={setCancelOpen}
          orderId={order?.id ?? null}
          orderNumber={order?.orderNumber}
          onCancelled={() => onOpenChange(false)}
        />

        <Dialog
          open={closeOpen}
          onOpenChange={(open) => {
            setCloseOpen(open);
            if (!open) setReason("");
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Siparişi manuel kapat</DialogTitle>
              <DialogDescription>
                Bu işlem siparişi "Tamamlandı" duruma alır ve audit log'a düşer. Sebep zorunludur.
              </DialogDescription>
            </DialogHeader>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Örn: müşteri talebi, fire kabul edildi..."
              autoFocus
            />
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setCloseOpen(false);
                  setReason("");
                }}
              >
                İptal
              </Button>
              <Button
                disabled={!reason.trim() || closeMut.isPending}
                onClick={() => {
                  if (!order) return;
                  closeMut.mutate({ id: order.id, r: reason.trim() });
                }}
              >
                {closeMut.isPending ? "Kapatılıyor..." : "Kapat"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </SheetContent>
    </Sheet>
  );
}
