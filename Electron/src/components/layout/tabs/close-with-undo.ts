import { toast } from "sonner";
import { useTabsStore } from "@/store/tabs";
import type { CloseScope } from "./tab-close";
import { guardTabClose } from "./unsaved-guard";

/** Kullanıcının başlattığı HER sekme kapatmanın tek kapısı (×, orta tık, Ctrl+W, sağ tık menüsü,
 *  "Tümünü kapat", Ctrl+Shift+W). Kapanacaklar arasında kaydedilmemiş formlu sekme varsa önce onay
 *  ister (`unsaved-guard.ts`); ≥2 sekme kapandıysa "Geri al"lı bildirim. Tekli kapatma bildirimsizdir. */
export function closeTabsWithUndo(scope: CloseScope, anchorId?: string | null): void {
  guardTabClose(scope, anchorId ?? null, () => closeNow(scope, anchorId));
}

function closeNow(scope: CloseScope, anchorId?: string | null): void {
  const store = useTabsStore.getState();
  const before = store.lastBulkClose;
  store.closeTabs(scope, anchorId);
  const snap = useTabsStore.getState().lastBulkClose;
  if (!snap || snap === before) return;
  toast(`${snap.closedIds.length} sekme kapatıldı`, {
    id: "tab-bulk-close",
    duration: 6000,
    action: { label: "Geri al", onClick: () => useTabsStore.getState().undoBulkClose() },
  });
}
