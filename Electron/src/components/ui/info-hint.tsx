import { useRef, useState } from "react";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Son Tab tuşu zamanı (belge düzeyi, tek dinleyici). Odak bir ⓘ'ye Tab ile geldiyse
 * balon açılır; başka her odak (diyalog açılış odağı, `focus()` çağrısı) açmaz.
 *
 * ⚠️ `:focus-visible` YETMEDİ: barkod okuyucu klavye gibi yazar; okutmadan sonra açılan
 * diyalogda tarayıcı programatik odağı da "klavye odağı" sayıyor ve Sevkiyat Kur'da
 * "Çuval adedi ⓘ" balonu kendiliğinden açılıp pencerenin X düğmesini örtüyordu
 * (görsel tur 2026-12-03).
 */
const TAB_FOCUS_WINDOW_MS = 1000;
let lastTabAt = Number.NEGATIVE_INFINITY;
if (typeof document !== "undefined") {
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab") lastTabAt = Date.now();
    },
    true,
  );
}

/** Odak şu an Tab ile mi geldi? (test için dışa açık) */
export function focusCameFromTab(now = Date.now()): boolean {
  return now - lastTabAt <= TAB_FOCUS_WINDOW_MS;
}

/**
 * ⓘ ikonu → üstüne gelince, Tab ile odaklanınca ya da tıklayınca/dokununca açılan kısa
 * açıklama balonu. Sade ekran kuralı (2026-12-03): uzun açıklama ve uyarı ayrıntısı
 * ekranda paragraf olarak durmaz, bu ikonun arkasına girer. Metin erişilebilir ad
 * olarak da taşınır (ekran okuyucu + test `getByRole("button", { name })`).
 *
 * ⚠️ Programatik odakta AÇILMAZ: diyalog açılınca odak ilk düğmeye (çoğu kez bu ikon)
 * düşer; balon kendiliğinden açılıp başlığı örtüyordu. Açanlar: fare üstü, Tab odağı,
 * tık/dokunuş (Enter/Space de tıktır).
 */
export function InfoHint({ text, className }: { text: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const hovering = useRef(false);
  if (!text) return null;

  const onOpenChange = (next: boolean) => {
    if (next && !hovering.current && !focusCameFromTab()) return;
    setOpen(next);
  };

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip open={open} onOpenChange={onOpenChange}>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={text}
            onPointerEnter={(e) => (hovering.current = e.pointerType !== "touch")}
            onPointerLeave={() => (hovering.current = false)}
            onClick={(e) => {
              // Dokunmatikte fare üstü yok: tık/dokunuş balonu açar (dışarı dokununca kapanır).
              e.preventDefault();
              setOpen(true);
            }}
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
