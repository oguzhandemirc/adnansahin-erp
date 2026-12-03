import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DateRangeInput } from "@/components/forms/DateRangeInput";
import { localDayKey } from "@/components/data-table/filter-row/date-preset";
import { ACTION_NAMES, moduleName } from "@/lib/activity-summary";
import { cn } from "@/lib/utils";
import { systemLogService } from "@/services/systemLogService";
import type { SystemLogDomainAction, SystemLogSort } from "@/types/systemLog";
import {
  QUICK_DATE_LABELS,
  SORT_LABELS,
  dayBoundIso,
  normalizeFilters,
  quickDateRange,
  type ActivityFilterState,
  type QuickDateId,
} from "./activity-filter-state";
import { ActiveFilterChips, type FilterOptionNames } from "./ActiveFilterChips";

export type { ActivityFilterState } from "./activity-filter-state";

interface Props {
  value: ActivityFilterState;
  onChange: (next: ActivityFilterState) => void;
}

const ANY = "__any__";
const ACTIONS: SystemLogDomainAction[] = ["CREATE", "UPDATE", "DELETE"];

/** Seçici seçenekleri — kullanıcı, modül, tablet (5 dk önbellek). */
function useFilterOptions() {
  const users = useQuery({
    queryKey: ["system-log-users"],
    queryFn: () => systemLogService.users().then((r) => r.data),
    staleTime: 5 * 60_000,
  });
  const tables = useQuery({
    queryKey: ["system-log-tables"],
    queryFn: () => systemLogService.tables().then((r) => r.data),
    staleTime: 5 * 60_000,
  });
  const devices = useQuery({
    queryKey: ["system-log-devices"],
    queryFn: () => systemLogService.devices().then((r) => r.data),
    staleTime: 5 * 60_000,
  });
  return { users: users.data ?? [], tables: tables.data ?? [], devices: devices.data ?? [] };
}

export function ActivityFilters({ value, onChange }: Props) {
  const opts = useFilterOptions();
  const emit = (patch: Partial<ActivityFilterState>) => onChange(normalizeFilters({ ...value, ...patch }));
  const pick = (raw: string) => (raw === ANY ? undefined : raw);
  const names: FilterOptionNames = {
    user: (id) => {
      const u = opts.users.find((x) => x.id === id);
      return u ? u.fullName || u.username : "Seçili kullanıcı";
    },
    device: (id) => opts.devices.find((d) => d.deviceId === id)?.name ?? "Seçili tablet",
  };

  return (
    <div className="space-y-2 border-b bg-card/30 px-6 py-3">
      <div className="flex flex-wrap items-end gap-2">
        <SearchBox key={value.q ?? ""} initial={value.q ?? ""} onSubmit={(q) => emit({ q })} />
        <QuickDateChips active={value.datePreset} onPick={(id) => emit({ ...quickDateRange(id), datePreset: id })} />
        <Field label="Tarih aralığı">
          <DateRangeInput
            from={value.dateFrom ? localDayKey(value.dateFrom) : ""}
            to={value.dateTo ? localDayKey(value.dateTo) : ""}
            onFrom={(v) => emit({ dateFrom: dayBoundIso(v, "start"), datePreset: undefined })}
            onTo={(v) => emit({ dateTo: dayBoundIso(v, "end"), datePreset: undefined })}
            inputClassName="h-9 w-44"
            fromLabel="Başlangıç"
            toLabel="Bitiş"
          />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Kullanıcı">
          <PlainSelect value={value.userId} onChange={(v) => emit({ userId: pick(v) })} width="w-44"
            options={opts.users.map((u) => ({ value: u.id, label: u.fullName || u.username }))} />
        </Field>
        <Field label="Tablet">
          <PlainSelect value={value.deviceId} onChange={(v) => emit({ deviceId: pick(v) })} width="w-44"
            options={opts.devices.map((d) => ({ value: d.deviceId, label: d.isActive ? d.name : `${d.name} (kapalı)` }))} />
        </Field>
        <Field label="Modül">
          <PlainSelect value={value.tableName} onChange={(v) => emit({ tableName: pick(v) })} width="w-44"
            options={opts.tables.filter((t) => moduleName(t) !== "Kayıt").map((t) => ({ value: t, label: moduleName(t) }))} />
        </Field>
        <Field label="İşlem">
          <PlainSelect value={value.action} onChange={(v) => emit({ action: pick(v) as SystemLogDomainAction | undefined })} width="w-36"
            options={ACTIONS.map((a) => ({ value: a, label: ACTION_NAMES[a] ?? a }))} />
        </Field>
        <Field label="Sıralama" className="ml-auto">
          <Select value={value.sort ?? "newest"} onValueChange={(v) => emit({ sort: v as SystemLogSort })}>
            <SelectTrigger className="h-9 w-40" aria-label="Sıralama"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(SORT_LABELS) as SystemLogSort[]).map((s) => (
                <SelectItem key={s} value={s}>{SORT_LABELS[s]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <ActiveFilterChips value={value} names={names} onChange={(next) => onChange(normalizeFilters(next))} />
    </div>
  );
}

/** Arama kutusu — yazarken istek atılmaz, Enter ile aranır. */
function SearchBox({ initial, onSubmit }: { initial: string; onSubmit: (q: string | undefined) => void }) {
  const [text, setText] = useState(initial);
  return (
    <Field label="Ara">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={text}
          maxLength={64}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSubmit(text.trim() || undefined);
          }}
          placeholder="Barkod, çuval, sevkiyat veya sipariş no"
          aria-label="Kayıt numarasıyla ara"
          className="h-9 w-80 pl-8"
        />
      </div>
    </Field>
  );
}

function QuickDateChips({ active, onPick }: { active?: QuickDateId; onPick: (id: QuickDateId) => void }) {
  return (
    <Field label="Tarih">
      <div className="flex gap-1">
        {(Object.keys(QUICK_DATE_LABELS) as QuickDateId[]).map((id) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={active === id ? "default" : "outline"}
            aria-pressed={active === id}
            onClick={() => onPick(id)}
            className="h-9"
          >
            {QUICK_DATE_LABELS[id]}
          </Button>
        ))}
      </div>
    </Field>
  );
}

function PlainSelect({ value, onChange, options, width }: {
  value?: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  width: string;
}) {
  return (
    <Select value={value ?? ANY} onValueChange={onChange}>
      <SelectTrigger className={cn("h-9", width)}>
        <SelectValue placeholder="Tümü" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>Tümü</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
