// =============================================================================
// KK1 — top kaynağı (makine + sorun) ekran-hook'u. Karar mantığı `sourceLink.ts`te (saf);
// burada yalnız sorgular + bellek durumu. Makine seçimi EKRAN BELLEĞİNDE kalır (cihaza
// yazılmaz): aynı tezgâhtan art arda top girilir, ekran kapanınca unutulur.
// =============================================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { rollService } from '../../../services/roll.service';
import { defectTypeService } from '../../../services/defectType.service';
import {
  EMPTY_SOURCE,
  KK1_SOURCE_KEYS,
  afterEntrySubmitted,
  isSourceMachineInvalid,
  reconcileMachine,
  retrySourceQuery,
  sourcePayload,
  sourceVisibility,
  type SourceState,
} from './sourceLink';

export function useKk1Source(p: { semiMode: boolean; doffActive: boolean }) {
  const qc = useQueryClient();
  const [state, setState] = useState<SourceState>(EMPTY_SOURCE);

  const machinesQuery = useQuery({
    queryKey: KK1_SOURCE_KEYS.machines,
    queryFn: rollService.sourceMachines,
    staleTime: 5 * 60_000,
    retry: retrySourceQuery,
  });
  const machinesLoaded = machinesQuery.data !== undefined;
  const machines = useMemo(() => machinesQuery.data?.data ?? [], [machinesQuery.data]);

  // Katalog Kurşun/Tambur ile aynı anahtarda (aynı önbellek). Eski sunucuda çağrılmaz.
  const defectsQuery = useQuery({
    queryKey: KK1_SOURCE_KEYS.defectTypes,
    queryFn: () => defectTypeService.list({ pageSize: 100 }),
    staleTime: 10 * 60_000,
    retry: retrySourceQuery,
    enabled: machinesLoaded,
  });
  const defects = useMemo(() => defectsQuery.data?.data ?? [], [defectsQuery.data]);

  const visibility = sourceVisibility({
    semiMode: p.semiMode,
    doffActive: p.doffActive,
    machinesLoaded,
    machineCount: machines.length,
    defectCount: defects.length,
  });

  // Liste tazelenince hatırlanan makine pasifleşmiş/silinmişse seçim düşer.
  useEffect(() => {
    if (machinesQuery.data) setState((s) => reconcileMachine(s, machinesQuery.data.data ?? []));
  }, [machinesQuery.data]);

  const setMachine = useCallback((id: string | null) => {
    setState((s) => ({
      ...s,
      machineId: id,
      machineLabel: id ? machines.find((m) => m.id === id)?.name ?? '' : '',
    }));
  }, [machines]);
  const setDefects = useCallback((ids: string[]) => setState((s) => ({ ...s, defectTypeIds: ids })), []);

  /** Kayıt basıldı (onMutate): sorun sıfırlanır; hata dönerse geri yüklemek için önceki liste döner. */
  const onSubmitted = useCallback((): string[] => {
    const prev = state.defectTypeIds;
    setState(afterEntrySubmitted);
    return prev;
  }, [state.defectTypeIds]);

  /** Kayıt reddedildi (onError): sorunlar geri gelir; makine geçersizse bırakılır + liste tazelenir. */
  const onRejected = useCallback((err: unknown, prevDefects: string[] | undefined) => {
    setState((s) => ({
      ...s,
      ...(isSourceMachineInvalid(err) ? { machineId: null, machineLabel: '' } : {}),
      defectTypeIds: s.defectTypeIds.length === 0 && prevDefects ? prevDefects : s.defectTypeIds,
    }));
    if (isSourceMachineInvalid(err)) void qc.invalidateQueries({ queryKey: KK1_SOURCE_KEYS.machines });
  }, [qc]);

  return {
    state,
    machines,
    defects,
    visibility,
    payload: sourcePayload(state, visibility),
    setMachine,
    setDefects,
    onSubmitted,
    onRejected,
  };
}

export type Kk1Source = ReturnType<typeof useKk1Source>;
