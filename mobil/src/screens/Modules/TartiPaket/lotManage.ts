// =============================================================================
// Sevk partisi YÖNETİMİ — parti içi ⋮ menüsü, "Adı / notu düzenle", "Partiye Al",
// "Çuvalları havuza çıkar…", "Topları depoya çek…", "Sil (yalnız boş parti)"
// (saf; `lotManage.test.ts`). Masaüstü emsalleri: `PackingLotHeader.LotRowMenu`,
// `PackingGroupEditDialog`, `AssignPackingGroupDialog`, `PackingLotActions`,
// `BulkDistributeSacksDialog` (mod "sil"). Parti bir YAFTADIR: stok düşmez.
// =============================================================================
import type { PackingGroupSummary } from '../../../services/packing.service';
import type { ShippingPermission } from '../../../types/permissions';
import { fmtMeters } from './lotShip';

/** "Sil" izni — sunucu `LOT_MANAGE` kümesi (`shipping.routes.ts`). */
export const LOT_MANAGE_PERMISSION: ShippingPermission = 'shipping:packing-lot';

type MenuLot = Pick<PackingGroupSummary, 'sackCount' | 'status' | 'shippedSackCount'>;

export type LotMenuKey = 'edit' | 'release' | 'distribute' | 'delete';

export const LOT_MENU_LABEL: Record<LotMenuKey, string> = {
  edit: 'Adı / notu düzenle',
  release: 'Çuvalları havuza çıkar…',
  distribute: 'Topları depoya çek…',
  delete: 'Sil (yalnız boş parti)',
};

/** Hiç çuvalı olmamış parti (sevk edilmiş çuvalı da yok). Alan gelmezse SİLİNEMEZ sayılır (fail-closed). */
export function lotDeletable(lot: Pick<PackingGroupSummary, 'sackCount' | 'shippedSackCount'>): boolean {
  return lot.sackCount === 0 && lot.shippedSackCount === 0;
}

/**
 * Parti ⋮ menüsünün maddeleri. Parti modu kapalıyken / havuzda / parti bulunamazken / sevk
 * edilmiş partide HİÇBİR madde yok (menü çizilmez). Toplu eylemler yalnız açık + çuvallı
 * partide; "Sil" yalnız boş partide VE `shipping:packing-lot` izni varken (masaüstü maddeyi
 * pasif gösterir — mobilde yer dar, hiç çizilmez). "Sevk Et" menüde yok: alt menüde.
 */
export function lotMenuItems(p: { lotMode: boolean; lot: MenuLot | null; canManage: boolean }): LotMenuKey[] {
  if (!p.lotMode || !p.lot || p.lot.status === 'CLOSED') return [];
  const keys: LotMenuKey[] = ['edit'];
  if (p.lot.sackCount > 0) keys.push('release', 'distribute');
  if (p.canManage && lotDeletable(p.lot)) keys.push('delete');
  return keys;
}

// ── Adı / notu düzenle ────────────────────────────────────────────────────────

export const LOT_NAME_MAX = 64;
export const LOT_NOTE_MAX = 500;

/**
 * PATCH gövdesi — masaüstüyle aynı: ad yalnız DOLU ve DEĞİŞMİŞse gider (boş ad eski adı
 * korur; sunucu boş adı zaten reddeder), not her zaman gider (boş → null = temizle).
 */
export function buildLotUpdateBody(lot: Pick<PackingGroupSummary, 'name'>, name: string, note: string): { name?: string; note: string | null } {
  const ad = name.trim();
  return { ...(ad && ad !== lot.name ? { name: ad } : {}), note: note.trim() || null };
}

/** Kaydedilecek bir şey var mı (gereksiz istek + audit satırı açılmasın). */
export function lotEditDirty(lot: Pick<PackingGroupSummary, 'name' | 'note'>, name: string, note: string): boolean {
  const body = buildLotUpdateBody(lot, name, note);
  return body.name !== undefined || body.note !== (lot.note?.trim() || null);
}

/** Elle ad sıra numarasını bırakır — masaüstündeki uyarı (yalnız numaralı partide, ad değişince). */
export function lotRenameWarning(lot: Pick<PackingGroupSummary, 'name' | 'seq'>, name: string): string | null {
  const ad = name.trim();
  if (lot.seq == null || !ad || ad === lot.name) return null;
  return `Adı elle değiştirdiğinizde bu grup sıra numarasını bırakır (${lot.name}); sıradaki yeni grup o numarayı KULLANMAZ, sayaç bulunduğu yerden devam eder.`;
}

export const LOT_EDIT_DESCRIPTION =
  'Parti adı, ayar açıksa irsaliye/çeki listesine ve çuval etiketine basılır — müşterinin göreceği bir addır.';

// ── Partiye Al ────────────────────────────────────────────────────────────────

export type AssignTarget =
  | { kind: 'new' }
  | { kind: 'lot'; id: string; name: string; sackCount: number }
  | { kind: 'pool' };

/**
 * Hedef listesi: "Yeni parti oluştur" + carinin AÇIK partileri (bulunulan parti hariç — kendine
 * taşımak anlamsız) + parti içindeysen "Havuza çıkar (partisiz)". Havuz görünümünde havuz hedefi yok.
 */
export function assignTargets(p: {
  lots: readonly Pick<PackingGroupSummary, 'id' | 'name' | 'sackCount' | 'status'>[];
  currentLotId: string | null;
}): AssignTarget[] {
  const lots = p.lots
    .filter((l) => l.id !== p.currentLotId && l.status !== 'CLOSED')
    .map((l): AssignTarget => ({ kind: 'lot', id: l.id, name: l.name, sackCount: l.sackCount }));
  return [{ kind: 'new' }, ...lots, ...(p.currentLotId ? [{ kind: 'pool' } as const] : [])];
}

/**
 * Seçimin carisi + engel — masaüstü `useAssignGroup` metinleri AYNEN: parti cariye özeldir.
 * Parti içi görünümde küme hep tek caridedir (engel doğmaz); "Tüm Çuvallar"da doğabilir.
 */
export function assignBlock(rows: readonly { customer: { id: string } | null }[]): { customerId: string | null; block: string | null } {
  const ids = [...new Set(rows.map((r) => r.customer?.id).filter((v): v is string => !!v))];
  const customerId = ids.length === 1 ? ids[0] : null;
  if (rows.some((r) => !r.customer)) return { customerId, block: 'Seçimde müşterisiz çuval var — grup cariye özeldir.' };
  if (!customerId) return { customerId: null, block: 'Seçimde birden çok cari var — grup cariye özeldir, tek cari seçin.' };
  return { customerId, block: null };
}

export function assignTargetKey(t: AssignTarget): string {
  return t.kind === 'lot' ? t.id : t.kind;
}

export function assignTargetLabel(t: AssignTarget): string {
  if (t.kind === 'new') return 'Yeni sevk partisi (numarayı sistem verir)';
  if (t.kind === 'pool') return 'Havuza çıkar (partisiz)';
  return `${t.name} — ${t.sackCount} açık çuval`;
}

/** Hedef tek dokunuşla değil "Ata" ile uygulanır; düğme etiketi. */
export function assignButtonLabel(count: number): string {
  return `Partiye Al (${count})`;
}

export function assignDescription(count: number): string {
  return `${count} çuval seçilen sevk partisine alınacak ve orada YENİ ambalaj numarası alacak. Başka bir partiden geliyorsa eski numarası o partide boşluk olarak kalır (geri verilmez).`;
}

export type AssignRequest =
  | { op: 'create'; body: { customerId: string; sackIds: string[]; note?: string; clientToken: string } }
  | { op: 'add'; groupId: string; sackIds: string[] }
  | { op: 'remove'; sackIds: string[] };

/** Hedefe göre uç + gövde (masaüstü `useAssignGroup` ikizi; havuz hedefi `remove-sacks`). */
export function buildAssignRequest(
  t: AssignTarget,
  p: { customerId: string; sackIds: readonly string[]; note: string; clientToken: string },
): AssignRequest {
  const sackIds = [...p.sackIds];
  if (t.kind === 'lot') return { op: 'add', groupId: t.id, sackIds };
  if (t.kind === 'pool') return { op: 'remove', sackIds };
  const note = p.note.trim();
  return { op: 'create', body: { customerId: p.customerId, sackIds, ...(note ? { note } : {}), clientToken: p.clientToken } };
}

export function assignSuccessText(count: number, t: AssignTarget, createdName: string | null): string {
  if (t.kind === 'pool') return `${count} çuval partiden çıkarıldı → carinin havuzu`;
  return `${count} çuval "${createdName ?? (t.kind === 'lot' ? t.name : '')}" partisine alındı.`;
}

// ── Çuvalları havuza çıkar ────────────────────────────────────────────────────

export type ReleaseTarget = 'CUSTOMER' | 'GENERAL';

export const RELEASE_OPTIONS: readonly { value: ReleaseTarget; title: string; description: string }[] = [
  { value: 'CUSTOMER', title: 'Carinin havuzuna', description: 'Çuval bu caride kalır, yalnız parti bağı ve ambalaj no düşer.' },
  {
    value: 'GENERAL',
    title: 'Genel havuza (carisiz)',
    description: 'Cari bağı da düşer — çuval sahipsiz depo stoğu olur, sevkte cari yeniden seçilir.',
  },
];

export const RELEASE_DESCRIPTION =
  'Partideki depodaki tüm çuvallar partiden çıkar; toplar çuvalda kalır, çuval kaydı silinmez. Planlı sevkiyata girmiş çuval atlanır. Parti boşalır ama silinmez.';

export function releaseTitle(lotName: string): string {
  return `${lotName}: çuvalları havuza çıkar`;
}

export function releaseConfirmLabel(sackCount: number): string {
  return `Çıkar (${sackCount} çuval)`;
}

// ── Topları depoya çek (önizlemeli; boşalt + çuval kaydını sil) ──────────────

type PreviewSack = { sackId: string; sackNo: string; rollCount: number; totalMeters: number; engel: string | null };

/** Önizleme satırları: uygun (boşaltılıp silinecek) ve engelli (sebebiyle, ONAYDAN ÖNCE görünür). */
export function splitDistributePreview<T extends PreviewSack>(sacks: readonly T[]): { uygun: T[]; engelli: T[] } {
  return { uygun: sacks.filter((s) => !s.engel), engelli: sacks.filter((s) => !!s.engel) };
}

export function distributeTitle(lotName: string): string {
  return `${lotName}: topları depoya çek`;
}
export const DISTRIBUTE_DESCRIPTION =
  'Çuvalların içindeki toplar önce serbest depoya çıkar, sonra çuval kaydı silinir. Toplar kaybolmaz, geri okutulabilir.';

export function distributeSummaryText(ozet: { dagitilacak: number; toplamTop: number; toplamMetraj: number }): string {
  return `${ozet.dagitilacak} çuval dağıtılacak — ${ozet.toplamTop} top / ${Math.round(ozet.toplamMetraj)} m depoya çıkacak.`;
}

export function distributeSackLine(s: PreviewSack): string {
  return `${s.sackNo} · ${s.rollCount} top · ${fmtMeters(s.totalMeters)}`;
}

export function distributeConfirmLabel(count: number): string {
  return `${count} çuvalı boşalt ve sil`;
}

/** Sonuç: kısmi başarı sessiz geçmez — atlanan çuval adıyla söylenir. */
export function distributeResultText(done: number, skipped: readonly { sackNo: string; sebep: string }[]): string {
  const head = `${done} çuval boşaltıldı ve silindi`;
  return skipped.length === 0 ? head : `${head} · atlanan: ${skipped.map((a) => `${a.sackNo}: ${a.sebep}`).join(' · ')}`;
}

// ── Parti içi alt menü ────────────────────────────────────────────────────────

/**
 * Alt menünün tuşları. Seçim varken "Listeden" ve "Kartela" yerini seçimin eylemlerine bırakır:
 * "Partiye Al (n)" (yalnız sevk partisi modunda) + "İşlemler (n)" (dağıt · sil · iz — tek sayfa);
 * "Sevk Et" yerinde kalır, tuş sayısı 5'i aşmaz. Donanım modunda "okut" ayrıca düşer (`barActionsFor`).
 * Açık çuvalda top seçimi varken "Top İşlemleri (k)" de alt menüye çıkar (çuval içi çubuk uzun
 * çuvalda ekran dışında kalır); çuval seçimiyle birlikte gelirse 5 sınırı için "Partiye Al" düşer.
 */
export function lotBarKeys(p: { selecting: boolean; lotMode: boolean; rollSelecting?: boolean }): string[] {
  if (p.rollSelecting) return ['okut', 'yeni-cuval', 'top-islemleri', ...(p.selecting ? ['islemler'] : []), 'sevk'];
  if (p.selecting) return ['okut', 'yeni-cuval', ...(p.lotMode ? ['partiye-al'] : []), 'islemler', 'sevk'];
  return ['okut', 'yeni-cuval', 'listeden', 'kartela', 'sevk'];
}

/** Alt menüdeki top seçimi tuşunun etiketi. */
export function rollOpsButtonLabel(count: number): string {
  return `Top İşlemleri (${count})`;
}

/** Parti notu satırı (özet şeridinin altında, tek satır). Notsuz partide düzenlemeye çağrı. */
export function lotNoteStripText(note: string | null | undefined): { text: string; empty: boolean } {
  const n = note?.replace(/\s+/g, ' ').trim();
  return n ? { text: n, empty: false } : { text: 'Parti notu ekle…', empty: true };
}
