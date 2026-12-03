import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  NOW_LABEL, QUALITY_LABEL,
  type OutputNowKey, type OutputQualityKey, type OutputRollsResult,
} from "./output-rolls";

/**
 * Çıkan Toplar süzgeçleri — parti · kalite · şu an çipleri ve barkod araması.
 * Seçenekler ve sayıları SUNUCUDAN (faceted `options`); panel yalnız seçimi tutar,
 * süzme sunucuda olur. Kalite seçimi boşken sunucunun varsayılanı geçerlidir.
 */
interface Props {
  options: OutputRollsResult["options"] | undefined;
  batchIds: string[];
  onBatchIds: (ids: string[]) => void;
  /** Etkin kalite seçimi (sunucunun uyguladığı). */
  quality: OutputQualityKey[];
  onToggleQuality: (key: OutputQualityKey) => void;
  now: OutputNowKey[];
  onNow: (keys: OutputNowKey[]) => void;
  onSearch: (s: string) => void;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2 py-0.5 text-[0.6875rem] tabular-nums transition-colors",
        active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function OutputRollsFilters(p: Props) {
  const [text, setText] = useState("");
  // Barkod araması sunucuda — yazarken 300 ms bekle (her tuşta istek atma).
  const { onSearch } = p;
  useEffect(() => {
    const t = setTimeout(() => onSearch(text), 300);
    return () => clearTimeout(t);
  }, [text, onSearch]);

  const batches = p.options?.batches ?? [];
  // Sayısı 0 olan "şu an" seçenekleri gösterilmez (seçilmişse kalır) — seçenek süzmesi, satır değil.
  const nows = (p.options?.now ?? []).filter((o) => o.count > 0 || p.now.includes(o.key));
  return (
    <div className="space-y-1.5" data-testid="output-rolls-filters">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative w-48">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Barkod ara"
            aria-label="Barkod ara"
            className="h-7 pl-7 text-xs"
          />
        </div>
        <span className="ml-2 text-[0.6875rem] text-muted-foreground">Kalite:</span>
        {(p.options?.quality ?? []).map((o) => (
          <Chip key={o.key} active={p.quality.includes(o.key)} onClick={() => p.onToggleQuality(o.key)}>
            {QUALITY_LABEL[o.key]} {o.count}
          </Chip>
        ))}
      </div>
      {(batches.length > 1 || nows.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {batches.length > 1 && <span className="text-[0.6875rem] text-muted-foreground">Parti:</span>}
          {batches.length > 1 &&
            batches.map((b) => {
              const id = b.id ?? "none";
              return (
                <Chip key={id} active={p.batchIds.includes(id)} onClick={() => p.onBatchIds(toggle(p.batchIds, id))}>
                  {b.batchNumber ?? "Partisiz"} {b.count}
                </Chip>
              );
            })}
          {nows.length > 0 && <span className="ml-2 text-[0.6875rem] text-muted-foreground">Şu an:</span>}
          {nows.map((o) => (
            <Chip key={o.key} active={p.now.includes(o.key)} onClick={() => p.onNow(toggle(p.now, o.key))}>
              {NOW_LABEL[o.key]} {o.count}
            </Chip>
          ))}
        </div>
      )}
    </div>
  );
}
