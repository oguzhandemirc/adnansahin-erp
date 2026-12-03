import { useCallback, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageShell, PageBody } from "@/components/layout/PageShell";
import { AutoLoadMore } from "@/components/data-table/AutoLoadMore";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { RefreshButton } from "@/components/RefreshButton";
import type { SystemLogListItem } from "@/types/systemLog";
import { ActivityFilters, type ActivityFilterState } from "../Activity/ActivityFilters";
import { ActivityFeed } from "../Activity/ActivityFeed";
import { ActivityDetailSheet } from "../Activity/ActivityDetailSheet";
import { SearchResultBanner, emptyTextFor } from "../Activity/SearchResultBanner";
import { useActivityList } from "../Activity/useActivityList";

const QUERY_KEY = "system-logs-archive";

/** Arşiv Tarama — Aktivite Günlüğü'nün arşiv görünümü (aynı filtre, satır ve detay). */
export function ArchiveSearchPage() {
  const [filters, setFilters] = useState<ActivityFilterState>({});
  const [detailId, setDetailId] = useState<string | null>(null);
  const { query, items, search } = useActivityList("archive", filters);

  // Perf: ActivityFeed'in React.memo'lu satırları için stabil referans.
  const handleSelect = useCallback((item: SystemLogListItem) => setDetailId(item.id), []);

  const { rootRef, sentinelRef } = useInfiniteScroll({
    hasMore: query.hasNextPage,
    isLoading: query.isFetchingNextPage,
    onLoadMore: () => void query.fetchNextPage(),
  });

  return (
    <PageShell>
      <PageHeader
        title="Arşiv Tarama"
        actions={<RefreshButton queryKey={QUERY_KEY} />}
      />
      <ActivityFilters value={filters} onChange={setFilters} />
      <SearchResultBanner state={search} />

      <PageBody ref={rootRef}>
        <ActivityFeed items={items} loading={query.isLoading} onSelect={handleSelect} emptyText={emptyTextFor(search)} />
        {items.length > 0 && (
          <AutoLoadMore
            ref={sentinelRef}
            hasMore={query.hasNextPage}
            isFetchingMore={query.isFetchingNextPage}
            count={items.length}
          />
        )}
      </PageBody>

      <ActivityDetailSheet logId={detailId} onClose={() => setDetailId(null)} source="archive" />
    </PageShell>
  );
}
