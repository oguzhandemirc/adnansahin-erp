// =============================================================================
// Sevkiyat parti görünümünde ÇUVAL İŞLEMLERİ (Dilim C; saf — `sackOps.test.ts`).
// Masaüstü emsalleri (`Electron/src/pages/Operations/SackContentEdit/`):
//   · tek çuval "Dağıt (içerik depoya)" + "Boşalan çuvalı da sil" → `DistributeSackDialog`
//     (menüde yalnız DOLU çuvalda; `SackEditorView` `hasContents`)
//   · seçili çuvallar "Dağıt (dolu)" / "Sil (hepsi)" → `SackBulkActions` + `BulkDistributeSacksDialog`
//   · çuval içinde top seçimi → "Depoya Çıkar" / "Başka Çuvala Aktar" / "Seçilenlerden Yeni Çuval"
//     → `SackContentsTable` + `MoveRollsDialog`
//   · "Cariyi değiştir" → `ReassignCustomerDialog`
//   · iz bırak / kaldır (üç durumlu kutu) → `sackTagBulk.ts` (elle taşındı, kaynak `6ba4a967`)
//   · içerik uyuşmazlığı uyarısı → `ContentMismatchBanner`
// Tablet parti görünümündeki her çuval DEPODADIR (`/pool/sacks` = shipmentId NULL) → masaüstünün
// "kilitli (sevkiyata atanmış)" dalı burada doğmaz; yine de sunucu reddederse mesajı aynen gösterilir.
// =============================================================================
import type { PoolSack, PoolSackTag, SackMismatchSignal, SackTargetRow } from '../../../services/packing.service';

type ContentSack = Pick<PoolSack, 'rollCount' | 'swatchCount'>;

/** Dolu çuval (top ya da kartela var) — masaüstü `hasSackContents`. */
export function sackHasContents(s: ContentSack): boolean {
  return s.rollCount + s.swatchCount > 0;
}

// ── Çuval ⋮ menüsüne eklenen maddeler ─────────────────────────────────────────

export type SackOpKey = 'distribute' | 'customer' | 'tags';

export const SACK_OP_LABEL: Record<SackOpKey, string> = {
  distribute: 'Dağıt (içerik depoya)',
  customer: 'Cariyi değiştir',
  tags: 'İz bırak / kaldır',
};

/** "Dağıt" yalnız dolu çuvalda (masaüstü menüsü boş çuvalda maddeyi çizmez; sunucu boşta 400). */
export function sackOpKeys(s: ContentSack): SackOpKey[] {
  return sackHasContents(s) ? ['distribute', 'customer', 'tags'] : ['customer', 'tags'];
}

// ── Tek çuval dağıt ──────────────────────────────────────────────────────────

export function singleDistributeTitle(sackNo: string): string {
  return `Çuval ${sackNo} dağıtılsın mı?`;
}
export function singleDistributeDescription(s: ContentSack): string {
  return `İçindeki ${s.rollCount + s.swatchCount} top/kartela serbest depoya çıkacak — istenirse tekrar okutulabilir.`;
}
export const SINGLE_DISTRIBUTE_ALSO_DELETE = 'Boşalan çuvalı da sil';
export function singleDistributeConfirm(alsoDelete: boolean): string {
  return alsoDelete ? 'Dağıt & Sil' : 'Dağıt';
}
export function singleDistributeResult(sackNo: string, alsoDelete: boolean): string {
  return alsoDelete ? `Çuval ${sackNo} dağıtıldı ve silindi` : `Çuval ${sackNo} dağıtıldı — içerik depoya döndü`;
}

// ── Seçili çuvallar: "İşlemler (n)" ───────────────────────────────────────────

export type BulkOpKey = 'distribute' | 'delete' | 'tags';

export interface BulkOp {
  key: BulkOpKey;
  label: string;
  hint: string;
  disabled: boolean;
  /** İşlemin kapsamı — dağıt yalnız DOLU seçim, sil ve iz hepsi. */
  sackIds: string[];
}

export function bulkOpsTitle(count: number): string {
  return `Seçili ${count} çuval`;
}
export function bulkOpsButtonLabel(count: number): string {
  return `İşlemler (${count})`;
}

/**
 * Seçimin toplu işlemleri (masaüstü `SackBulkActions` ③ + iz): boş çuval dağıtılamaz (sunucu 400) →
 * "Dağıt" DOLU seçime bakar, dolu yoksa pasif ve nedenini söyler; "Sil" boş çuvalın tek yoludur
 * (dolu seçilirse önce boşaltır — önizlemeli).
 */
export function bulkOps(selected: readonly (ContentSack & Pick<PoolSack, 'id'>)[]): BulkOp[] {
  const dolu = selected.filter(sackHasContents);
  const bos = selected.length - dolu.length;
  const all = selected.map((s) => s.id);
  return [
    {
      key: 'distribute',
      label: `Dağıt (${dolu.length})`,
      hint:
        dolu.length === 0
          ? 'Seçimde dolu çuval yok — boş çuval dağıtılamaz'
          : bos > 0
            ? `${bos} boş çuval dağıtılmaz · toplar serbest depoya çıkar, çuval kaydı kalır`
            : 'Toplar serbest depoya çıkar — çuval kaydı silinmez',
      disabled: dolu.length === 0,
      sackIds: dolu.map((s) => s.id),
    },
    {
      key: 'delete',
      label: `Sil (${selected.length})`,
      hint: bos === selected.length ? 'Seçili boş çuvallar silinir' : 'Önce boşaltılır (önizleme gösterilir), sonra silinir',
      disabled: selected.length === 0,
      sackIds: all,
    },
    { key: 'tags', label: `İz bırak / kaldır (${selected.length})`, hint: 'Seçili çuvallara iz', disabled: selected.length === 0, sackIds: all },
  ];
}

export type BulkMode = 'dagit' | 'sil';

export function bulkDistributeTitle(mode: BulkMode): string {
  return mode === 'sil' ? 'Seçili çuvalları boşalt ve sil' : 'Seçili çuvalları dağıt';
}
export function bulkDistributeDescription(mode: BulkMode): string {
  return mode === 'sil'
    ? 'Çuvalların içindeki toplar önce serbest depoya çıkar, sonra çuval kaydı silinir. Toplar kaybolmaz, geri okutulabilir.'
    : 'Çuvalların içindeki toplar serbest depoya çıkar. Çuval kaydı silinmez, toplar geri okutulabilir.';
}
export function bulkDistributeConfirm(mode: BulkMode, count: number): string {
  return mode === 'sil' ? `${count} çuvalı boşalt ve sil` : `${count} çuvalı dağıt`;
}

/** Toplu dağıt sonucu — kısmi başarı sessiz geçmez (masaüstü `sonucToast`). */
export function bulkDistributeToast(res: { message?: string; atlanan: readonly { sackNo: string; sebep: string }[] }): {
  type: 'success' | 'info';
  text1: string;
  text2?: string;
} {
  if (res.atlanan.length === 0) return { type: 'success', text1: res.message ?? 'Çuvallar dağıtıldı' };
  return { type: 'info', text1: res.message ?? 'Bazı çuvallar atlandı', text2: res.atlanan.map((a) => `${a.sackNo}: ${a.sebep}`).join(' · ') };
}

// ── Çuval içinde TOP seçimi ───────────────────────────────────────────────────

/** Top seçimi tek çuvalda yaşar (masaüstü editörü tek çuvaldır): başka çuvalda topa dokunmak seçimi oraya taşır. */
export type RollSelection = { sackId: string; ids: ReadonlySet<string> } | null;

export function toggleRoll(prev: RollSelection, sackId: string, rollId: string): RollSelection {
  if (!prev || prev.sackId !== sackId) return { sackId, ids: new Set([rollId]) };
  const ids = new Set(prev.ids);
  if (ids.has(rollId)) ids.delete(rollId);
  else ids.add(rollId);
  return ids.size === 0 ? null : { sackId, ids };
}

/** Listede artık olmayan çuval/topu seçimden düşürür (taşınan, çıkan top; silinen çuval). */
export function pruneRollSelection(sel: RollSelection, sacks: readonly Pick<PoolSack, 'id' | 'rolls'>[]): RollSelection {
  if (!sel) return null;
  const sack = sacks.find((s) => s.id === sel.sackId);
  if (!sack) return null;
  const present = new Set(sack.rolls.map((r) => r.id));
  const ids = new Set([...sel.ids].filter((id) => present.has(id)));
  return ids.size === 0 ? null : { sackId: sel.sackId, ids };
}

export type RollOpKey = 'distribute' | 'move' | 'split';

export interface RollOp {
  key: RollOpKey;
  label: string;
  hint: string;
  disabled: boolean;
}

/** Bölme: kaynakta en az bir top KALMALI (masaüstü düğmesi pasif, sunucu 400). */
export function canSplit(selectedCount: number, sackRollCount: number): boolean {
  return selectedCount > 0 && selectedCount < sackRollCount;
}

export function rollOps(selectedCount: number, sackRollCount: number): RollOp[] {
  const split = canSplit(selectedCount, sackRollCount);
  return [
    { key: 'distribute', label: `Depoya Çıkar (${selectedCount})`, hint: 'Seçili toplar serbest depoya döner — geri okutulabilir', disabled: selectedCount === 0 },
    { key: 'move', label: 'Başka Çuvala Aktar', hint: 'Hedef: depodaki herhangi bir çuval (aranır)', disabled: selectedCount === 0 },
    {
      key: 'split',
      label: 'Seçilenlerden Yeni Çuval',
      hint: split
        ? 'Seçilenler yeni bir çuvala ayrılır (yeni çuval partisiz, carinin havuzunda doğar)'
        : 'Tüm toplar seçili — bölmek için en az bir top çuvalda kalmalı',
      disabled: !split,
    },
  ];
}

export function rollOpsTitle(sackNo: string, count: number): string {
  return `${sackNo} · ${count} top seçili`;
}

// ── Başka çuvala aktar: hedef seçici ─────────────────────────────────────────

export function moveRollsTitle(count: number): string {
  return `${count} top hangi çuvala aktarılsın?`;
}
export const MOVE_ROLLS_DESCRIPTION =
  'Depodaki (sevk edilmemiş) çuvallar listelenir. Farklı müşterinin çuvalı da seçilebilir — onay istenir.';
export const CUSTOMERLESS_LABEL = 'Müşterisiz (genel stok)';

/** Hedef listesi: kaynak çuval hariç (sunucu "kaynak ve hedef aynı olamaz" der). */
export function moveTargets<T extends Pick<SackTargetRow, 'id'>>(rows: readonly T[], sourceSackId: string): T[] {
  return rows.filter((r) => r.id !== sourceSackId);
}

/** Farklı cari mi — ikisi de müşterisizse AYNI sayılır (masaüstü `pickTarget`). */
export function isCustomerMismatch(sourceCustomerId: string | null, target: Pick<SackTargetRow, 'customer'>): boolean {
  return (target.customer?.id ?? null) !== sourceCustomerId;
}

export function moveTargetMeta(t: Pick<SackTargetRow, 'rollCount' | 'totalQty' | 'swatchCount'>): string {
  const m = Number(t.totalQty).toLocaleString('tr-TR', { useGrouping: false, maximumFractionDigits: 1 });
  return `${t.rollCount} top · ${m} m${t.swatchCount > 0 ? ` · ${t.swatchCount} kartela` : ''}`;
}

export function moveMismatchText(p: { sourceCustomerName: string | null; target: Pick<SackTargetRow, 'customer' | 'sackNo'>; count: number }): string {
  return (
    `Kaynak çuval ${p.sourceCustomerName ?? CUSTOMERLESS_LABEL}, hedef çuval ${p.target.customer?.name ?? CUSTOMERLESS_LABEL} müşterisine ait. ` +
    `${p.count} top ${p.target.sackNo} çuvalına taşınacak. Aktarma engellenmiyor — mal fiziksel olarak yer değiştirir; emin misiniz?`
  );
}

// ── Cariyi değiştir ──────────────────────────────────────────────────────────

export const REASSIGN_TITLE = 'Çuval Müşterisini Değiştir';
export const REASSIGN_DESCRIPTION =
  'Yalnız sevkiyata girmemiş (depodaki) çuvalda değiştirilebilir. Boş bırakırsan çuval müşterisiz (genel stok) olur, sevkiyat kurarken atanır.';
/** Seçicideki "müşterisiz" satırının değeri (gerçek UUID ile çakışmaz). */
export const CUSTOMERLESS_VALUE = '__musterisiz__';

/**
 * Gövde — şema `.strict()` ve İKİ alan AÇIKÇA gider. Cari değişmezse mevcut şube korunur; değişirse
 * şube düşer (masaüstü: "müşteri değişince eski şube geçersiz"). Tablette şube seçici yok.
 */
export function buildReassignBody(
  sack: { customerId: string | null; branchId: string | null },
  picked: string | null,
): { customerId: string | null; branchId: string | null } {
  return { customerId: picked, branchId: picked !== null && picked === sack.customerId ? sack.branchId : null };
}

export function reassignToast(res: { message?: string; data: { labelsStale?: number } }): { type: 'success' | 'info'; text1: string; text2?: string } {
  const stale = res.data.labelsStale ?? 0;
  if (stale > 0) {
    return {
      type: 'info',
      text1: res.message ?? `${stale} topun etiketi yeniden basılmalı`,
      text2: 'Yeni müşterinin kendi etiket şablonu var — bu topların üstündeki etiket artık geçerli değil.',
    };
  }
  return { type: 'success', text1: 'Çuval müşterisi güncellendi' };
}

// ── İz bırak / kaldır (masaüstü `sackTagBulk.ts` ikizi) ───────────────────────

/** Bir izin seçili çuvallardaki durumu — ÜÇ DURUM: "kaldırdım" ile "dokunmadım" ayrışsın. */
export type TagTriState = 'all' | 'some' | 'none';
/** Kullanıcının bir iz üzerindeki kararı. */
export type TagIntent = 'add' | 'remove' | 'keep';

export function tagTriState(sacks: readonly Pick<PoolSack, 'tags'>[], tagId: string): TagTriState {
  if (sacks.length === 0) return 'none';
  const hit = sacks.filter((s) => (s.tags ?? []).some((t) => t.id === tagId)).length;
  if (hit === 0) return 'none';
  return hit === sacks.length ? 'all' : 'some';
}

/** hepsinde → kaldır → (dokunma) · bazısında → ekle → kaldır → (dokunma) · hiçbirinde → ekle → (dokunma). */
export function nextIntent(state: TagTriState, current: TagIntent): TagIntent {
  if (state === 'all') return current === 'keep' ? 'remove' : 'keep';
  if (state === 'none') return current === 'keep' ? 'add' : 'keep';
  if (current === 'keep') return 'add';
  if (current === 'add') return 'remove';
  return 'keep';
}

export function checkboxView(state: TagTriState, intent: TagIntent): { checked: boolean; indeterminate: boolean; changed: boolean } {
  if (intent === 'add') return { checked: true, indeterminate: false, changed: true };
  if (intent === 'remove') return { checked: false, indeterminate: false, changed: true };
  return { checked: state === 'all', indeterminate: state === 'some', changed: false };
}

/** Satırın sağındaki niyet/durum metni — kararın metni olmadan üç durum görünmez olurdu. */
export function tagIntentText(state: TagTriState, intent: TagIntent): string {
  if (intent === 'add') return 'bırakılacak';
  if (intent === 'remove') return 'kaldırılacak';
  return state === 'all' ? 'hepsinde' : state === 'some' ? 'bazısında' : '';
}

export interface BulkTagPayload {
  sackIds: string[];
  add?: string[];
  remove?: string[];
  removeAll?: boolean;
}

/**
 * Gövde — `removeAll` ile `remove` BİRLİKTE gitmez (sunucu 400); niyet yoksa `null` (boş gövde
 * "Uygulanacak etiket seçilmedi" 400'ü alırdı — kullanıcı bir şey yapmamıştır, hata değildir).
 */
export function buildBulkTagPayload(sackIds: readonly string[], intents: Record<string, TagIntent>, removeAll: boolean): BulkTagPayload | null {
  if (sackIds.length === 0) return null;
  const add = Object.entries(intents).filter(([, v]) => v === 'add').map(([k]) => k);
  const remove = removeAll ? [] : Object.entries(intents).filter(([, v]) => v === 'remove').map(([k]) => k);
  if (!removeAll && add.length === 0 && remove.length === 0) return null;
  return { sackIds: [...sackIds], ...(add.length ? { add } : {}), ...(remove.length ? { remove } : {}), ...(removeAll ? { removeAll: true } : {}) };
}

/** "Tüm izleri kaldır" açılınca tek tek kaldırmalar düşer; ekleme niyetleri kalır ("temizle, sonra şunu bırak"). */
export function dropRemoveIntents(intents: Record<string, TagIntent>): Record<string, TagIntent> {
  return Object.fromEntries(Object.entries(intents).filter(([, v]) => v !== 'remove'));
}

/** Sonuç — `skipped` SESSİZCE YUTULMAZ (operatör "bıraktım" sanmasın). */
export function summarizeBulkTagResult(res: { added: number; removed: number; skipped: readonly { reason: string }[] }): {
  type: 'success' | 'info';
  text1: string;
  text2?: string;
} {
  const parts: string[] = [];
  if (res.added) parts.push(`${res.added} iz bırakıldı`);
  if (res.removed) parts.push(`${res.removed} iz kaldırıldı`);
  const text1 = parts.length ? parts.join(', ') : 'Değişiklik yok';
  if (res.skipped.length === 0) return { type: 'success', text1 };
  const shown = res.skipped.slice(0, 3).map((s) => s.reason);
  const rest = res.skipped.length - shown.length;
  return { type: 'info', text1, text2: `${res.skipped.length} çuval atlandı: ${shown.join(' · ')}${rest > 0 ? ` · +${rest} çuval` : ''}` };
}

export function tagsSheetTitle(count: number, singleSackNo: string | null): string {
  return singleSackNo ? `${singleSackNo} çuvalına iz` : `Seçili ${count} çuvala iz`;
}
export const TAGS_SHEET_HINT = 'Kutuya dokundukça: bırak → kaldır → dokunma.';

/** İz çipinin yazı rengi — masaüstü `isDarkHex` ikizi: BT.601 parlaklık < 0,6 ya da geçersiz hex → koyu zemin, beyaz yazı. */
export function tagTextColor(hex: string): '#ffffff' | '#000000' {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return '#ffffff';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.6 ? '#ffffff' : '#000000';
}

/** Satırdaki iz çipleri: etkin olmayan (katalogdan çıkmış) iz soluk çizilir ama GİZLENMEZ. */
export function sackTagChips(tags: readonly PoolSackTag[] | undefined): { id: string; name: string; bg: string; fg: string; faded: boolean }[] {
  return (tags ?? []).map((t) => ({ id: t.id, name: t.name, bg: t.hex, fg: tagTextColor(t.hex), faded: !t.isActive }));
}

// ── İçerik uyuşmazlığı uyarısı (açık çuval = masaüstü editörü) ────────────────

export interface SackMismatchView {
  /** Sarı uyarı — yoksa null. */
  warning: { title: string; lines: { key: string; barcode: string; message: string }[]; more: number } | null;
  /** Gri bilgi ("başka müşteri için üretilmişti") — yoksa null. */
  info: string | null;
}

/** Masaüstü `ContentMismatchBanner`: uyarılar somut (ilk 8 top), bilgi ayrı kutuda. Sinyal yoksa null. */
export function sackMismatchView(signals: readonly SackMismatchSignal[] | undefined): SackMismatchView | null {
  const all = signals ?? [];
  if (all.length === 0) return null;
  const warnings = all.filter((s) => s.severity === 'warning');
  const infos = all.filter((s) => s.severity === 'info');
  return {
    warning:
      warnings.length > 0
        ? {
            title: `${warnings.length} top bu müşteri için uygun olmayabilir`,
            lines: warnings.slice(0, 8).map((s) => ({ key: `${s.rollId}-${s.kind}`, barcode: s.barcode ?? s.rollId.slice(0, 8), message: s.message })),
            more: Math.max(0, warnings.length - 8),
          }
        : null,
    info: infos.length > 0 ? `${infos.length} top başka müşteri için üretilmişti — etiketleri bu müşteri için de geçerli, işlem gerekmiyor.` : null,
  };
}
export const MISMATCH_FOOT = 'Bu bir uyarıdır — sevki engellemez.';
