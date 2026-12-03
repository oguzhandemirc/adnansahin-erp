import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fmtDayKey, localDayKey } from "@/components/data-table/filter-row/date-preset";
import { ACTION_NAMES, moduleName } from "@/lib/activity-summary";
import { QUICK_DATE_LABELS, hasActiveFilter, type ActivityFilterState } from "./activity-filter-state";

export interface FilterOptionNames {
  user: (id: string) => string;
  device: (id: string) => string;
}

interface Chip {
  key: string;
  text: string;
  clear: Partial<ActivityFilterState>;
}

function dateText(v: ActivityFilterState): string {
  if (v.datePreset) return QUICK_DATE_LABELS[v.datePreset];
  const from = v.dateFrom ? fmtDayKey(localDayKey(v.dateFrom)) : "";
  const to = v.dateTo ? fmtDayKey(localDayKey(v.dateTo)) : "";
  if (from && to) return from === to ? from : `${from} – ${to}`;
  return from ? `${from} sonrası` : `${to} öncesi`;
}

/** Etkin filtrelerin okunur listesi — her çip tek tıkla kaldırılır. */
export function activeChips(v: ActivityFilterState, names: FilterOptionNames): Chip[] {
  const chips: Chip[] = [];
  if (v.q) chips.push({ key: "q", text: `Arama: ${v.q}`, clear: { q: undefined } });
  if (v.dateFrom || v.dateTo) {
    chips.push({ key: "date", text: `Tarih: ${dateText(v)}`, clear: { dateFrom: undefined, dateTo: undefined, datePreset: undefined } });
  }
  if (v.userId) chips.push({ key: "user", text: `Kullanıcı: ${names.user(v.userId)}`, clear: { userId: undefined } });
  if (v.deviceId) chips.push({ key: "device", text: `Tablet: ${names.device(v.deviceId)}`, clear: { deviceId: undefined } });
  if (v.tableName) chips.push({ key: "module", text: `Modül: ${moduleName(v.tableName)}`, clear: { tableName: undefined } });
  if (v.action) chips.push({ key: "action", text: `İşlem: ${ACTION_NAMES[v.action] ?? v.action}`, clear: { action: undefined } });
  return chips;
}

export function ActiveFilterChips({ value, names, onChange }: {
  value: ActivityFilterState;
  names: FilterOptionNames;
  onChange: (next: ActivityFilterState) => void;
}) {
  if (!hasActiveFilter(value)) return null;
  const chips = activeChips(value, names);
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Etkin filtreler">
      {chips.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={() => onChange({ ...value, ...c.clear })}
          className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-0.5 text-xs hover:bg-accent"
          aria-label={`${c.text} filtresini kaldır`}
        >
          {c.text}
          <X className="h-3 w-3 opacity-60" />
        </button>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onChange(value.sort ? { sort: value.sort } : {})}
        className="h-7 text-xs text-muted-foreground"
      >
        Filtreleri temizle
      </Button>
    </div>
  );
}
