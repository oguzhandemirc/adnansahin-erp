import { memo, type ReactNode } from "react";
import { format, isToday, isYesterday } from "date-fns";
import { tr } from "date-fns/locale";
import { Skeleton } from "@/components/ui/skeleton";
import { activitySummary, moduleName } from "@/lib/activity-summary";
import { cn } from "@/lib/utils";
import type { SystemLogListItem } from "@/types/systemLog";

interface Props {
  items: SystemLogListItem[];
  loading: boolean;
  onSelect: (item: SystemLogListItem) => void;
  /** Boş liste metni (arama/filtre bağlamına göre sayfa verir). */
  emptyText?: ReactNode;
}

/** Satırdaki "kim" — kayıt sistem tarafından yazıldıysa "Sistem". */
export function activityUserName(i: Pick<SystemLogListItem, "user">): string {
  return i.user ? i.user.fullName || i.user.username : "Sistem";
}

/** Satırdaki cihaz adı; cihazsız (panel/sistem) kayıtta null. */
export function activityDeviceName(i: Pick<SystemLogListItem, "deviceId" | "deviceName">): string | null {
  if (i.deviceName) return i.deviceName;
  return i.deviceId ? "Tanımsız cihaz" : null;
}

function dayHeading(d: Date): string {
  const full = format(d, "d MMMM yyyy, EEEE", { locale: tr });
  if (isToday(d)) return `Bugün · ${full}`;
  if (isYesterday(d)) return `Dün · ${full}`;
  return full;
}

export function ActivityFeed({ items, loading, onSelect, emptyText }: Props) {
  if (loading && items.length === 0) {
    return (
      <div className="space-y-2 p-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-12 text-center text-sm text-muted-foreground">
        {emptyText ?? "Bu filtrelere uyan kayıt yok. Tarihi genişletip ya da filtreleri temizleyip yeniden deneyin."}
      </div>
    );
  }

  const rows: ReactNode[] = [];
  let lastDay = "";
  for (const item of items) {
    const date = new Date(item.createdAt);
    const day = format(date, "yyyy-MM-dd");
    if (day !== lastDay) {
      lastDay = day;
      rows.push(
        <li key={`gun-${day}-${item.id}`} className="sticky top-0 z-10 border-b bg-muted/80 px-6 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur">
          {dayHeading(date)}
        </li>,
      );
    }
    rows.push(<ActivityRow key={item.id} item={item} onSelect={onSelect} />);
  }
  return <ul className="divide-y">{rows}</ul>;
}

// Perf: React.memo + stabil onSelect(item) → daha fazla yüklendiğinde önceden
// yüklenmiş satırlar yeniden çizilmez.
const ActivityRow = memo(function ActivityRow({
  item,
  onSelect,
}: {
  item: SystemLogListItem;
  onSelect: (item: SystemLogListItem) => void;
}) {
  const date = new Date(item.createdAt);
  const device = activityDeviceName(item);
  const segments = activitySummary(item);

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="grid w-full grid-cols-[3.5rem_minmax(10rem,14rem)_1fr_auto] items-baseline gap-3 px-6 py-2.5 text-left text-sm transition-colors hover:bg-accent/40"
      >
        <span className="tabular-nums text-muted-foreground" title={format(date, "dd.MM.yyyy HH:mm:ss")}>
          {format(date, "HH:mm")}
        </span>
        <span className="min-w-0 truncate">
          <span className="font-medium">{activityUserName(item)}</span>
          {device && <span className="text-muted-foreground"> · {device}</span>}
        </span>
        <span className={cn("min-w-0 break-words", item.action === "DELETE" && "text-destructive")}>
          {segments.map((s, i) =>
            s.strong ? (
              <span key={i} className="font-semibold">{s.text}</span>
            ) : (
              <span key={i} className={s.muted ? "text-xs text-muted-foreground" : undefined}>{s.text}</span>
            ),
          )}
        </span>
        <span className="hidden text-xs text-muted-foreground md:inline">{moduleName(item.tableName)}</span>
      </button>
    </li>
  );
});
