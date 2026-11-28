// Makine Hataları — tek satırlık süzgeç şeridi: dönem (iki tarih + Bugün · Bu hafta · Son 30 gün),
// tezgâh (çoklu, pencere), sorun türü (tek, pencere), "Yalnız sorunlu" anahtarı. Arama kutusu (`SearchBox`) tablo araç çubuğunda
// (1366 genişlikte şerit tek satıra sığsın). Bütün durum URL'de yaşar; arama yazımı gecikmeli yazılır.
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { DateRangeInput } from "@/components/forms/DateRangeInput";
import { ListPickerModal } from "@/components/forms/ListPickerModal";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { cn } from "@/lib/utils";
import { endOfDayIso, startOfDayIso, toYmd } from "@/pages/Reports/_lib/report-date";
import { MachineMultiPickerModal } from "./MachineMultiPickerModal";
import { activePreset, PERIOD_PRESETS, presetRange, type MachineDefectFilters, type PickerOption } from "./machineDefects";

interface RangeState {
  dateFrom: string;
  dateTo: string;
  setRange: (from: string, to: string) => void;
}

interface Props {
  range: RangeState;
  filters: MachineDefectFilters;
  onFilters: (f: MachineDefectFilters) => void;
  options: { machines: PickerOption[]; types: PickerOption[] };
}

function PeriodControls({ range }: { range: RangeState }) {
  const { dateFrom, dateTo, setRange } = range;
  const current = activePreset(dateFrom, dateTo);
  // Bir uç temizlenirse dönem varsayılana (Son 30 gün) döner — uçsuz aralık bu ekranda anlamsız.
  const reset = () => {
    const r = presetRange("30d");
    setRange(r.dateFrom, r.dateTo);
  };
  return (
    <div className="flex items-center gap-1">
      <DateRangeInput
        from={toYmd(dateFrom)}
        to={toYmd(dateTo)}
        onFrom={(v) => (v ? setRange(startOfDayIso(v), dateTo) : reset())}
        onTo={(v) => (v ? setRange(dateFrom, endOfDayIso(v)) : reset())}
        inputClassName="h-7 w-[168px] text-xs"
        idPrefix="makine-hata-tarih"
        className="flex-nowrap"
      />
      <div className="flex overflow-hidden rounded-md border" role="group" aria-label="Hazır dönemler">
        {PERIOD_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={current === p.key}
            onClick={() => {
              const r = presetRange(p.key);
              setRange(r.dateFrom, r.dateTo);
            }}
            className={cn("h-7 whitespace-nowrap border-l px-2 text-xs first:border-l-0 hover:bg-accent/50", current === p.key && "bg-primary/10 font-medium text-primary")}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SearchBox({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  const [text, setText] = useState(value);
  const debounced = useDebouncedValue(text, 300);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (debounced.trim() !== value.trim()) onChange(debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  return (
    <div className="relative">
      <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Tezgâh ara"
        aria-label="Tezgâh adı ya da kodu ile ara"
        maxLength={64}
        className="h-7 w-40 pl-7 pr-7 text-xs"
      />
      {text ? (
        <button type="button" onClick={() => { setText(""); onChange(""); }} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label="Aramayı temizle">
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export function MachineDefectsFilters({ range, filters, onFilters, options }: Props) {
  const set = (patch: Partial<MachineDefectFilters>) => onFilters({ ...filters, ...patch });
  const dirty = filters.machineIds.length > 0 || filters.defectTypeId !== null || filters.onlyProblem || filters.q.trim() !== "";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2">
      <PeriodControls range={range} />
      <MachineMultiPickerModal value={filters.machineIds} onChange={(machineIds) => set({ machineIds })} options={options.machines} />
      <ListPickerModal
        value={filters.defectTypeId}
        onChange={(defectTypeId) => set({ defectTypeId })}
        options={options.types}
        title="Sorun türü seç"
        description="KK1 sorunu ya da sonradan bulunan hata türü; seçilen türü taşıyan toplar sayılır."
        label="Tür"
        noneLabel="Tümü"
        emptyLabel="Bu dönemde işaretlenmiş sorun türü yok."
        triggerClassName="h-7 w-36 min-w-0 gap-1.5 px-2 text-xs"
      />
      <label className="flex cursor-pointer items-center gap-2 text-xs">
        <Switch checked={filters.onlyProblem} onCheckedChange={(onlyProblem) => set({ onlyProblem })} aria-label="Yalnız sorunlu tezgâhlar" />
        Yalnız sorunlu
      </label>
      {dirty ? (
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" title="Tezgâh, tür, sorunlu ve arama süzgeçlerini kaldır (dönem kalır)" onClick={() => onFilters({ machineIds: [], defectTypeId: null, onlyProblem: false, q: "" })}>
          <X className="h-3.5 w-3.5" />
          Temizle
        </Button>
      ) : null}
    </div>
  );
}
