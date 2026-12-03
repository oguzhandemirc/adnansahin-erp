import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { AuditChangeList } from "@/components/AuditChangeList";
import { ACTION_NAMES, activitySummary, labelChanges, moduleName, summaryFromData, type SummarySegment } from "@/lib/activity-summary";
import { cn } from "@/lib/utils";
import { lowerTr } from "@/lib/tr-case";
import type { SystemLogDetail, SystemLogListItem } from "@/types/systemLog";
import { activityDeviceName, activityUserName } from "./ActivityFeed";
import { auditKindLabel } from "./labels";

/** Parçalı cümleyi basar (kayıt numarası kalın). */
export function Sentence({ segments, className }: { segments: SummarySegment[]; className?: string }) {
  return (
    <span className={className}>
      {segments.map((s, i) => (s.strong ? <strong key={i} className="font-semibold">{s.text}</strong> : <span key={i}>{s.text}</span>))}
    </span>
  );
}

/** Detay kaydının cümlesi — detay ucu `ozet` taşımaz, ham yükten kurulur. */
export function detailSegments(log: SystemLogDetail): SummarySegment[] {
  // Ham yük varsa ondan (notlar kesilmeden), yoksa liste özetinden.
  const summary = log.newData || log.oldData ? summaryFromData(log.newData, log.oldData) : log.ozet;
  return activitySummary({ ...log, ozet: summary });
}

/** Üst kart: cümle + kim / tablet / ne zaman / kayıt / işlem. */
export function DetailSummaryCard({ log }: { log: SystemLogDetail }) {
  const device = activityDeviceName(log);
  const recordText = log.recordLabel
    ? `${log.recordLabel} (${moduleName(log.tableName)})`
    : `Numarası olmayan ${lowerTr(moduleName(log.tableName))} kaydı`;
  // Elle yazılmış audit yükünün `kind`ı (ör. sevkiyat SET_ORDERS) → "ne yapıldı".
  const kindText = auditKindLabel(log.tableName, log.newData);
  return (
    <div className="space-y-3 rounded-md border bg-card/40 p-3 text-sm">
      <Sentence
        segments={detailSegments(log)}
        className={cn("block text-base leading-snug", log.action === "DELETE" && "text-destructive")}
      />
      <div className="space-y-1.5">
        <Row label="Kim">{activityUserName(log)}</Row>
        {device && <Row label="Tablet">{device}</Row>}
        <Row label="Ne zaman">{format(new Date(log.createdAt), "d MMMM yyyy, EEEE HH:mm:ss", { locale: tr })}</Row>
        <Row label="Kayıt">{recordText}</Row>
        <Row label="İşlem">{ACTION_NAMES[log.action] ?? "Diğer"}</Row>
        {kindText && <Row label="Ne yapıldı">{kindText}</Row>}
      </div>
    </div>
  );
}

/** Aynı kaydetme tuşunun ürettiği diğer satırlar — numaralı, cümleyle. */
export function SiblingList({ siblings }: { siblings: SystemLogListItem[] }) {
  if (siblings.length === 0) return null;
  // ⚠️ SIRA VAADİ YOK: satırlar aynı transaction'da, aynı `createdAt` ile yazılır;
  // "önce şu oldu" denemez, yalnız "aynı işlem" denir.
  return (
    <div className="rounded-md border bg-card/40 p-3">
      <div className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
        Aynı işlemde ({siblings.length} kayıt daha)
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {siblings.map((s) => (
          <li key={s.id}>
            <Sentence segments={activitySummary(s)} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** "Ne değişti" — teknik alanlar çıkarılmış, kimlikler adlandırılmış. */
export function ChangesBlock({ log, reason }: { log: SystemLogDetail; reason: string | null }) {
  const changes = labelChanges(log.changes, log.refLabels);
  if (changes.length === 0) {
    if (log.action !== "UPDATE") return null;
    return (
      <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        Bu eski kayıtta neyin değiştiği tutulmamış. Kaydedilen bilgiler aşağıda.
      </div>
    );
  }
  return (
    <div className="rounded-md border bg-card/40 p-3">
      <div className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">Ne değişti</div>
      <AuditChangeList changes={changes} />
      {reason && (
        <div className="mt-2 border-t pt-2 text-sm">
          <span className="text-muted-foreground">Gerekçe: </span>
          {reason}
        </div>
      )}
    </div>
  );
}

/** Yazılımcı/destek için: kimlikler ve kodlar. Varsayılan KATLI. */
export function TechnicalBlock({ log }: { log: SystemLogDetail }) {
  return (
    <details className="rounded-md border bg-card/20 p-2">
      <summary className="cursor-pointer text-xs uppercase tracking-wider text-muted-foreground">
        Teknik ayrıntılar
      </summary>
      <div className="mt-2 space-y-1 font-mono text-[11px] text-muted-foreground">
        <Row label="Kayıt kimliği">{log.recordId}</Row>
        <Row label="Tablo kodu">{log.tableName}</Row>
        {log.requestId && <Row label="İşlem no">{log.requestId}</Row>}
        {log.deviceId && <Row label="Cihaz kimliği">{log.deviceId}</Row>}
        {log.ipAddress && <Row label="IP adresi">{log.ipAddress}</Row>}
      </div>
    </details>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="w-24 shrink-0 font-sans text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </div>
  );
}

/** `newData` içindeki gerekçe alanını bulur — çağrı noktaları farklı ad kullanıyor. */
export function pickReason(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  for (const k of ["reason", "sebep", "cancelReason", "reissueReason", "voidReason"]) {
    const v = d[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}
