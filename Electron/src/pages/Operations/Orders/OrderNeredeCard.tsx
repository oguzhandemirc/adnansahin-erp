import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { OrderStatus } from "@/types/enums";
import { NeredeCell } from "./OrderNeredeCells";
import { orderSevkCardText } from "./order-cell-text";
import { orderService } from "./service";
import type { OrderNeredeProgress, OrderNeredeProgressWo } from "./types";

/** İşi süren (ya da henüz başlanmamış) bir iş emri: başlık + sunucunun cümleleri + küçük gri son hareket. */
export function NeredeProgressWoRow({ wo }: { wo: OrderNeredeProgressWo }) {
  const subtitle = [wo.itemName, wo.colorName].filter(Boolean).join(" · ");
  return (
    <li data-testid="nerede-wo" className="space-y-0.5">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-sm font-semibold">{wo.workOrderNumber}</span>
        {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
      </div>
      <ul className="space-y-0.5 text-sm">
        {wo.lines.map((l, i) => (
          <li
            key={`${l.kind}-${i}`}
            className={cn(l.kind === "FASON" && "text-warning", l.kind === "NOT_STARTED" && "text-muted-foreground")}
          >
            {l.text}
          </li>
        ))}
      </ul>
      {wo.lastMovementText && (
        <div className="text-xs text-muted-foreground">Son hareket: {wo.lastMovementText}</div>
      )}
    </li>
  );
}

function ProgressBody({ progress }: { progress: OrderNeredeProgress }) {
  return (
    <>
      {progress.text && (
        <div data-testid="nerede-progress-text" className="text-sm font-medium">
          {progress.text}
        </div>
      )}
      {progress.workOrders.length > 0 && (
        <ul className="space-y-2">
          {progress.workOrders.map((wo) => (
            <NeredeProgressWoRow key={wo.id} wo={wo} />
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * Sipariş detayında "Nerede?" — yalnız BİTMEMİŞ iş (fasonda · aşamada), cümleler sunucudan (`progress`).
 * Depodaki hazır top burada gösterilmez (depo miktarı Kapsama tablosunda). Sipariş başına TEK istek
 * (`GET /api/orders/:id/nerede`). Eski sunucuda `progress` yoksa yalnız "Nerede?" rozeti + sevk satırı;
 * uç hiç yoksa kart çizilmez.
 */
export function OrderNeredeCard({
  orderId,
  status,
  open,
  showSevk = true,
}: {
  orderId: string;
  /** Onaysız/iptal siparişte sunucu cümlesi yerine durum etiketi yazılır (`orderSevkCardText`). */
  status: OrderStatus;
  open: boolean;
  /** "Müşteriye: …" sevk satırı. Sevk miktarını zaten yazan yüzey (sipariş yan paneli künyesi) `false` geçer. */
  showSevk?: boolean;
}) {
  const q = useQuery({
    queryKey: ["orders", "nerede", orderId],
    // Bilgi kartı: eski sunucuda (uç yok) ya da hata anında kart çizilmez, panel akışı bozulmaz.
    queryFn: () => orderService.getNerede(orderId).catch(() => null),
    enabled: open && !!orderId,
    staleTime: 30_000,
  });
  const data = q.data?.data ?? null;
  if (!data) return null;
  return (
    <Card data-testid="order-nerede-card">
      <CardContent className="space-y-2 p-3">
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin className="h-3.5 w-3.5" /> Nerede?
          {data.progress && data.nerede.overdueText && (
            <Badge variant="destructive" className="text-xs" data-testid="nerede-overdue">
              {data.nerede.overdueText}
            </Badge>
          )}
        </div>
        {data.progress ? <ProgressBody progress={data.progress} /> : <NeredeCell order={data} />}
        {showSevk && (
          <div data-testid="nerede-sevk" className="text-xs">
            {orderSevkCardText({ status, sevk: data.sevk })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
