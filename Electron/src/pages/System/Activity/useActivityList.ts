import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { moduleName } from "@/lib/activity-summary";
import { systemLogService } from "@/services/systemLogService";
import type { SystemLogListItem, SystemLogSearchResult } from "@/types/systemLog";
import { activityListParams, type ActivityFilterState } from "./activity-filter-state";

const PAGE_SIZE = 50;

export type ActivitySearchState =
  | { kind: "none" }
  | { kind: "outdated" }
  | { kind: "notFound"; q: string }
  | { kind: "found"; title: string };

/**
 * Arama sonucunun başlığı. `arama` hiç yoksa sunucu eskidir: `q`'yu tanımaz ve
 * süzülmemiş liste döner — o listeyi göstermek yanıltır, liste boşaltılır.
 */
export function searchState(
  q: string | undefined,
  arama: SystemLogSearchResult | undefined,
  count: { loaded: number; hasMore: boolean },
): ActivitySearchState {
  if (!q) return { kind: "none" };
  if (!arama) return { kind: "outdated" };
  if (arama.eslesen.length === 0) return { kind: "notFound", q: arama.q || q };
  const names = arama.eslesen.map((m) => `${m.label ?? arama.q} · ${moduleName(m.tableName)}`);
  const unique = [...new Set(names)].join(", ");
  return { kind: "found", title: `${unique} — ${count.loaded}${count.hasMore ? "+" : ""} kayıt` };
}

/** Aktivite / Arşiv listesinin ortak sorgusu (aynı filtre, aynı başlık kuralı). */
export function useActivityList(source: "active" | "archive", filters: ActivityFilterState) {
  const query = useInfiniteQuery({
    queryKey: [source === "archive" ? "system-logs-archive" : "system-logs", filters],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const params = {
        ...activityListParams(filters),
        category: "DOMAIN", // AUTH/SYSTEM olayları Sistem Kayıtları sayfasında
        cursor: pageParam,
        limit: PAGE_SIZE,
      };
      return source === "archive" ? systemLogService.listArchive(params) : systemLogService.list(params);
    },
    getNextPageParam: (last) => last.pagination.nextCursor ?? undefined,
    staleTime: 30_000,
  });

  const firstPage = query.data?.pages[0];
  const loaded = useMemo<SystemLogListItem[]>(
    () => query.data?.pages.flatMap((p) => p.data) ?? [],
    [query.data],
  );
  const search = firstPage
    ? searchState(filters.q, firstPage.arama, { loaded: loaded.length, hasMore: !!query.hasNextPage })
    : ({ kind: "none" } as ActivitySearchState);
  const items = search.kind === "outdated" ? [] : loaded;
  return { query, items, search };
}
