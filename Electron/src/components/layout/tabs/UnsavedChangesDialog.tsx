import { useEffect, useRef, useSyncExternalStore } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { hasAnyUnsaved } from "./unsaved-changes";
import {
  answerUnsavedRequest,
  getUnsavedRequest,
  subscribeUnsavedRequest,
  type UnsavedRequest,
  type UnsavedTabInfo,
} from "./unsaved-guard";

function quoted(labels: string[]): string {
  const named = labels.filter(Boolean);
  return named.length ? named.map((l) => `“${l}”`).join(", ") : "Bu sekmedeki form";
}

function navigateText(labels: string[]): string {
  return `${quoted(labels)} kaydedilmedi. Bu sekmede başka sayfaya geçerseniz değişiklikler kaybolur. Sayfayı yeni sekmede açarsanız form olduğu gibi kalır.`;
}

function tabLine(t: UnsavedTabInfo): string {
  const named = t.labels.filter(Boolean);
  return named.length ? `${t.title} — ${named.join(", ")}` : t.title;
}

/**
 * Kaydedilmemiş değişiklik sorusu — TabHost'ta TEK kopya (sekme dışında, global
 * modal: Esc Radix'te ⇒ Vazgeç). Pencere kapanışı/yenilemesi için `beforeunload`
 * da burada kurulur; Electron'da onu ana süreçteki `will-prevent-unload` sorusu
 * karşılar (`electron/main.ts`), yoksa pencere sessizce kapanmazdı.
 */
export function UnsavedChangesDialog() {
  const request = useSyncExternalStore(subscribeUnsavedRequest, getUnsavedRequest);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasAnyUnsaved()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // Sunucu ayrılırken bekleyen soru askıda kalmasın.
  useEffect(() => () => answerUnsavedRequest("cancel"), []);

  return (
    <Dialog open={request != null} onOpenChange={(open) => !open && answerUnsavedRequest("cancel")}>
      {request && (
        <DialogContent
          className="max-w-lg"
          onOpenAutoFocus={(e) => {
            // Yerinde gezinmede odak veriyi KORUYAN seçenekte; kapatmada Vazgeç'te.
            e.preventDefault();
            (request.kind === "navigate" ? primaryRef : cancelRef).current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Kaydedilmemiş değişiklikler var</DialogTitle>
            <DialogDescription>{describe(request)}</DialogDescription>
          </DialogHeader>
          {request.kind === "close" && request.tabs.length > 1 && (
            <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
              {request.tabs.map((t, i) => (
                <li key={i}>{tabLine(t)}</li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button ref={cancelRef} variant="outline" onClick={() => answerUnsavedRequest("cancel")}>
              Vazgeç
            </Button>
            {request.kind === "navigate" ? (
              <>
                <Button variant="destructive" onClick={() => answerUnsavedRequest("discard")}>
                  Değişiklikleri at ve geç
                </Button>
                <Button ref={primaryRef} onClick={() => answerUnsavedRequest("new-tab")}>
                  Yeni sekmede aç
                </Button>
              </>
            ) : (
              <Button variant="destructive" onClick={() => answerUnsavedRequest("discard")}>
                Kapat
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}

function describe(request: UnsavedRequest): string {
  if (request.kind === "navigate") return navigateText(request.labels);
  if (request.tabs.length === 1) {
    const t = request.tabs[0]!;
    const what = t.labels.some(Boolean) ? quoted(t.labels) : "form";
    return `“${t.title}” sekmesinde ${what} kaydedilmedi. Sekmeyi kapatırsanız değişiklikler kaybolur.`;
  }
  return `${request.tabs.length} sekmede kaydedilmemiş değişiklik var. Kapatırsanız aşağıdaki değişiklikler kaybolur.`;
}
