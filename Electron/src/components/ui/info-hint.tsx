import { useRef, useState } from "react";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * ⓘ ikonu → üstüne gelince / klavye odağında açılan kısa açıklama balonu.
 * Sade ekran kuralı (2026-12-03): uzun açıklama ve uyarı ayrıntısı ekranda
 * paragraf olarak durmaz, bu ikonun arkasına girer. Metin erişilebilir ad
 * olarak da taşınır (ekran okuyucu + test `getByRole("button", { name })`).
 *
 * ⚠️ Programatik odakta AÇILMAZ: diyalog açılınca odak ilk düğmeye (çoğu kez
 * bu ikon) düşer; balon kendiliğinden açılıp başlığı örtüyordu (ekranda
 * görüldü 2026-12-03). Yalnız fare ya da klavye (`:focus-visible`) açar.
 */
export function InfoHint({ text, className }: { text: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const hovering = useRef(false);
  const btn = useRef<HTMLButtonElement>(null);
  if (!text) return null;

  const onOpenChange = (next: boolean) => {
    if (next && !hovering.current && !btn.current?.matches(":focus-visible")) return;
    setOpen(next);
  };

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip open={open} onOpenChange={onOpenChange}>
        <TooltipTrigger asChild>
          <button
            ref={btn}
            type="button"
            aria-label={text}
            onPointerEnter={() => (hovering.current = true)}
            onPointerLeave={() => (hovering.current = false)}
            onClick={(e) => e.preventDefault()}
            className={cn(
              "inline-flex shrink-0 rounded-full align-middle text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              className,
            )}
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs whitespace-normal leading-snug">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
