import { Search } from "lucide-react";
import { Callout } from "@/components/ui/callout";
import type { ActivitySearchState } from "./useActivityList";

/** Arama sonucu başlığı — "T031226H0028 · Top — 14 kayıt" / "'X' bulunamadı". */
export function SearchResultBanner({ state }: { state: ActivitySearchState }) {
  if (state.kind === "none") return null;
  if (state.kind === "outdated") {
    return (
      <div role="alert" className="border-b px-6 py-2">
        <Callout tone="warning">Sunucu güncel değil, arama için sunucunun güncellenmesi gerekiyor.</Callout>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 border-b px-6 py-2 text-sm">
      <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
      {state.kind === "notFound" ? (
        <span>
          <span className="font-semibold">'{state.q}'</span> bulunamadı
        </span>
      ) : (
        <span className="font-semibold">{state.title}</span>
      )}
    </div>
  );
}

/** Boş liste metni — aramada numarayı, aksi hâlde filtreyi işaret eder. */
export function emptyTextFor(state: ActivitySearchState): string | undefined {
  if (state.kind === "outdated") return "Arama yapılamadı. Sunucu güncellenince yeniden deneyin.";
  if (state.kind === "notFound") return "Bu numarayla bir kayıt bulunamadı. Numarayı tam ve eksiksiz yazdığınızdan emin olun.";
  if (state.kind === "found") return "Bu kayıtta seçilen tarih ve filtrelere uyan hareket yok.";
  return undefined;
}
