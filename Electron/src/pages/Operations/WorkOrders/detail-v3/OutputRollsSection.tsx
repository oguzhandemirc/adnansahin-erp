import { useCallback, useEffect, useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { AutoLoadMore } from "@/components/data-table/AutoLoadMore";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { formatNumber } from "@/lib/format";
import { RollDetailSheet } from "@/pages/Operations/Rolls/RollDetailSheet";
import { rollService } from "@/pages/Operations/Rolls/service";
import { workOrderService } from "../service";
import { OutputRollsFilters } from "./OutputRollsFilters";
import { OutputRollsTable } from "./OutputRollsTable";
import { V3Section } from "./V3Section";
import {
  OUTPUT_ROLLS_ANCHOR, QUALITY_LABEL, isMissingEndpoint, sameKeys,
  type OutputNowKey, type OutputQualityKey, type OutputRollsParams, type OutputRollsResult, type OutputSortKey,
} from "./output-rolls";

const PAGE_SIZE = 50;

/** Dışarıdan parti odağı (parti şeridindeki "Çıkan Toplar'da gör"); `nonce` aynı partiye tekrar basışı yakalar. */
export interface OutputRollsFocus {
  batchId: string;
  nonce: number;
}

function SummaryStrip({ data, onBatch }: { data: OutputRollsResult; onBatch: (id: string) => void }) {
  const q = data.applied.quality;
  const scope = sameKeys(q, data.applied.defaultQuality) && q.length > 0 ? q.map((k) => QUALITY_LABEL[k]).join(" + ") : null;
  return (
    <div className="wc-sum" data-testid="output-rolls-summary">
      <span className="big num">
        {data.summary.count} top · {formatNumber(data.summary.exitMeters, 0)} m
      </span>
      {scope && <span className="comp">{scope}</span>}
      {data.summary.byBatch.length > 1 &&
        data.summary.byBatch.map((b) => (
          <button key={b.batchId ?? "none"} type="button" className="chip dim num" onClick={() => onBatch(b.batchId ?? "none")}>
            {b.batchNumber ?? "Partisiz"}: {b.count} top · {formatNumber(b.exitMeters, 0)} m
          </button>
        ))}
    </div>
  );
}

/**
 * İş emri "Çıkan Toplar" bölümü (detay sayfası). Özet şeridi + süzgeçler + tablo;
 * süzme/sıralama/sayfalama/özet sunucuda. Eski sunucuda uç yoksa bölüm HİÇ çizilmez.
 */
/**
 * Detay sayfasının Çıkan Toplar odağı: parti şeridinden ("Çıkan Toplar'da gör" → parti
 * süzgeci + kaydır) ya da yan panelden ("Listeyi aç" → sekme state'i `focusSection`).
 */
export function useOutputRollsFocus(loaded: boolean, locationState: unknown) {
  const [focus, setFocus] = useState<OutputRollsFocus | null>(null);
  const focusSection = (locationState as { focusSection?: string } | null)?.focusSection;
  useEffect(() => {
    if (!loaded || focusSection !== OUTPUT_ROLLS_ANCHOR) return;
    document.getElementById(OUTPUT_ROLLS_ANCHOR)?.scrollIntoView({ block: "start" });
  }, [loaded, focusSection]);
  const focusBatch = useCallback((batchId: string) => setFocus((f) => ({ batchId, nonce: (f?.nonce ?? 0) + 1 })), []);
  return { focus, focusBatch };
}

/** Sunucu listesi (sayfa sayfa) + sonsuz kaydırma; kök = sayfanın tek kaydırıcısı. */
function useOutputRollsList(workOrderId: string, params: OutputRollsParams, sectionRef: { current: HTMLDivElement | null }) {
  const q = useInfiniteQuery({
    queryKey: ["work-order-output-rolls", workOrderId, params],
    queryFn: ({ pageParam }) => workOrderService.getOutputRolls(workOrderId, { ...params, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.data?.nextCursor ?? undefined,
    staleTime: 30_000,
    retry: (n, err) => !isMissingEndpoint(err) && n < 2,
  });
  const first = q.data?.pages[0]?.data;
  const items = q.data?.pages.flatMap((p) => p.data?.items ?? []) ?? [];

  const { rootRef, sentinelRef } = useInfiniteScroll({
    hasMore: Boolean(q.hasNextPage),
    isLoading: q.isFetchingNextPage,
    onLoadMore: () => void q.fetchNextPage(),
  });
  // Tek kaydırıcı: gözlem kökü sayfanın PageBody'si (bölüm kendi kaydırıcısını açmaz).
  const attachRoot = useCallback(
    (el: HTMLDivElement | null) => {
      sectionRef.current = el;
      rootRef(el?.closest<HTMLElement>(".overflow-auto") ?? null);
    },
    [rootRef, sectionRef],
  );
  return { q, first, items, sentinelRef, attachRoot };
}

export function OutputRollsSection({ workOrderId, focus }: { workOrderId: string; focus?: OutputRollsFocus | null }) {
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [quality, setQuality] = useState<OutputQualityKey[] | undefined>(undefined);
  const [now, setNow] = useState<OutputNowKey[]>([]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ by: OutputSortKey; order: "asc" | "desc" }>({ by: "exitAt", order: "asc" });
  const [rollId, setRollId] = useState<string | null>(null);
  const canSeeRoll = useRoleAccess().hasPermission("roll:read");
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const params = { batchIds, quality, now, search, sortBy: sort.by, sortOrder: sort.order, pageSize: PAGE_SIZE };
  const { q, first, items, sentinelRef, attachRoot } = useOutputRollsList(workOrderId, params, sectionRef);

  useEffect(() => {
    if (!focus) return;
    setBatchIds([focus.batchId]);
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focus]);

  const rollQuery = useQuery({
    queryKey: ["roll-detail", rollId],
    queryFn: () => rollService.getById(rollId!),
    enabled: rollId !== null,
    staleTime: 30_000,
  });

  const onSearch = useCallback((s: string) => setSearch(s), []);
  if (q.isError && isMissingEndpoint(q.error)) return null;

  const applied = first?.applied.quality ?? [];
  const toggleQuality = (key: OutputQualityKey) => {
    const next = applied.includes(key) ? applied.filter((k) => k !== key) : [...applied, key];
    // Varsayılana dönünce parametreyi bırak — sunucunun varsayılanı (ayar) geçerli olsun.
    setQuality(first && sameKeys(next, first.applied.defaultQuality) ? undefined : next);
  };
  const onSort = (by: OutputSortKey) =>
    setSort((s) => (s.by === by ? { by, order: s.order === "asc" ? "desc" : "asc" } : { by, order: by === "exitQty" ? "desc" : "asc" }));

  return (
    <div ref={attachRoot} id={OUTPUT_ROLLS_ANCHOR}>
      <V3Section title="Çıkan Toplar" count={first ? `${first.total} top` : undefined}>
        <div className="card info space-y-2">
          {first && <SummaryStrip data={first} onBatch={(id) => setBatchIds([id])} />}
          <OutputRollsFilters
            options={first?.options}
            batchIds={batchIds}
            onBatchIds={setBatchIds}
            quality={applied}
            onToggleQuality={toggleQuality}
            now={now}
            onNow={setNow}
            onSearch={onSearch}
          />
          {q.isError && <div className="text-xs text-destructive">Liste yüklenemedi — sayfayı yenileyin.</div>}
          {q.isLoading && <div className="py-4 text-center text-xs text-muted-foreground">Yükleniyor…</div>}
          {first && items.length === 0 && (
            <div className="py-4 text-center text-xs text-muted-foreground">Bu filtrelerle çıkan top yok.</div>
          )}
          {items.length > 0 && (
            <OutputRollsTable
              items={items}
              sortBy={sort.by}
              sortOrder={sort.order}
              onSort={onSort}
              onOpenRoll={canSeeRoll ? setRollId : null}
            />
          )}
          <AutoLoadMore ref={sentinelRef} hasMore={Boolean(q.hasNextPage)} isFetchingMore={q.isFetchingNextPage} count={items.length} />
        </div>
      </V3Section>
      <RollDetailSheet
        roll={rollQuery.data?.data ?? null}
        open={rollId !== null && Boolean(rollQuery.data)}
        onOpenChange={(o) => !o && setRollId(null)}
      />
    </div>
  );
}
