import { useCallback, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageShell, PageBody } from "@/components/layout/PageShell";
import { AutoLoadMore } from "@/components/data-table/AutoLoadMore";
import { useInfiniteScroll } from "@/hooks/useInfiniteScroll";
import { RefreshButton } from "@/components/RefreshButton";
import { ListExportMenu } from "@/components/data-table/ListExportMenu";
import type { ExportColumn } from "@/lib/list-export";
import { safeFormat } from "@/lib/format";
import { ACTION_NAMES, activitySummaryText, moduleName } from "@/lib/activity-summary";
import type { SystemLogListItem } from "@/types/systemLog";
import { ActivityFilters, type ActivityFilterState } from "./ActivityFilters";
import { ActivityFeed, activityDeviceName, activityUserName } from "./ActivityFeed";
import { ActivityDetailSheet } from "./ActivityDetailSheet";
import { SearchResultBanner, emptyTextFor } from "./SearchResultBanner";
import { useActivityList } from "./useActivityList";

const QUERY_KEY = "system-logs";

// Dışa aktarım sütunları — ekrandaki satırın düz tablo karşılığı. "Özet" satırda
// okunan cümlenin AYNISI; "Kayıt" numaradır (barkod / çuval / belge no), kimlik değil.
const ACTIVITY_EXPORT_COLUMNS: ExportColumn<SystemLogListItem>[] = [
  { label: "Tarih / Saat", value: (i) => safeFormat(i.createdAt, "dd.MM.yyyy HH:mm:ss") },
  { label: "Kullanıcı", value: activityUserName },
  { label: "Tablet", value: (i) => activityDeviceName(i) ?? "" },
  { label: "Modül", value: (i) => moduleName(i.tableName) },
  { label: "İşlem", value: (i) => ACTION_NAMES[i.action] ?? i.action },
  { label: "Kayıt", value: (i) => i.recordLabel ?? "" },
  { label: "Özet", value: (i) => activitySummaryText(i) },
];

export function ActivityPage() {
  const [filters, setFilters] = useState<ActivityFilterState>({});
  const [detailId, setDetailId] = useState<string | null>(null);
  const { query, items, search } = useActivityList("active", filters);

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
        title="Aktivite Günlüğü"
        actions={
          <>
            <RefreshButton queryKey={QUERY_KEY} />
            <ListExportMenu
              name="Aktivite Günlüğü"
              rows={items}
              columns={ACTIVITY_EXPORT_COLUMNS}
              notes={[
                // ⚠️ Akış TEMBEL yüklenir (sonsuz kaydırma). Bunu yazmazsak indirilen
                // dosya "hepsi buymuş" gibi okunur — sessiz kırpma en tehlikeli hatadır.
                `Yalnız ekrana yüklenen ${items.length} kayıt — daha fazlası için listeyi aşağı kaydırarak genişletin.`,
                "Arama ve filtreler (tarih / kullanıcı / tablet / modül / işlem) dosyaya birebir yansır.",
                "Eski/yeni değerlerin tam dökümü dosyaya girmez — satırın detay panelinde görülür.",
              ]}
            />
          </>
        }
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

      <ActivityDetailSheet logId={detailId} onClose={() => setDetailId(null)} />
    </PageShell>
  );
}
