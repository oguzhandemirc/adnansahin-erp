import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { InfoHint } from "@/components/ui/info-hint";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { loadAllForPicker } from "@/lib/picker-loader";
import { qualityGradeService } from "@/pages/QualityGrades/service";
import {
  QUALITY_ACTIONS,
  actionLabel,
  applyAction,
  metersNeededIn,
  optionsFor,
  rollOptionsFor,
  type FinishAction,
  type FinishGroup,
  type FinishMode,
  type FinishScrapParty,
  type GroupChoice,
  type GroupChoices,
  type MeterInputs,
  type RollOverrides,
} from "./finish-wizard";

interface Props {
  mode: FinishMode;
  groups: FinishGroup[];
  untouched: { count: number; meters: number };
  choices: GroupChoices;
  overrides: RollOverrides;
  onChoice: (key: string, c: GroupChoice) => void;
  onOverride: (rollId: string, d: GroupChoice | null) => void;
  /** Devir varsa: yeni iş emri siparişe bağlı kalsın mı. */
  keepOrderLink: boolean;
  onKeepOrderLink: (v: boolean) => void;
  showTransferLink: boolean;
  /** Ölçülmemiş topun metre kutuları (ham stoğa dönerken sorulur, ön doldurulmaz). */
  meters: MeterInputs;
  onMeter: (rollId: string, text: string) => void;
}

/** "Toplar ne olacak?" — her grup tek satır, tek bölmeli seçim. Top top ezme ikincil açılırda. */
/** Sunucunun `untouched` sayısı: bu iş emrinde üretilmiş, depoda ya da sevk edilmiş canlı toplar. */
const UNTOUCHED_HINT = "Bu iş emrinin ürettiği, depodaki ya da sevk edilmiş toplar. Bu işlem onlara dokunmaz.";

export function FinishRollsStep(p: Props) {
  const needGrades = p.groups.some((g) => {
    const a = p.choices[g.key]?.action;
    return a != null && QUALITY_ACTIONS.includes(a);
  });
  const gradesQ = useQuery({
    queryKey: ["quality-grades", "picker"],
    queryFn: () => loadAllForPicker(qualityGradeService, { sortBy: "sortOrder" }),
    enabled: needGrades,
    staleTime: 5 * 60_000,
  });
  const grades = useMemo(() => gradesQ.data?.data ?? [], [gradesQ.data?.data]);

  return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">Toplar ne olacak?</h3>
      <ul className="divide-y rounded-md border">
        {p.groups.map((g) => (
          <GroupRow key={g.key} group={g} grades={grades} {...p} />
        ))}
        {p.untouched.count > 0 && (
          <li className="flex items-center gap-1 px-3 py-2 text-sm text-muted-foreground" data-testid="finish-untouched">
            Üretilen {p.untouched.count} top · dokunulmaz
            <InfoHint text={UNTOUCHED_HINT} />
          </li>
        )}
      </ul>
      {p.showTransferLink && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Yeni iş emri</span>
          <Segmented
            label="Yeni iş emri"
            small
            value={p.keepOrderLink ? "keep" : "stock"}
            options={[
              { value: "keep", label: "Siparişe bağlı" },
              { value: "stock", label: "Stoğa" },
            ]}
            onChange={(v) => p.onKeepOrderLink(v === "keep")}
          />
        </div>
      )}
    </div>
  );
}

function GroupRow({
  group: g,
  grades,
  mode,
  choices,
  overrides,
  onChoice,
  onOverride,
  meters,
  onMeter,
}: Props & { group: FinishGroup; grades: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const choice = choices[g.key] ?? { action: null };
  const opts = optionsFor(g, mode);
  const showQuality = choice.action != null && QUALITY_ACTIONS.includes(choice.action);
  const overrideCount = g.rollIds.filter((rid) => overrides[rid]).length;
  const needMeters = metersNeededIn(g, choices, overrides);
  return (
    <li className="space-y-2 px-3 py-2.5" data-testid={`finish-group-${g.key}`}>
      <div className="flex flex-wrap items-center gap-x-2 text-sm">
        <span className="font-semibold">{g.place === "FASON" ? "Fasonda" : "İstasyonda"}</span>
        <span>· {g.stationName}</span>
        <span className="tabular-nums">
          · {g.rollCount} top · {formatNumber(g.meters, 0)} m
        </span>
        {mode === "CLOSE" && g.place === "STATION" && g.dyedCount > 0 && (
          <InfoHint text={`${g.dyedCount} top fasondan döndü — stoğa geri çekilemez.`} />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={g.stationName}
          value={choice.action}
          options={opts.map((a) => ({ value: a, label: actionLabel(mode, a) }))}
          onChange={(a) => onChoice(g.key, applyAction(choice, a as FinishAction, g.place))}
        />
        {g.place === "FASON" && choice.action === "SCRAP" && (
          <Segmented
            label="Fireyi kim yazar"
            small
            value={choice.scrapParty ?? "SUBCONTRACTOR"}
            options={[
              { value: "SUBCONTRACTOR", label: "Fasoncu" },
              { value: "FACTORY", label: "Fabrika" },
            ]}
            onChange={(v) => onChoice(g.key, { ...choice, scrapParty: v as FinishScrapParty })}
          />
        )}
        {showQuality && grades.length > 0 && (
          <select
            aria-label="Kalite"
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value={choice.qualityGradeId ?? ""}
            onChange={(e) => onChoice(g.key, { ...choice, qualityGradeId: e.target.value || null })}
          >
            <option value="">Kalite —</option>
            {grades.map((q) => (
              <option key={q.id} value={q.id}>
                {q.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {needMeters.length > 0 && (
        <ul className="space-y-2" data-testid={`finish-meters-${g.key}`}>
          {needMeters.map((r, i) => {
            const name = r.barcode ?? (needMeters.length > 1 ? `Açık kumaş ${i + 1}` : "Açık kumaş");
            return (
              <li key={r.id} className="text-sm">
                <div className="flex items-center gap-2">
                  <span className="w-32 shrink-0 truncate font-mono text-xs">{name}</span>
                  <Input
                    aria-label={`${name} metre`}
                    inputMode="decimal"
                    placeholder="Metre"
                    className="h-8 w-28"
                    value={meters[r.id] ?? ""}
                    onChange={(e) => onMeter(r.id, e.target.value)}
                  />
                  <span className="text-muted-foreground">m</span>
                </div>
                {r.rawQty != null && r.rawQty > 0 && (
                  <div className="ml-34 text-xs text-muted-foreground">
                    Ham hâli: {formatNumber(r.rawQty, 0)} m
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        Toplar{overrideCount > 0 ? ` (${overrideCount} ayrı)` : ""}
      </button>
      {open && (
        <ul className="max-h-56 space-y-1 overflow-y-auto" data-testid={`finish-rolls-${g.key}`}>
          {g.rolls.map((r) => {
            const ov = overrides[r.id];
            return (
              <li key={r.id} className="flex items-center gap-2 text-xs">
                <span className="w-32 shrink-0 font-mono">{r.barcode ?? "açık kumaş"}</span>
                <span className="w-16 shrink-0 text-right tabular-nums">{formatNumber(r.qty, 0)} m</span>
                <select
                  aria-label={`${r.barcode ?? r.id} kararı`}
                  className="h-7 rounded border bg-background px-1"
                  value={ov?.action ?? ""}
                  onChange={(e) => {
                    const a = e.target.value as FinishAction | "";
                    onOverride(r.id, a ? applyAction(ov, a, g.place) : null);
                  }}
                >
                  <option value="">Grupla aynı</option>
                  {rollOptionsFor(g, r.dyed, mode).map((a) => (
                    <option key={a} value={a}>
                      {actionLabel(mode, a)}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/** Bölmeli düğme — tek seçim (radyo grubu). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  small,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap overflow-hidden rounded-md border">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "border-r font-medium transition-colors last:border-r-0",
              small ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
              on ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
