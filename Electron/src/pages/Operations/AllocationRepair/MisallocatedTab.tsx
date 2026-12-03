import { useCallback, useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AutoLoadMore } from "@/components/data-table/AutoLoadMore";
import { CustomerPickerField } from "@/components/forms/CustomerPickerField";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { buildMoves, MOVES_MAX } from "./misallocated-utils";
import { misallocatedService, type MisallocatedRow, type MisallocationMove } from "./misallocatedService";
import { MisallocatedTable } from "./MisallocatedTable";
import { CandidatePickerDialog } from "./CandidatePickerDialog";
import { MisallocationPreviewDialog } from "./MisallocationPreviewDialog";

export const MISALLOCATED_QUERY_KEY = "misallocated-allocations";

/** Sunucu sayfalamalı list + sonsuz kaydırma (kök: sayfanın PageBody'si). */
function useMisallocatedList(customerId: string | null, scrollRoot: HTMLElement | null) {
  const list = useInfiniteQuery({
    queryKey: [MISALLOCATED_QUERY_KEY, customerId],
    queryFn: ({ pageParam }) => misallocatedService.list({ customerId, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.pagination.hasMore ? last.pagination.nextCursor : null),
    staleTime: 30_000,
  });
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.data) ?? [], [list.data]);
  const { rootRef, sentinelRef } = useInfiniteScroll({
    hasMore: !!list.hasNextPage,
    isLoading: list.isFetchingNextPage,
    onLoadMore: () => void list.fetchNextPage(),
  });
  useEffect(() => rootRef(scrollRoot), [rootRef, scrollRoot]);
  return { list, rows, sentinelRef };
}

/** İşaretli satırlar + çok adaylı satırlarda kullanıcının seçtiği hedef kalem. */
function useSelection() {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [choices, setChoices] = useState<Record<string, string>>({});
  const toggle = useCallback((id: string, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  // Hedef seçmek satırı işaretlemenin niyetidir — seçimden sonra ayrıca kutu tıklatılmaz.
  const choose = useCallback(
    (allocationId: string, orderLineId: string) => {
      setChoices((prev) => ({ ...prev, [allocationId]: orderLineId }));
      toggle(allocationId, true);
    },
    [toggle],
  );
  const clear = useCallback(() => {
    setSelected(new Set());
    setChoices({});
  }, []);
  return { selected, choices, toggle, choose, clear };
}

/**
 * YANLIŞ SİPARİŞE SAYILAN SEVKLER — toplar bir siparişin iş emrinde üretilmiş ama sevkte
 * başka siparişe yazılmış tahsisler. Liste sunucuda süzülür ve sayfalanır (cursor);
 * düzeltme önizlemeden geçer, gerekçe ister, ters kayıtla yapılır.
 * `scrollRoot`: sayfanın TEK kaydırıcısı (PageBody) — sonsuz kaydırmanın kökü.
 */
export function MisallocatedTab({ scrollRoot }: { scrollRoot: HTMLElement | null }) {
  const qc = useQueryClient();
  const [customerId, setCustomerId] = useState<string | null>(null);
  const { selected, choices, toggle, choose, clear } = useSelection();
  const [picking, setPicking] = useState<MisallocatedRow | null>(null);
  const [moves, setMoves] = useState<MisallocationMove[] | null>(null);

  const { list, rows, sentinelRef } = useMisallocatedList(customerId, scrollRoot);
  const pendingMoves = useMemo(() => buildMoves(rows, selected, choices), [rows, selected, choices]);

  const reset = () => {
    clear();
    setMoves(null);
  };

  const refreshList = () => {
    reset();
    void qc.invalidateQueries({ queryKey: [MISALLOCATED_QUERY_KEY] });
  };

  const onApplied = () => {
    refreshList();
    // Düzeltme sipariş defterini ve sevkiyatın sipariş kümesini değiştirir — ilgili yüzeyler tazelenir.
    for (const key of ["allocation-repair", "orders", "shipments", "shipment-detail"]) {
      void qc.invalidateQueries({ queryKey: [key] });
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Toplar bir siparişin iş emrinde üretildiği hâlde sevkte başka bir siparişe sayılmış kayıtlar. Düzeltme
        metreyi asıl siparişe taşır; eski kayıt silinmez, ters kayıtla kapatılır.
      </p>

      <Toolbar
        customerId={customerId}
        onCustomer={(id) => {
          reset();
          setCustomerId(id);
        }}
        count={pendingMoves.length}
        onFix={() => setMoves(pendingMoves)}
      />

      {list.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState filtered={!!customerId} />
      ) : (
        <>
          <MisallocatedTable
            rows={rows}
            selected={selected}
            choices={choices}
            onToggle={toggle}
            onChoose={setPicking}
          />
          <AutoLoadMore
            ref={sentinelRef}
            hasMore={!!list.hasNextPage}
            isFetchingMore={list.isFetchingNextPage}
            count={rows.length}
          />
        </>
      )}

      <CandidatePickerDialog
        row={picking}
        value={picking ? choices[picking.allocationId] : undefined}
        onOpenChange={(o) => !o && setPicking(null)}
        onPick={choose}
      />
      <MisallocationPreviewDialog
        moves={moves}
        onOpenChange={(o) => !o && setMoves(null)}
        onApplied={onApplied}
        onStale={refreshList}
      />
    </div>
  );
}

/** Sabit araç çubuğu: müşteri süzgeci (doğrudan modal) + "Düzelt (N)". */
function Toolbar({
  customerId,
  onCustomer,
  count,
  onFix,
}: {
  customerId: string | null;
  onCustomer: (id: string | null) => void;
  count: number;
  onFix: () => void;
}) {
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 bg-background py-1">
      <div className="w-72">
        <CustomerPickerField value={customerId} onChange={onCustomer} placeholder="Tüm müşteriler" />
      </div>
      {customerId && (
        <Button variant="ghost" size="sm" className="gap-1" onClick={() => onCustomer(null)}>
          <X className="h-4 w-4" /> Süzgeci kaldır
        </Button>
      )}
      <div className="ml-auto flex items-center gap-2">
        {count > MOVES_MAX && (
          <span className="text-xs text-amber-700 dark:text-amber-400">
            Tek seferde en çok {MOVES_MAX} kayıt
          </span>
        )}
        <Button className="gap-1.5" disabled={count === 0 || count > MOVES_MAX} onClick={onFix}>
          <Wrench className="h-4 w-4" /> Düzelt ({count})
        </Button>
      </div>
    </div>
  );
}

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-800 dark:bg-emerald-950/40">
      <CheckCircle2 className="h-5 w-5" />
      <span>
        {filtered ? "Bu müşteride" : "Hiçbir müşteride"} yanlış siparişe sayılmış sevk yok — her top
        üretildiği siparişe sayılıyor.
      </span>
    </div>
  );
}
