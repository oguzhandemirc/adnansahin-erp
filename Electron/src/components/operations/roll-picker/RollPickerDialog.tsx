// Çoklu top seçici (ortak) — doğrudan modal, kaydırılabilir tam liste, arama ve TEK açılır filtre.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ListTotals } from "@/components/data-table/ListTotals";
import { listPickableRolls, type PickedRoll } from "./pickable-rolls";
import { RollChecklist } from "./RollChecklist";
import { PICKER_LIMIT, capPicked, pickedRollTotals, toggleInMap } from "./pick-selection";

export interface RollPickerScope {
  key: string;
  label: string;
  /** `/api/rolls` süzgeçleri (`filter[...]`). */
  filters: Record<string, string>;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Açılır filtrenin seçenekleri; ilki varsayılan. */
  scopes: RollPickerScope[];
  /** Zaten seçili olanlar — listede gösterilmez. */
  excludeIds?: string[];
  confirmLabel?: string;
  onConfirm: (rolls: PickedRoll[]) => void;
}

export function RollPickerDialog({ open, onOpenChange, title, description, scopes, excludeIds = [], confirmLabel = "Ekle", onConfirm }: Props) {
  const [scopeKey, setScopeKey] = useState(scopes[0]?.key ?? "");
  const [search, setSearch] = useState("");
  // id → top: arama değişse de seçilenler (ve toplamları) kaybolmaz.
  const [sel, setSel] = useState<Map<string, PickedRoll>>(new Map());
  const scope = scopes.find((s) => s.key === scopeKey) ?? scopes[0];
  const q = useQuery({
    queryKey: ["roll-picker", scope?.filters, search],
    // Bir fazlası istenir: 101. satır gelirse liste kesiktir ve kullanıcıya söylenir.
    queryFn: () => listPickableRolls(scope?.filters ?? {}, { search: search || undefined, limit: PICKER_LIMIT + 1 }),
    enabled: open && Boolean(scope),
  });
  const { rows, truncated } = capPicked(q.data ?? []);
  const rolls = rows.filter((r) => !excludeIds.includes(r.id));
  const selectedIds = useMemo(() => new Set(sel.keys()), [sel]);
  const picked = pickedRollTotals(sel.values());
  const confirm = () => {
    onConfirm([...sel.values()]);
    setSel(new Map());
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Barkod / kumaş / renk ara..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {scopes.length > 1 ? (
            <Select value={scope?.key} onValueChange={(v) => { setScopeKey(v); setSel(new Map()); }}>
              <SelectTrigger className="w-44" aria-label="Kapsam"><SelectValue /></SelectTrigger>
              <SelectContent>
                {scopes.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : null}
        </div>
        {truncated ? (
          <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-1.5 text-xs">
            İlk {PICKER_LIMIT} top gösteriliyor; aradığınız yoksa aramayı daraltın.
          </p>
        ) : null}
        <RollChecklist
          rolls={rolls}
          selected={selectedIds}
          onToggle={(id) => {
            const r = rolls.find((x) => x.id === id);
            if (r) setSel((m) => toggleInMap(m, r));
          }}
          loading={q.isLoading}
          emptyText="Bu kapsamda uygun top yok."
        />
        <DialogFooter className="items-center sm:justify-between">
          <ListTotals label="Seçili" parts={[{ value: picked.count, unit: "top" }, { value: picked.meters, unit: "m", digits: 1 }]} />
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>İptal</Button>
            <Button disabled={sel.size === 0} onClick={confirm}>{`${confirmLabel} (${sel.size})`}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
