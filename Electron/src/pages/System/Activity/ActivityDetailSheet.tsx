import { useQuery } from "@tanstack/react-query";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { systemLogService } from "@/services/systemLogService";
import { labelChanges } from "@/lib/activity-summary";
import { AuditDataBlock } from "@/components/AuditDataBlock";
import type { SystemLogDetail } from "@/types/systemLog";
import { ChangesBlock, ContentCard, DetailSummaryCard, SiblingList, TechnicalBlock, pickReason } from "./ActivityDetailParts";

interface Props {
  logId: string | null;
  onClose: () => void;
  source?: "active" | "archive";
}

// =============================================================================
// AKTİVİTE DETAYI — denetçinin okuduğu sıra: ne oldu (cümle) → kim / tablet /
// ne zaman / kayıt → aynı işlemde başka ne oldu → ne değişti → kaydedilen
// bilgiler (katlı) → teknik ayrıntılar (katlı; kimlikler YALNIZ burada).
// =============================================================================

export function ActivityDetailSheet({ logId, onClose, source = "active" }: Props) {
  const query = useQuery({
    queryKey: ["system-log", source, logId],
    queryFn: () =>
      (source === "archive"
        ? systemLogService.findArchiveById(logId!)
        : systemLogService.findById(logId!)
      ).then((r) => r.data),
    enabled: !!logId,
    staleTime: 60_000,
  });
  const log = query.data;

  // ── AYNI İŞLEMDEKİ DİĞER KAYITLAR (2026-08-19) ──────────────────────────
  // `requestId` bir kaydetme tuşunun ürettiği satırları bağlar.
  // ⚠️ requestId YOKSA sorgu HİÇ atılmaz: null filtre backend'de "filtre yok"
  // anlamına gelir ve alakasız satırlar dönerdi.
  const requestId = log?.requestId ?? null;
  const siblingQuery = useQuery({
    queryKey: ["system-log-siblings", source, requestId],
    queryFn: () =>
      (source === "archive"
        ? systemLogService.listArchive({ requestId: requestId!, limit: 20 })
        : systemLogService.list({ requestId: requestId!, limit: 20 })
      ).then((r) => r.data),
    enabled: !!logId && !!requestId,
    staleTime: 60_000,
  });
  const siblings = (siblingQuery.data ?? []).filter((r) => r.id !== log?.id);

  return (
    <Sheet open={!!logId} onOpenChange={(o) => !o && onClose()}>
      {/* Odak ilk katlı başlığa atlamasın (okuma ekranı; Esc ile kapanır). */}
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <SheetHeader>
          <SheetTitle>Aktivite Detayı</SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-4">
          {query.isLoading ? (
            <>
              <Skeleton className="h-28 w-full" />
              <Skeleton className="h-40 w-full" />
            </>
          ) : log ? (
            <>
              <DetailSummaryCard log={log} />
              <ContentCard log={log} />
              {requestId && <SiblingList siblings={siblings} />}
              <ChangesBlock log={log} reason={pickReason(log.newData)} />
              <SavedData log={log} />
              <TechnicalBlock log={log} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Bu kayıt artık bulunamıyor.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * Kaydedilen bilgiler — ham yükün okunur hâli. "Ne değişti" varsa KATLI durur
 * (günlük okumada gürültü); yoksa açık gelir, çünkü yeni kayıtta neyin yazıldığını
 * yalnız burası söyler.
 * ⚠️ `tableName` bağlam OLARAK geçer: bazı enum değerleri iki enum'da çelişir
 * (`PURCHASE` fatura türü ↔ fiyat türü); yalnız `TABLO.alan` çifti ayırır.
 */
function SavedData({ log }: { log: SystemLogDetail }) {
  const hasChanges = labelChanges(log.changes, log.refLabels).length > 0;
  // İçerik kartı (etiket içeriği / kesilen parça) aynı bilgiyi zaten okunur
  // gösteriyorsa ham yük katlı gelir — tekrar gürültüsü olmasın.
  const nd = log.newData ?? {};
  const hasContent = !!(nd.labelContent || nd.childRoll || log.guncel);
  if (!log.oldData && !log.newData) return null;
  return (
    <details className="rounded-md border bg-card/20 p-2" open={!hasChanges && !hasContent}>
      <summary className="cursor-pointer text-xs uppercase tracking-wider text-muted-foreground">
        Kaydedilen bilgiler
      </summary>
      <div className="mt-2 space-y-3">
        <AuditDataBlock
          title="Önceki"
          data={log.oldData}
          tableName={log.tableName}
          refLabels={log.refLabels}
        />
        <AuditDataBlock
          title="Yeni"
          data={log.newData}
          tableName={log.tableName}
          refLabels={log.refLabels}
        />
      </div>
    </details>
  );
}
