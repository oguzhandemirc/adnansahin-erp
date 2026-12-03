import { Download, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { UnsavedTabInfo } from "./tabs/unsaved-prompt";

/**
 * Güncelleme kapısının "kaydedilmemiş form" parçaları (2026-12-03).
 *
 * Kapı `z-[100]` tam ekran bir katmandır; Radix diyaloğu (`z-50`) onun ALTINDA
 * kalırdı, bu yüzden soru kapının kendi kartında çizilir. Kurulum pencereyi
 * kapatır ve ana süreç o kapanışta soru SORMAZ (`electron/unload-guard.ts`,
 * NSIS ile çakışmasın) — kaybolacak iş burada, kurulumdan ÖNCE söylenir.
 */
export function UnsavedInstallConfirm({
  tabs,
  canDefer,
  onInstall,
  onLater,
}: {
  tabs: UnsavedTabInfo[];
  /** Politika kilidinde panel kullanılamaz: "Sonra" yalnız soruyu kapatır, kapı küçülmez. */
  canDefer: boolean;
  onInstall: () => void;
  onLater: () => void;
}) {
  return (
    <>
      <p className="mb-2 text-sm font-medium">Kaydedilmemiş değişiklikler var</p>
      <p className="mb-2 text-sm text-muted-foreground">
        Güncelleme uygulamayı yeniden başlatır; aşağıdaki değişiklikler kaybolur.
        {canDefer && " “Sonra” derseniz kaydetmek için panele dönersiniz; geri sayım sürer."}
      </p>
      <ul className="mb-4 max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-sm">
        {tabs.map((t, i) => (
          <li key={i}>
            {t.title}
            {t.labels.some(Boolean) ? ` — ${t.labels.filter(Boolean).join(", ")}` : ""}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onLater} autoFocus>
          Sonra
        </Button>
        <Button type="button" variant="destructive" className="flex-1 gap-2" onClick={onInstall}>
          <RefreshCw className="h-4 w-4" />
          Güncellemeyi şimdi kur
        </Button>
      </div>
    </>
  );
}

/** "Sonra" sonrası kapının küçük hâli: paneli KAPATMAZ, geri sayımı ve "Şimdi kur"u taşır. */
export function MinimizedUpdateBar({ remaining, onInstall }: { remaining: string; onInstall: () => void }) {
  return (
    <div
      role="status"
      className="app-no-drag fixed bottom-4 right-4 z-[100] flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 shadow-2xl"
    >
      <Download className="h-4 w-4 shrink-0 text-info" />
      <span className="text-sm">
        Güncelleme <strong className="font-mono tabular-nums">{remaining}</strong> sonra kurulacak — işinizi
        kaydedin.
      </span>
      <Button type="button" size="sm" onClick={onInstall}>
        Şimdi kur
      </Button>
    </div>
  );
}
