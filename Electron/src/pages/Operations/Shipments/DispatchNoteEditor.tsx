import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/components/PermissionGate";
import { cn } from "@/lib/utils";
import { shipmentService } from "./service";

/**
 * İrsaliye açıklaması editörü — sevkiyata KAYITLI serbest not (annotation).
 * Kendi kendine yeter: notu okur, düzenler, "Kaydet" ile yazar. SÜRÜM DOĞURMAZ;
 * belge basılırken canlı çözülür → tekrar baskıda güncel çıkar. Opsiyonel, boş
 * bırakılabilir (uyarı yok). Hem sevkiyat detayında hem irsaliye modalında kullanılır.
 */
export function DispatchNoteEditor({
  shipmentId,
  onSaved,
  compact = false,
}: {
  shipmentId: string;
  /** Kaydedince çağrılır — çağıran ilgili query'lerini (ör. baskı önizlemesi) tazeler. */
  onSaved?: () => void;
  /** Tek satır yüksekliğinde alan (sevkiyat detayının kompakt özeti); varsayılan iki satır. */
  compact?: boolean;
}) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["dispatch-note", shipmentId],
    queryFn: () => shipmentService.getDispatchNote(shipmentId),
    staleTime: 30_000,
  });
  const saved = q.data?.data?.dispatchNote ?? "";

  const [text, setText] = useState(saved);
  useEffect(() => {
    setText(saved);
  }, [saved]);
  const dirty = text.trim() !== saved.trim();

  const mut = useMutation({
    mutationFn: () => shipmentService.setDispatchNote(shipmentId, text.trim() || null),
    onSuccess: () => {
      toast.success("İrsaliye açıklaması kaydedildi.");
      void qc.invalidateQueries({ queryKey: ["dispatch-note", shipmentId] });
      onSaved?.();
    },
  });

  return (
    <PermissionGate
      permission="shipping:write"
      fallback={saved ? <p className="text-xs text-muted-foreground">Açıklama: {saved}</p> : null}
    >
      <NoteField
        compact={compact}
        text={text}
        onText={setText}
        disabled={q.isLoading || mut.isPending}
        dirty={dirty}
        pending={mut.isPending}
        onSave={() => mut.mutate()}
      />
    </PermissionGate>
  );
}

/** Alan + Kaydet. Kompakt hâlde de textarea (input DEĞİL): kayıtlı çok satırlı notun
 *  satır sonları düzenlemede kaybolmasın; fazlası alanın içinde kayar. */
function NoteField({
  compact,
  text,
  onText,
  disabled,
  dirty,
  pending,
  onSave,
}: {
  compact: boolean;
  text: string;
  onText: (v: string) => void;
  disabled: boolean;
  dirty: boolean;
  pending: boolean;
  onSave: () => void;
}) {
  return (
    <div className={cn("flex gap-2", compact ? "min-w-0 flex-1 items-center" : "items-start")}>
      <FileText
        className={cn("shrink-0 text-muted-foreground", compact ? "h-3.5 w-3.5" : "mt-1.5 h-4 w-4")}
        aria-hidden
      />
      <textarea
        value={text}
        maxLength={500}
        rows={compact ? 1 : 2}
        disabled={disabled}
        onChange={(e) => onText(e.target.value)}
        aria-label="İrsaliye açıklaması"
        title={compact && text ? text : undefined}
        placeholder={
          compact
            ? "İrsaliye açıklaması (irsaliyeye basılır)…"
            : "İrsaliye açıklaması (opsiyonel — kaydedilir, irsaliyeye basılır)…"
        }
        className={cn(
          "min-w-0 flex-1 resize-none rounded-md border border-input bg-background text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
          compact ? "h-8 px-2.5 py-1.5 leading-5" : "px-3 py-1.5",
        )}
      />
      <Button
        type="button"
        size="sm"
        variant={dirty ? "default" : "outline"}
        disabled={!dirty || pending}
        onClick={onSave}
        className={cn("shrink-0", compact ? "h-8 px-2.5 text-xs" : "mt-0.5")}
        title="Açıklamayı sevkiyata kaydet (sürüm doğurmaz)"
      >
        {pending ? "…" : "Kaydet"}
      </Button>
    </div>
  );
}
