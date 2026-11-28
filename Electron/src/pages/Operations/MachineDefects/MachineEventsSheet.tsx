// Makine Hataları — yan panel: seçilen tezgâhın SON HAREKETLERİ (en yeni önce, "Daha fazla" ile cursor).
// Üstte en sık 5 sorun (KK1 + sonradan hata birlikte), görünüm çipleri (Tümü · Yalnız sorunlu · KK1 · Hata).
// Barkoda tıklanınca top detayı (`RollDetailSheet`) açılır — `roll:read` yoksa barkod düz metindir.
import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { cn } from "@/lib/utils";
import { fmtDateTime, fmtInt, fmtNum, fmtPercent } from "@/pages/Reports/_components/formatters";
import { rowLabel, type SourceMachineRow } from "@/pages/Reports/Quality/sourceMachine";
import { RollDetailSheet } from "@/pages/Operations/Rolls/RollDetailSheet";
import { rollService } from "@/pages/Operations/Rolls/service";
import {
  buildEventParams,
  EVENT_TYPE_LABELS,
  EVENT_VIEWS,
  eventRowKey,
  initialEventView,
  machineDefectsApi,
  mergeEventPages,
  rowHasActivity,
  topProblems,
  type EventView,
  type MachineDefectFilters,
  type MachineEvent,
} from "./machineDefects";

interface Props {
  /** Son açılan satır — kapanış animasyonu boyunca içerik dursun diye `open`dan ayrı tutulur. */
  row: SourceMachineRow | null;
  open: boolean;
  range: { dateFrom?: string; dateTo?: string };
  periodLabel: string;
  filters: MachineDefectFilters;
  onClose: () => void;
}

function Barcode({ e, onOpen }: { e: MachineEvent; onOpen: ((rollId: string) => void) | null }) {
  const text = e.barkod ?? "—";
  if (!onOpen || !e.barkod) return <span className="font-mono">{text}</span>;
  return (
    <button type="button" onClick={() => onOpen(e.rollId)} className="font-mono text-primary underline-offset-2 hover:underline" title="Top detayını aç">
      {text}
    </button>
  );
}

function EventRow({ e, onOpenRoll }: { e: MachineEvent; onOpenRoll: ((rollId: string) => void) | null }) {
  const isErr = e.tur === "HATA";
  return (
    <tr className="border-b align-top last:border-0">
      <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-muted-foreground">{fmtDateTime(e.at)}</td>
      <td className="whitespace-nowrap px-2 py-1.5">
        <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", isErr ? "bg-red-500/10 text-red-700 dark:text-red-400" : "bg-sky-500/10 text-sky-700 dark:text-sky-400")}>
          {EVENT_TYPE_LABELS[e.tur]}
        </span>
      </td>
      <td className="whitespace-nowrap px-2 py-1.5"><Barcode e={e} onOpen={onOpenRoll} /></td>
      <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums" title={isErr ? "Hatanın bulunduğu metre noktası" : "KK1 giriş metresi"}>
        {fmtNum(e.metre)} m
      </td>
      <td className={cn("px-2 py-1.5", e.sorunlar.length === 0 && "text-muted-foreground/50")}>{e.sorunlar.length ? e.sorunlar.join(", ") : "Sorun yok"}</td>
      <td className="px-2 py-1.5">
        {e.istasyon || e.kullanici ? (
          <>
            <div className="truncate" title={e.istasyon ?? undefined}>{e.istasyon ?? "—"}</div>
            <div className="truncate text-[11px] text-muted-foreground" title={e.kullanici ?? undefined}>{e.kullanici ?? "—"}</div>
          </>
        ) : <span className="text-muted-foreground/50">—</span>}
      </td>
    </tr>
  );
}

function useMachineEvents(rowKey: string | null, range: Props["range"], filters: MachineDefectFilters, view: EventView) {
  return useInfiniteQuery({
    queryKey: ["machine-defects", "events", rowKey, range.dateFrom, range.dateTo, filters.defectTypeId, filters.onlyProblem, view],
    queryFn: ({ pageParam }) => machineDefectsApi.events(rowKey!, buildEventParams(range, filters, view, pageParam)).then((r) => r.data),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: rowKey !== null,
    staleTime: 30_000,
  });
}

function RowSummary({ row }: { row: SourceMachineRow }) {
  const top = topProblems(row, 5);
  return (
    <div className="space-y-2 border-b pb-3">
      <p className="text-xs text-muted-foreground">
        {fmtInt(row.hamTop)} ham top · {fmtNum(row.girisMetre)} m · KK1 sorunlu {fmtInt(row.kk1SorunluTop)} ({fmtPercent(row.kk1SorunOrani)}) · sonradan hatalı {fmtInt(row.hataliTop)} top ({fmtPercent(row.hataOrani)})
      </p>
      {top.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">En sık sorunlar</span>
          {top.map((d) => (
            <span key={d.defectTypeId ?? d.ad} className="rounded-full border bg-muted/40 px-2 py-0.5 text-xs">
              {d.ad} <span className="tabular-nums text-muted-foreground">{d.adet}</span>
            </span>
          ))}
        </div>
      ) : <p className="text-xs text-muted-foreground">Bu dönemde bu satırda sorun işaretlenmedi.</p>}
    </div>
  );
}

function ViewChips({ view, onView }: { view: EventView; onView: (v: EventView) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Hareket türü">
      {EVENT_VIEWS.map((v) => (
        <button
          key={v.key}
          type="button"
          aria-pressed={view === v.key}
          onClick={() => onView(v.key)}
          className={cn("h-7 rounded-full border px-3 text-xs hover:bg-accent/50", view === v.key && "border-primary bg-primary/10 font-medium text-primary")}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

function EventList({ row, range, filters, view, onOpenRoll }: { row: SourceMachineRow; range: Props["range"]; filters: MachineDefectFilters; view: EventView; onOpenRoll: ((id: string) => void) | null }) {
  const active = rowHasActivity(row);
  const q = useMachineEvents(active ? eventRowKey(row) : null, range, filters, view);
  const items = mergeEventPages(q.data?.pages ?? []);
  if (!active) return <p className="py-8 text-center text-sm text-muted-foreground">Bu dönemde bu tezgâhtan giren top ya da ona bağlanan hata yok.</p>;
  if (q.isLoading) return <p className="py-8 text-center text-sm text-muted-foreground">Hareketler yükleniyor…</p>;
  if (q.isError) return <p className="py-8 text-center text-sm text-destructive">Hareketler alınamadı. Paneli kapatıp yeniden açın.</p>;
  if (items.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">Bu görünümde hareket yok; başka bir çip seçin.</p>;
  return (
    <div className="space-y-2">
      <table className="w-full table-fixed border-collapse text-xs">
        <colgroup><col className="w-[118px]" /><col className="w-[104px]" /><col className="w-[96px]" /><col className="w-[72px]" /><col /><col className="w-[132px]" /></colgroup>
        <thead className="sticky top-0 z-10 bg-background text-left text-muted-foreground shadow-[0_1px_0_hsl(var(--border))]">
          <tr className="border-b">
            <th className="px-2 py-1 font-medium">Tarih</th>
            <th className="px-2 py-1 font-medium">Tür</th>
            <th className="px-2 py-1 font-medium">Barkod</th>
            <th className="px-2 py-1 text-right font-medium">Metre</th>
            <th className="px-2 py-1 font-medium">Sorunlar</th>
            <th className="px-2 py-1 font-medium">İstasyon · kişi</th>
          </tr>
        </thead>
        <tbody>{items.map((e) => <EventRow key={`${e.tur}:${e.id}`} e={e} onOpenRoll={onOpenRoll} />)}</tbody>
      </table>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{items.length} hareket gösteriliyor{q.hasNextPage ? "" : " · hepsi bu"}</span>
        {q.hasNextPage ? (
          <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
            {q.isFetchingNextPage ? "Yükleniyor…" : "Daha fazla"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Satır başına durum: başka tezgâha geçince görünüm ana süzgecin varsayılanına döner (`key`). */
function SheetBody({ row, range, filters, onOpenRoll }: { row: SourceMachineRow; range: Props["range"]; filters: MachineDefectFilters; onOpenRoll: ((id: string) => void) | null }) {
  const [view, setView] = useState<EventView>(() => initialEventView(filters));
  return (
    <>
      <RowSummary row={row} />
      <ViewChips view={view} onView={setView} />
      <div className="min-h-0 flex-1 overflow-auto">
        <EventList row={row} range={range} filters={filters} view={view} onOpenRoll={onOpenRoll} />
      </div>
    </>
  );
}

export function MachineEventsSheet({ row, open, range, periodLabel, filters, onClose }: Props) {
  const [rollId, setRollId] = useState<string | null>(null);
  const canSeeRoll = useRoleAccess().hasPermission("roll:read");
  const rollQuery = useQuery({
    queryKey: ["roll-detail", rollId],
    queryFn: () => rollService.getById(rollId!),
    enabled: rollId !== null,
    staleTime: 30_000,
  });
  return (
    <>
      <Sheet open={open && row !== null} onOpenChange={(o) => !o && onClose()}>
        <SheetContent side="right" className="flex w-full flex-col gap-3 overflow-hidden sm:max-w-3xl">
          <SheetHeader>
            <SheetTitle>{row ? rowLabel(row) : ""} · son hareketler</SheetTitle>
            <SheetDescription>{periodLabel} · en yeni önce</SheetDescription>
          </SheetHeader>
          {row ? <SheetBody key={eventRowKey(row) ?? "none"} row={row} range={range} filters={filters} onOpenRoll={canSeeRoll ? setRollId : null} /> : null}
        </SheetContent>
      </Sheet>
      <RollDetailSheet roll={rollQuery.data?.data ?? null} open={rollId !== null && Boolean(rollQuery.data)} onOpenChange={(o) => !o && setRollId(null)} />
    </>
  );
}
