// =============================================================================
// KK1 — TOP KAYNAĞI (saf kural): "Bu ham top HANGİ MAKİNEDEN çıktı, sorunu var mı?"
// =============================================================================
// İkisi de OPSİYONEL. Seçilmezse payload bugünküyle birebir (anahtar HİÇ yok).
// • Makine seçimi kayıttan sonra KALIR: aynı tezgâhtan art arda top girilir; son seçim
//   cihazda kullanıcı bazında saklanır, uygulama yeniden açılınca geri gelir.
// • Sorun seçimi her kayıtta SIFIRLANIR: sorun topa özgüdür.
// • Yarı mamul ve tezgâh indirmesi (doff) akışlarında backend makineyi 400'le reddeder →
//   orada iki seçici de ÇİZİLMEZ ve payload'a girmez.
// • ESKİ BACKEND: `GET /rolls/source-machines` 404 → veri yok → Makine düğmesi yok; Sorun da
//   gösterilmez (eski sunucu `sourceDefectTypeIds`i sessizce düşürürdü, operatör yanılırdı).
// • Sorun kataloğu 403 (KK1 izni katalog ucuna eklenmemiş) → veri yok → Sorun düğmesi yok.
// =============================================================================
import { entryFingerprint } from '../../../offline/entryAttempt';
import type { InitialEntryRequest } from '../../../services/roll.service';

/** Backend sözleşmesi: tekrarsız, en çok 5 sorun. */
export const MAX_SOURCE_DEFECTS = 5;

/** Query anahtar fabrikası — sorun anahtarı Kurşun/Tambur ile AYNI önbelleği paylaşır. */
export const KK1_SOURCE_KEYS = {
  machines: ['rolls', 'source-machines'] as const,
  defectTypes: ['defect-types', 'active'] as const,
};

export interface SourceState {
  machineId: string | null;
  /** Yalnız gösterim (listeden gelen ad); payload'a girmez. */
  machineLabel: string;
  defectTypeIds: string[];
}

export const EMPTY_SOURCE: SourceState = { machineId: null, machineLabel: '', defectTypeIds: [] };

export interface SourceVisibility {
  machine: boolean;
  defect: boolean;
}

/**
 * Hangi düğme çizilir? `machinesLoaded` = uç en az bir kez başarıyla cevap verdi (yeni backend).
 * 404 / ağ hatası / henüz yüklenmedi → false → ikisi de gizli, ekran bugünkü gibi.
 */
export function sourceVisibility(p: {
  semiMode: boolean;
  doffActive: boolean;
  machinesLoaded: boolean;
  machineCount: number;
  defectCount: number;
}): SourceVisibility {
  const flowOk = !p.semiMode && !p.doffActive && p.machinesLoaded;
  return { machine: flowOk && p.machineCount > 0, defect: flowOk && p.defectCount > 0 };
}

/** Payload parçası: görünmeyen ya da boş alan için anahtar HİÇ yok (bugünkü payload birebir). */
export function sourcePayload(
  state: SourceState,
  vis: SourceVisibility,
): Pick<InitialEntryRequest, 'sourceMachineId' | 'sourceDefectTypeIds'> {
  const out: Pick<InitialEntryRequest, 'sourceMachineId' | 'sourceDefectTypeIds'> = {};
  if (vis.machine && state.machineId) out.sourceMachineId = state.machineId;
  if (vis.defect && state.defectTypeIds.length > 0) {
    out.sourceDefectTypeIds = Array.from(new Set(state.defectTypeIds)).slice(0, MAX_SOURCE_DEFECTS);
  }
  return out;
}

/** Çoklu seçim tıklaması: varsa çıkar, yoksa ekle (tavan dolmuşsa değişmez). */
export function toggleDefect(ids: string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((x) => x !== id);
  if (ids.length >= MAX_SOURCE_DEFECTS) return ids;
  return [...ids, id];
}

/** Kayıt basıldı: makine KALIR, sorun SIFIRLANIR. */
export function afterEntrySubmitted(state: SourceState): SourceState {
  return state.defectTypeIds.length === 0 ? state : { ...state, defectTypeIds: [] };
}

/**
 * Liste tazelendi: hatırlanan makine artık listede yoksa (silindi/pasif) seçim düşer;
 * varsa ad tazelenir. Liste henüz yoksa (undefined) dokunulmaz.
 */
export function reconcileMachine(
  state: SourceState,
  machines: { id: string; name: string }[] | undefined,
): SourceState {
  if (!machines || !state.machineId) return state;
  const hit = machines.find((m) => m.id === state.machineId);
  if (!hit) return { ...state, machineId: null, machineLabel: '' };
  return hit.name === state.machineLabel ? state : { ...state, machineLabel: hit.name };
}

/**
 * Son seçilen makinenin CİHAZDAKİ anahtarı — kullanıcı bazında (aynı tablette iki operatör
 * farklı tezgâha bakabilir). SecureStore anahtar alfabesine uyar ([A-Za-z0-9._-]).
 */
export function lastMachineStorageKey(userId: string | null | undefined): string | null {
  if (!userId) return null;
  return `kk1_last_machine_${userId.replace(/[^A-Za-z0-9._-]/g, '_')}`;
}

/**
 * Diskten okunan son makine forma konur — yalnız operatör henüz kendisi seçmediyse
 * (`state.machineId === null`). Liste geldiyse hemen doğrulanır: listede yoksa
 * (silindi/pasif) sessizce "Makinesiz" kalır; liste yoksa sonraki `reconcileMachine` doğrular.
 */
export function restoreMachine(
  state: SourceState,
  storedId: string | null,
  machines: { id: string; name: string }[] | undefined,
): SourceState {
  if (!storedId || state.machineId !== null) return state;
  return reconcileMachine({ ...state, machineId: storedId, machineLabel: '' }, machines);
}

/** Sunucu 400 `SOURCE_MACHINE_INVALID` → hatırlanan makine bırakılır, liste tazelenir. */
export function isSourceMachineInvalid(err: unknown): boolean {
  const e = err as { status?: unknown; details?: { code?: unknown } } | null;
  return e?.status === 400 && e?.details?.code === 'SOURCE_MACHINE_INVALID';
}

/** Sorgu yeniden denemesi: 4xx (404 eski backend · 403 izin) kesin cevaptır, tekrar denenmez. */
export function retrySourceQuery(failureCount: number, err: unknown): boolean {
  const s = (err as { status?: unknown } | null)?.status;
  if (typeof s === 'number' && s >= 400 && s < 500) return false;
  return failureCount < 1;
}

/**
 * KK1 girişinin KİMLİK parmak izi — gönderim kararı (handleSubmit) ve uçuş kaydı (onMutate)
 * AYNI fonksiyondan okur; iki yerde ayrı alan kümesi seçilirse "aynı yük" hiç eşleşmez ve
 * çift basış iki top doğurur. Makine/sorun dahildir: yalnız onlarda ayrılan iki giriş ayrı toptur.
 */
export function kk1EntryFingerprint(v: InitialEntryRequest): string {
  const defects = v.sourceDefectTypeIds?.length ? [...v.sourceDefectTypeIds].sort().join(',') : '';
  const source = v.sourceMachineId || defects ? `${v.sourceMachineId ?? '-'}/${defects || '-'}` : null;
  return entryFingerprint({
    itemId: v.itemId,
    colorId: v.colorId ?? null,
    initialQty: v.initialQty,
    width: v.width ?? null,
    ownerCustomerId: v.ownerCustomerId ?? null,
    source,
  });
}
