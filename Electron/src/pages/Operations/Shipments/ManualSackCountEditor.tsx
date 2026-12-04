import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PermissionGate } from "@/components/PermissionGate";
import { cn } from "@/lib/utils";
import { useShipmentManualSackCountEnabled } from "@/hooks/usePricingEnabled";
import { shipmentService } from "./service";

/**
 * "Araca yüklenen çuval adedi" — operatörün beyanı.
 *
 * Neden var: sahada 10 çuval gönderilse bile hepsi tek bir çuval kaydının içine
 * yazılıyor. Sistemin saydığı adet o yüzden fiziksel gerçeği vermiyor ve
 * irsaliyede "1 çuval" yazan bir araç 10 çuvalla yola çıkıyor.
 *
 * `DispatchNoteEditor` ile AYNI KATMAN (annotation): sürüm doğurmaz, her an
 * düzenlenebilir, belge basılırken canlı çözülür.
 *
 * ⚠️ Bayrak kapalıyken HİÇ ÇİZİLMEZ. Backend de yazmayı reddediyor — UI'da
 * gizlemek tek başına yetmez, alan doğrudan uçtan da doldurulabilirdi.
 *
 * ⚠️ Boş bırakılabilir: beyan yoksa belge bugünkü gibi basılır (yalnız sistemin
 * saydığı rakam). Operatörü tıkamamak bilinçli — acele bir sevkte bir alan daha
 * doldurmak zorunda kalmasın.
 */
export function ManualSackCountEditor({
  shipmentId,
  systemCount,
  value,
  onSaved,
  compact = false,
}: {
  shipmentId: string;
  /** Sistemin saydığı çuval KAYDI adedi — karşılaştırma için gösterilir. */
  systemCount: number;
  /** Kayıtlı beyan (null = beyan yok). */
  value: number | null;
  onSaved?: () => void;
  /** Tek satır (sevkiyat detayının kompakt künyesi): açıklama metni baloncuğa iner. */
  compact?: boolean;
}) {
  const enabled = useShipmentManualSackCountEnabled();
  const qc = useQueryClient();
  const [text, setText] = useState(value == null ? "" : String(value));

  useEffect(() => {
    setText(value == null ? "" : String(value));
  }, [value]);

  const parsed = text.trim() === "" ? null : Number.parseInt(text.trim(), 10);
  const gecersiz = text.trim() !== "" && (!Number.isFinite(parsed) || parsed! < 1 || parsed! > 9999);
  const dirty = !gecersiz && parsed !== value;

  const mut = useMutation({
    mutationFn: () => shipmentService.setManualSackCount(shipmentId, parsed),
    onSuccess: () => {
      toast.success(parsed == null ? "Çuval adedi beyanı kaldırıldı." : "Çuval adedi kaydedildi.");
      void qc.invalidateQueries({ queryKey: ["shipment", shipmentId] });
      // Tam-sayfa detay ve irsaliye modalı bu anahtardan okur; tazelenmezse kayıttan
      // sonra `value` eski kalır ve "Kaydet" etkin görünmeye devam ederdi.
      void qc.invalidateQueries({ queryKey: ["shipment-detail", shipmentId] });
      void qc.invalidateQueries({ queryKey: ["shipments"] });
      onSaved?.();
    },
  });

  if (!enabled) return null;

  const onSave = () => mut.mutate();
  if (compact) {
    return <CompactSackCount {...{ text, onText: setText, systemCount, invalid: gecersiz, dirty, onSave }} pending={mut.isPending} />;
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Package className="h-3.5 w-3.5" />
        Araca yüklenen çuval adedi
      </div>
      <div className="flex items-center gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ""))}
          placeholder={String(systemCount)}
          inputMode="numeric"
          className="h-8 w-24"
          aria-label="Araca yüklenen çuval adedi"
        />
        <span className="text-xs text-muted-foreground">
          sistemde <b className="font-mono">{systemCount}</b> kayıt
        </span>
        <PermissionGate permission="shipping:write">
          <Button
            size="sm"
            variant="outline"
            disabled={!dirty || mut.isPending}
            onClick={() => mut.mutate()}
          >
            Kaydet
          </Button>
        </PermissionGate>
      </div>
      {gecersiz ? (
        <p className="text-xs text-destructive">1 ile 9999 arasında bir sayı girin.</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Boş bırakılırsa belgede yalnız sistemin saydığı rakam çıkar.
        </p>
      )}
    </div>
  );
}

/** Tek satırlık hâl (sevkiyat detayının kompakt özeti); açıklama metni baloncukta. */
function CompactSackCount({
  text,
  onText,
  systemCount,
  invalid,
  dirty,
  pending,
  onSave,
}: {
  text: string;
  onText: (v: string) => void;
  systemCount: number;
  invalid: boolean;
  dirty: boolean;
  pending: boolean;
  onSave: () => void;
}) {
  return (
    <div
      className="flex shrink-0 items-center gap-1.5 text-xs"
      title="Araca fiilen yüklenen çuval adedi. Boş bırakılırsa belgede yalnız sistemin saydığı rakam çıkar."
    >
      <Package className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      <span className="text-muted-foreground">Araca yüklenen çuval</span>
      <Input
        value={text}
        onChange={(e) => onText(e.target.value.replace(/[^\d]/g, ""))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && dirty && !pending) onSave();
        }}
        placeholder={String(systemCount)}
        inputMode="numeric"
        className={cn("h-8 w-16 text-xs", invalid && "border-destructive")}
        aria-label="Araca yüklenen çuval adedi"
        aria-invalid={invalid || undefined}
      />
      <span className="text-muted-foreground">
        sistemde <b className="font-mono">{systemCount}</b>
      </span>
      <PermissionGate permission="shipping:write">
        <Button
          size="sm"
          variant={dirty ? "default" : "outline"}
          className="h-8 px-2.5 text-xs"
          disabled={!dirty || pending}
          onClick={onSave}
        >
          Kaydet
        </Button>
      </PermissionGate>
      {invalid && <span className="text-destructive">1–9999 arası</span>}
    </div>
  );
}
