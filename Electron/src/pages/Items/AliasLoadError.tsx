// Kumaş kartı ad sekmelerinin yükleme hatası: "ad verilmemiş" boş durumundan AYRI.
// Hata boş liste sanılırsa kullanıcı mevcut adı görmeden upsert ile ezer; bu yüzden
// hata varken ekleme satırı da çizilmez (çağıran taraf `q.isSuccess` ile kapılar).
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";

export function AliasLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-xs text-destructive">
      <span>Yüklenemedi</span>
      <InfoHint text="Liste sunucudan alınamadı; bu “ad yok” demek değildir. Yeni ad ekleme, liste gelene kadar kapalı." />
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Tekrar dene
      </Button>
    </div>
  );
}
