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
} from "./unsaved-prompt";

function quoted(labels: string[]): string {
  const named = labels.filter(Boolean);
  return named.length ? named.map((l) => `“${l}”`).join(", ") : "Bu sekmedeki form";
}

function tabLine(t: UnsavedTabInfo): string {
  const named = t.labels.filter(Boolean);
  return named.length ? `${t.title} — ${named.join(", ")}` : t.title;
}

/** Soru türüne göre metin + onay düğmesi. "discard" her türde veriyi atan onaydır. */
function describe(request: UnsavedRequest): { text: string; confirm: string; list?: UnsavedTabInfo[] } {
  switch (request.kind) {
    case "navigate":
      return {
        text: `${quoted(request.labels)} kaydedilmedi. Bu sekmede başka sayfaya geçerseniz değişiklikler kaybolur. Sayfayı yeni sekmede açarsanız form olduğu gibi kalır.`,
        confirm: "Değişiklikleri at ve geç",
      };
    case "leave":
      return {
        text: `${quoted(request.labels)} kaydedilmedi. Geri giderseniz değişiklikler kaybolur.`,
        confirm: "Değişiklikleri at ve geç",
      };
    case "dismiss":
      return {
        text: `${quoted(request.labels)} kaydedilmedi. Formu kapatırsanız değişiklikler kaybolur.`,
        confirm: "Değişiklikleri at ve kapat",
      };
    case "close": {
      if (request.tabs.length === 1) {
        const t = request.tabs[0]!;
        const what = t.labels.some(Boolean) ? quoted(t.labels) : "form";
        return {
          text: `“${t.title}” sekmesinde ${what} kaydedilmedi. Sekmeyi kapatırsanız değişiklikler kaybolur.`,
          confirm: "Kapat",
        };
      }
      return {
        text: `${request.tabs.length} sekmede kaydedilmemiş değişiklik var. Kapatırsanız aşağıdaki değişiklikler kaybolur.`,
        confirm: "Kapat",
        list: request.tabs,
      };
    }
    case "logout":
      return {
        text: "Çıkış yaparsanız açık sekmelerin hepsi kapanır ve aşağıdaki kaydedilmemiş değişiklikler kaybolur.",
        confirm: "Çıkış yap",
        list: request.tabs,
      };
    case "install":
      return {
        text: "Güncelleme uygulamayı yeniden başlatır; aşağıdaki kaydedilmemiş değişiklikler kaybolur. Önce kaydetmek için “Sonra” deyin.",
        confirm: "Güncellemeyi şimdi kur",
        list: request.tabs,
      };
  }
}

/**
 * Kaydedilmemiş değişiklik sorusu — TabHost'ta TEK kopya (sekme dışında, global
 * modal: Esc Radix'te ⇒ Vazgeç). Pencere kapanışı/yenilemesi için `beforeunload`
 * da burada kurulur; Electron'da onu ana süreçteki `will-prevent-unload` sorusu
 * karşılar (`electron/unload-guard.ts`), yoksa pencere sessizce kapanmazdı.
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

  const d = request ? describe(request) : null;
  return (
    <Dialog open={request != null} onOpenChange={(open) => !open && answerUnsavedRequest("cancel")}>
      {request && d && (
        <DialogContent
          className="max-w-lg"
          onOpenAutoFocus={(e) => {
            // Yerinde gezinmede odak veriyi KORUYAN seçenekte; diğerlerinde Vazgeç/Sonra'da.
            e.preventDefault();
            (request.kind === "navigate" ? primaryRef : cancelRef).current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Kaydedilmemiş değişiklikler var</DialogTitle>
            <DialogDescription>{d.text}</DialogDescription>
          </DialogHeader>
          {d.list && (
            <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
              {d.list.map((t, i) => (
                <li key={i}>{tabLine(t)}</li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button ref={cancelRef} variant="outline" onClick={() => answerUnsavedRequest("cancel")}>
              {request.kind === "install" ? "Sonra" : request.kind === "dismiss" ? "Formda kal" : "Vazgeç"}
            </Button>
            <Button variant="destructive" onClick={() => answerUnsavedRequest("discard")}>
              {d.confirm}
            </Button>
            {request.kind === "navigate" && (
              <Button ref={primaryRef} onClick={() => answerUnsavedRequest("new-tab")}>
                Yeni sekmede aç
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
