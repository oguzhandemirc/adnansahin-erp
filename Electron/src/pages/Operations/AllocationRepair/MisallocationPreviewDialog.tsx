import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { InfoHint } from "@/components/ui/info-hint";
import { Textarea } from "@/components/ui/textarea";
import { useAttemptToken } from "@/lib/attemptToken";
import { orderStatusLabels } from "@/types/enums";
import {
  chunkMovesByShipment,
  errorCode,
  metre,
  REASON_MAX,
  REASON_MIN,
  SHIPMENTS_PER_APPLY,
  STALE_CODES,
} from "./misallocated-utils";
import { misallocatedService, type CorrectionResult, type MisallocationMove } from "./misallocatedService";

interface Props {
  /** Açıkken taşınacak liste; null = kapalı. */
  moves: MisallocationMove[] | null;
  onOpenChange: (open: boolean) => void;
  /** Uygulama başarılı — liste ve sipariş sorguları üst tarafta tazelenir. */
  onApplied: () => void;
  /** Satırlar bu arada değişti (409 ALLOCATION_STALE vb.) — liste tazelenir. */
  onStale: () => void;
}

/**
 * DÜZELTME ÖNİZLEMESİ + ONAY.
 * Önizleme sunucudan gelir (aynı motor, geri sarılan tx) — istemcide tahmin KURULMAZ.
 * `clientToken` diyalog her açıldığında yeni denemeyle doğar; belirsiz hatadan (ağ/5xx)
 * sonraki tekrar denemede AYNI token gider (`useAttemptToken`), kesin 4xx'te yenilenir.
 */
export function MisallocationPreviewDialog({ moves, onOpenChange, onApplied, onStale }: Props) {
  const open = !!moves;
  const [reason, setReason] = useState("");
  const attempt = useAttemptToken();

  // Diyalog açılışı = yeni mantıksal deneme.
  useEffect(() => {
    if (open) {
      attempt.renew();
      setReason("");
    }
  }, [open, attempt]);

  const previewQuery = useQuery({
    queryKey: ["misallocated-preview", moves],
    queryFn: () => misallocatedService.preview(moves ?? []),
    enabled: open,
    staleTime: 0,
  });

  const result = previewQuery.data?.data;
  // PARÇALAMA (2026-12-03 ölçümü): sunucu uygulama isteği başına en çok SHIPMENTS_PER_APPLY
  // sevkiyat kabul eder. Hamleler sevkiyat sınırından bölünür (sevkiyat önizlemeden bilinir),
  // parçalar ARDIŞIK gider, her parça kendi clientToken'ı (ilk parça ana deneme token'ı).
  const chunks = useMemo(
    () =>
      chunkMovesByShipment(moves ?? [], new Map((result?.moves ?? []).map((m) => [m.allocationId, m.shipmentId]))),
    [moves, result],
  );
  const [progress, setProgress] = useState(0);
  const doneParts = useRef(0);

  const apply = useMutation({
    mutationFn: async () => {
      doneParts.current = 0;
      let moved = 0;
      let message: string | undefined;
      for (let i = 0; i < chunks.length; i++) {
        setProgress(i);
        const res = await misallocatedService.apply({
          moves: chunks[i]!,
          reason: reason.trim(),
          clientToken: i === 0 ? attempt.token() : attempt.keyed(`parca-${i}`),
        });
        doneParts.current = i + 1;
        moved += res.data.moves.length;
        message = res.message;
      }
      return { moved, parts: chunks.length, message };
    },
    onSuccess: (r) => {
      attempt.onSuccess();
      toast.success(
        r.parts > 1
          ? `${r.moved} tahsis ${r.parts} parçada asıl siparişine taşındı — sipariş defteri güncellendi`
          : (r.message ?? "Tahsisler asıl siparişine taşındı"),
      );
      onApplied();
    },
    // onError'da hata toast'ı YOK: apiClient zaten basar (EL-17). Yalnız token ve liste durumu.
    onError: (err) => {
      attempt.onFailure(err);
      const done = doneParts.current;
      if (done > 0) {
        // Önceki parçalar YAZILDI: diyalogu kapat, liste tazelensin; kalan satırlar listede durur.
        toast.warning(`${chunks.length} parçanın ${done} tanesi uygulandı — kalan satırları listeden yeniden seçin`);
        onApplied();
        return;
      }
      const code = errorCode(err);
      if (code && STALE_CODES.has(code)) onStale();
    },
  });

  const len = reason.trim().length;
  const ready = !!result && !previewQuery.isError && len >= REASON_MIN && !apply.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !apply.isPending && onOpenChange(o)}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{moves?.length ?? 0} sevk kaydını asıl siparişine taşı</DialogTitle>
          <DialogDescription className="flex items-center gap-1.5">
            Metre asıl siparişe geçer.
            <InfoHint text="Eski kayıt silinmez, ters kayıtla kapatılır. İrsaliyenin yeni sürümü oluşur." />
          </DialogDescription>
        </DialogHeader>

        {previewQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : result ? (
          <PreviewBody result={result} />
        ) : (
          <p className="text-sm text-muted-foreground">Önizleme alınamadı.</p>
        )}

        {chunks.length > 1 && (
          <p className="text-xs text-muted-foreground" data-testid="apply-parts">
            Seçim {chunks.length} parçada sırayla uygulanır (parça başına en çok {SHIPMENTS_PER_APPLY} sevkiyat).
          </p>
        )}

        <ReasonField value={reason} onChange={setReason} length={len} />

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={apply.isPending}>
            Vazgeç
          </Button>
          <Button onClick={() => apply.mutate()} disabled={!ready} className="gap-1.5">
            {apply.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {apply.isPending && chunks.length > 1 ? `Uygulanıyor ${progress + 1}/${chunks.length}` : "Onayla"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReasonField({
  value,
  onChange,
  length,
}: {
  value: string;
  onChange: (v: string) => void;
  length: number;
}) {
  const short = length < REASON_MIN;
  return (
    <div className="space-y-1">
      <Label htmlFor="misallocation-reason">Gerekçe</Label>
      <Textarea
        id="misallocation-reason"
        value={value}
        maxLength={REASON_MAX}
        rows={2}
        placeholder="Ör. toplar SIP-123'ün iş emrinde üretildi, sevkte yanlış siparişe yazıldı"
        onChange={(e) => onChange(e.target.value)}
      />
      <p
        className={`text-xs ${short ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}
        data-testid="reason-counter"
      >
        {short ? `En az ${REASON_MIN} karakter — ${length}/${REASON_MIN}` : `${length}/${REASON_MAX}`}
      </p>
    </div>
  );
}

function statusText(s: CorrectionResult["orders"][number]["before"]): string {
  return `${orderStatusLabels[s.status] ?? s.status}${s.manualClosed ? " (elle kapalı)" : ""}`;
}

function PreviewBody({ result }: { result: CorrectionResult }) {
  const overflowMoves = result.moves.filter((m) => m.exceedsLine);
  return (
    <div className="space-y-3">
      <div className="max-h-48 overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/60 text-xs">
            <tr>
              <th className="px-2 py-1.5 text-left font-medium">Sipariş</th>
              <th className="px-2 py-1.5 text-right font-medium">Gönderilen (önce → sonra)</th>
              <th className="px-2 py-1.5 text-left font-medium">Durum (önce → sonra)</th>
            </tr>
          </thead>
          <tbody>
            {result.orders.map((o) => (
              <tr key={o.orderId} className="border-t" data-testid={`siparis-${o.orderNumber}`}>
                <td className="px-2 py-1.5 font-mono text-xs">{o.orderNumber}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">
                  {metre(o.before.shippedQty)} → <strong>{metre(o.after.shippedQty)}</strong>
                </td>
                <td className="px-2 py-1.5 text-xs">
                  {statusText(o.before)} → <strong>{statusText(o.after)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <MovesTable moves={result.moves} />
      {overflowMoves.length > 0 && (
        <div
          className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs dark:border-amber-800 dark:bg-amber-950/40"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {overflowMoves.length} taşımadan sonra hedef kalemin gönderileni sipariş miktarını aşacak (
            {overflowMoves.map((m) => m.to.orderNumber).join(", ")}). Taşıma yine yapılır; bilgi içindir.
          </span>
        </div>
      )}
    </div>
  );
}

function MovesTable({ moves }: { moves: CorrectionResult["moves"] }) {
  return (
    <div className="max-h-48 overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted/60 text-xs">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">Sevkiyat</th>
            <th className="px-2 py-1.5 text-left font-medium">Çuval</th>
            <th className="px-2 py-1.5 text-right font-medium">Metre</th>
            <th className="px-2 py-1.5 text-left font-medium">Siparişten → siparişe</th>
          </tr>
        </thead>
        <tbody>
          {moves.map((m) => (
            <tr key={m.allocationId} className="border-t">
              <td className="px-2 py-1.5 font-mono text-xs">{m.shipmentNo}</td>
              <td className="px-2 py-1.5 font-mono text-xs">{m.sackNo ?? "—"}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right">{metre(m.qty)}</td>
              <td className="px-2 py-1.5 font-mono text-xs">
                <span className="inline-flex items-center gap-1">
                  {m.from.orderNumber} <ArrowRight className="h-3 w-3" /> {m.to.orderNumber}
                  {m.exceedsLine && (
                    <AlertTriangle className="h-3 w-3 text-amber-600" aria-label="Kalem miktarı aşılıyor" />
                  )}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
