import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useShipmentManualSackCountEnabled } from "@/hooks/usePricingEnabled";

/** Tooltip metni — dışa açık: bekçi DOM'da paragraf OLMADIĞINI ölçer. */
export function sackCountHelpText(systemCount: number): string {
  return (
    `Araca yüklenen gerçek çuval adedi (sistem ${systemCount} çuval kaydı sayıyor). ` +
    "Mal tek çuval kaydına yazılıp birden çok çuvalla gönderiliyorsa fiili sayıyı yazın — irsaliyeye basılır. " +
    "Boş bırakırsanız belgede sistemin saydığı rakam çıkar. Sonradan sevkiyat detayından da düzeltebilirsiniz."
  );
}

/**
 * ARACA YÜKLENEN GERÇEK ÇUVAL ADEDİ — sevk KURULUM anındaki beyan.
 *
 * ⚠️ NEDEN KURULUM ANINDA (2026-09-07 saha açıklaması): yurtiçi sevkte mal
 * çuvallara AYRILMIYOR — tartı gerekmediği için 100 top tek çuval kaydına
 * yazılıp gönderiliyor. Sistem "1 çuval" sayıyor, araca 10 çuval çıkıyor ve bu
 * fark ne ekranda ne İRSALİYEDE görünüyordu. Kamyon yüklenirken sayı bilinir,
 * üç ekran sonra hatırlanmaz.
 *
 * Kompakt (2026-12-03 kullanıcı isteği): Müşteri alanının yanında küçük input;
 * açıklama ⓘ tooltip'inde, sistem sayısı placeholder'da.
 *
 * ⚠️ BURASI YAZMAZ: değeri çağırana verir, kayıt sevkiyat kurulduktan SONRA
 * `setManualSackCount` ile yazılır (ANNOTATION — belge çekirdeğine girmez).
 *
 * Bayrak kapalıysa hiç çizilmez (`shipping.manualSackCountEnabled`).
 */
export function ShipmentSackCountField({
  value,
  onChange,
  /** Sistemin saydığı çuval KAYDI adedi — beyanın neyi düzelttiği görünsün. */
  systemCount,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  systemCount: number;
  invalid: boolean;
}) {
  const enabled = useShipmentManualSackCountEnabled();
  if (!enabled) return null;
  const help = sackCountHelpText(systemCount);

  return (
    <div className="w-32 shrink-0">
      <div className="mb-1 flex items-center gap-1">
        <span className="text-xs font-medium text-muted-foreground">Çuval adedi</span>
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={help}
                className="inline-flex text-muted-foreground hover:text-foreground"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent className="max-w-xs whitespace-normal leading-snug">{help}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <input
        type="number"
        min={1}
        max={9999}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={`sistem: ${systemCount}`}
        aria-label="Araca yüklenen çuval adedi"
        aria-invalid={invalid || undefined}
        className="h-9 w-full rounded-md border bg-background px-2 text-sm"
      />
      {invalid && <p className="mt-1 text-xs text-destructive">1–9999 arası girin.</p>}
    </div>
  );
}
