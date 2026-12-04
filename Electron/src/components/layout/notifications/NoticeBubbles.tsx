import { useLayoutEffect, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Bell, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAutoDismiss, type BubbleStack } from "./notice-bubbles";
import type { InboxItem } from "./types";

interface Props {
  stack: BubbleStack;
  /** Baloncukların hizalandığı zil düğmesi. */
  anchorRef: RefObject<HTMLElement | null>;
  onOpen: (item: InboxItem) => void;
  onDismiss: (id: string) => void;
  onOpenOverflow: () => void;
  onDismissOverflow: () => void;
}

/** Zilin hemen altı, sağ kenarı zile hizalı (px ölçüm → yazı boyutu tercihiyle birlikte kayar). */
function useAnchorPosition(anchorRef: RefObject<HTMLElement | null>, active: boolean) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  useLayoutEffect(() => {
    if (!active) return;
    const measure = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      if (r) setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [anchorRef, active]);
  return pos;
}

function BubbleFrame({ onGone, onClose, read = false, children }: { onGone: () => void; onClose: () => void; read?: boolean; children: ReactNode }) {
  const { leaving, onMouseEnter, onMouseLeave } = useAutoDismiss(onGone);
  return (
    <div
      data-testid="bildirim-baloncugu"
      data-leaving={leaving || undefined}
      data-read={read || undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={cn(
        "notice-bubble pointer-events-auto relative overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg",
        read ? "border-border" : "border-primary/30",
        leaving && "notice-bubble-leaving",
      )}
    >
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", read ? "bg-muted-foreground/30" : "bg-primary")} />
      {children}
      <button
        type="button"
        onClick={onClose}
        aria-label="Kapat"
        title="Kapat"
        className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

const BODY_BUTTON =
  "flex w-full gap-2.5 py-2.5 pl-3.5 pr-9 text-left transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none";

function ItemBubble({ item, onOpen, onDismiss }: { item: InboxItem; onOpen: (i: InboxItem) => void; onDismiss: (id: string) => void }) {
  const read = item.readAt !== null;
  return (
    <BubbleFrame onGone={() => onDismiss(item.id)} onClose={() => onDismiss(item.id)} read={read}>
      <button type="button" className={BODY_BUTTON} onClick={() => onOpen(item)}>
        <span
          className={cn(
            "notice-bubble-icon mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
            read ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary",
          )}
        >
          <Bell className="h-3.5 w-3.5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-sm", read ? "font-medium text-foreground/90" : "font-semibold")}>{item.title}</span>
          <span className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">{item.body}</span>
        </span>
      </button>
    </BubbleFrame>
  );
}

/**
 * Uygulama içi bildirim baloncukları (pencere öndeyken; arkadayken köşe bildirimi çıkar). Yumuşak kayarak
 * girer, 8 sn sonra solar (fare üstündeyken durur). Tık → `onOpen` (okundu + kayda gidiş); X yalnız kapatır.
 */
export function NoticeBubbles({ stack, anchorRef, onOpen, onDismiss, onOpenOverflow, onDismissOverflow }: Props) {
  const visible = stack.items.length > 0 || stack.overflow > 0;
  const pos = useAnchorPosition(anchorRef, visible);
  if (!visible) return null;
  return createPortal(
    <div
      aria-live="polite"
      aria-label="Yeni bildirimler"
      className="pointer-events-none fixed z-50 flex w-80 flex-col gap-2"
      style={pos ?? { top: "3.5rem", right: "0.75rem" }}
    >
      {stack.items.map((it) => (
        <ItemBubble key={it.id} item={it} onOpen={onOpen} onDismiss={onDismiss} />
      ))}
      {stack.overflow > 0 && (
        <BubbleFrame key={`fazla-${stack.overflow}`} onGone={onDismissOverflow} onClose={onDismissOverflow}>
          <button type="button" className={BODY_BUTTON} onClick={onOpenOverflow}>
            <span className="text-sm font-semibold">+{stack.overflow} yeni bildirim</span>
          </button>
        </BubbleFrame>
      )}
    </div>,
    document.body,
  );
}
