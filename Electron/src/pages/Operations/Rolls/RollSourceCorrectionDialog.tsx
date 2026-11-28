import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ListPickerModal } from "@/components/forms/ListPickerModal";
import { MultiSelectCheckboxList } from "@/components/forms/MultiSelectCheckboxList";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { loadAllForPicker } from "@/lib/picker-loader";
import { defectTypeService } from "@/pages/DefectTypes/service";
import {
  MAX_REASON,
  MAX_SOURCE_DEFECTS,
  canSaveSourceCorrection,
  rollSourceService,
  sameIdSet,
  type RollSourceDefect,
} from "./rollSourceService";

interface Current {
  machine: { id: string; name: string } | null;
  defects: RollSourceDefect[];
}

interface Props {
  rollId: string;
  current: Current;
  onOpenChange: (open: boolean) => void;
}

/** Makine seçimi — liste `GET /api/rolls/source-machines` (havuz ∧ aktif). */
function MachineField({ value, onChange, current }: { value: string | null; onChange: (id: string | null) => void; current: Current["machine"] }) {
  const q = useQuery({ queryKey: ["roll-source-machines"], queryFn: rollSourceService.listMachines });
  const options = (q.data ?? []).map((m) => ({ id: m.id, label: m.name, sub: `${m.code} · ${m.stationName}` }));
  const currentMissing = !!current && q.isSuccess && !options.some((o) => o.id === current.id);
  return (
    <div className="space-y-1">
      <Label className="text-xs">Kaynak makine</Label>
      <ListPickerModal value={value} onChange={onChange} options={options} title="Kaynak makine seç" noneLabel="Makine yok (kaldır)" emptyLabel="Top kaynağı istasyonunda aktif makine yok." />
      {currentMissing ? <p className="text-[11px] text-muted-foreground">Şu anki makine ({current.name}) listede yok — pasif ya da havuz dışı.</p> : null}
    </div>
  );
}

/** KK1 sorunları — aktif hata tipleri; pasifleşmiş seçili tip de listede kalır ki kaldırılabilsin. */
function DefectsField({ value, onChange, current, canRead }: { value: string[]; onChange: (ids: string[]) => void; current: RollSourceDefect[]; canRead: boolean }) {
  const q = useQuery({
    queryKey: ["defect-types", "picker-active"],
    queryFn: () => loadAllForPicker(defectTypeService, { filters: { isActive: "true" } }),
    enabled: canRead,
  });
  const active = q.data?.data ?? [];
  const items = [
    ...active.map((d) => ({ id: d.id, label: d.name })),
    ...current.filter((d) => !active.some((x) => x.id === d.defectTypeId)).map((d) => ({ id: d.defectTypeId, label: `${d.ad} (pasif)` })),
  ];
  return (
    <div className="space-y-1">
      <Label className="text-xs">KK1 sorunları (en çok {MAX_SOURCE_DEFECTS})</Label>
      {canRead ? (
        <MultiSelectCheckboxList items={items} value={value} onChange={onChange} columns={2} emptyHint="Hata tipi tanımlı değil." />
      ) : (
        <p className="text-xs text-muted-foreground">Sorun listesi için kalite okuma izni gerekir; sorunlar değiştirilmez.</p>
      )}
      {value.length > MAX_SOURCE_DEFECTS ? <p className="text-xs text-destructive">En çok {MAX_SOURCE_DEFECTS} sorun seçilebilir.</p> : null}
    </div>
  );
}

/**
 * Ham topun kaynak makinesini ve KK1 sorunlarını düzeltir (roll:manual-adjust). Yalnız
 * DEĞİŞEN bölüm için istek atılır; iki istek aynı sebebi taşır. Sunucu hatası apiClient'ta
 * toast'lanır (ikinci toast yazılmaz). Çağıran yalnız AÇIKKEN çizer: durum her açılışta tazelenir.
 */
export function RollSourceCorrectionDialog({ rollId, current, onOpenChange }: Props) {
  const qc = useQueryClient();
  const canReadDefects = useRoleAccess().hasPermission("quality:read");
  const initialDefects = current.defects.map((d) => d.defectTypeId);
  const [machineId, setMachineId] = useState<string | null>(current.machine?.id ?? null);
  const [defectIds, setDefectIds] = useState<string[]>(initialDefects);
  const [reason, setReason] = useState("");

  const machineChanged = machineId !== (current.machine?.id ?? null);
  const defectsChanged = canReadDefects && !sameIdSet(defectIds, initialDefects);
  const canSave = canSaveSourceCorrection({ reason, machineChanged, defectsChanged, defectCount: defectIds.length });

  const mutation = useMutation({
    mutationFn: async () => {
      const r = reason.trim();
      if (machineChanged) await rollSourceService.setMachine(rollId, machineId, r);
      if (defectsChanged) await rollSourceService.setDefects(rollId, defectIds, r);
    },
    // İlk istek geçip ikincisi düşerse de detay tazelensin (yarım kalan düzeltme görünür olsun).
    onSettled: () => void qc.invalidateQueries({ queryKey: ["roll-detail"] }),
    onSuccess: () => {
      toast.success("Kaynak bilgisi düzeltildi.");
      onOpenChange(false);
    },
  });

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Kaynak bilgisini düzelt</DialogTitle>
          <DialogDescription>Topun çıktığı makine ve KK1'de görülen sorunlar. Makine Karnesi bu bilgiden hesaplanır.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <MachineField value={machineId} onChange={setMachineId} current={current.machine} />
          <DefectsField value={defectIds} onChange={setDefectIds} current={current.defects} canRead={canReadDefects} />
          <div className="space-y-1">
            <Label htmlFor="roll-source-reason" className="text-xs">Sebep (zorunlu)</Label>
            <Textarea id="roll-source-reason" rows={2} maxLength={MAX_REASON} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Neden düzeltiliyor?" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Vazgeç</Button>
          <Button disabled={!canSave || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? "Kaydediliyor..." : "Kaydet"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
