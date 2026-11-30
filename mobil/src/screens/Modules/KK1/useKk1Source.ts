// =============================================================================
// KK1 — top kaynağı (makine + sorun) ekran-hook'u. Karar mantığı `sourceLink.ts`te (saf);
// burada yalnız sorgular + durum + cihaz hafızası. Makine seçimi kayıttan sonra KALIR ve
// CİHAZDA kullanıcı bazında saklanır (uygulama yeniden açılınca son tezgâh gelir); sorun
// seçimi her kayıtta (Kaydet ve Etiket Bas) SIFIRLANIR — sorun topa özgüdür.
// =============================================================================
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { rollService } from '../../../services/roll.service';
import { defectTypeService } from '../../../services/defectType.service';
import { useAuthStore } from '../../../store/authStore';
import { storage } from '../../../utils/storage';
import {
  EMPTY_SOURCE,
  KK1_SOURCE_KEYS,
  afterEntrySubmitted,
  isSourceMachineInvalid,
  lastMachineStorageKey,
  reconcileMachine,
  restoreMachine,
  retrySourceQuery,
  sourcePayload,
  sourceVisibility,
  type SourceState,
} from './sourceLink';

/**
 * Cihaz hafızası: açılışta son makine okunur; seçim değişince yazılır. Okuma bitmeden
 * yazma YOK (aksi hâlde ilk render'daki boş durum saklı seçimi silerdi).
 */
function useLastMachineMemory(
  storageKey: string | null,
  machineId: string | null,
  setState: Dispatch<SetStateAction<SourceState>>,
  machinesRef: MutableRefObject<{ id: string; name: string }[] | undefined>,
) {
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    let alive = true;
    setRestored(false);
    if (!storageKey) {
      setRestored(true);
      return;
    }
    storage
      .getItem(storageKey)
      .then((stored) => {
        if (alive) setState((s) => restoreMachine(s, stored, machinesRef.current));
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setRestored(true);
      });
    return () => {
      alive = false;
    };
  }, [storageKey, setState, machinesRef]);

  // Seçim değişince (rulet, liste, düşen makine) diske yazılır; null → anahtar silinir.
  useEffect(() => {
    if (!restored || !storageKey) return;
    const write = machineId ? storage.setItem(storageKey, machineId) : storage.deleteItem(storageKey);
    write.catch(() => {});
  }, [restored, storageKey, machineId]);
}

export function useKk1Source(p: { semiMode: boolean; doffActive: boolean }) {
  const qc = useQueryClient();
  const [state, setState] = useState<SourceState>(EMPTY_SOURCE);
  const userId = useAuthStore((s) => s.user?.userId ?? null);
  const storageKey = lastMachineStorageKey(userId);

  const machinesQuery = useQuery({
    queryKey: KK1_SOURCE_KEYS.machines,
    queryFn: rollService.sourceMachines,
    staleTime: 5 * 60_000,
    retry: retrySourceQuery,
  });
  const machinesLoaded = machinesQuery.data !== undefined;
  const machines = useMemo(() => machinesQuery.data?.data ?? [], [machinesQuery.data]);
  const machinesRef = useRef<{ id: string; name: string }[] | undefined>(undefined);
  machinesRef.current = machinesQuery.data ? machines : undefined;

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

  useLastMachineMemory(storageKey, state.machineId, setState, machinesRef);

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
