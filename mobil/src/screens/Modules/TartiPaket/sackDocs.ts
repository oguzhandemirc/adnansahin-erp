// =============================================================================
// Çeki Listesi / İçerik Dökümü — NEREDEN açılır, KAPSAMI ne (saf; `sackDocs.test.ts`).
// Masaüstü emsali: `SackBulkActions` (seçim → "Çeki Listesi" + "İçerik Dökümü (n)"; parti
// içinde seçimsiz → "Parti Dökümü", kapsam SUNUCUDA `packingGroupId`), `SackEditorView`
// (tek çuval "İçerik Dökümü"). Mobil girişler: seçim "İşlemler (n)" · parti ⋮ · çuval ⋮.
// Parti ⋮ "Çeki listesi" masaüstündeki "partide tümünü seç → Çeki Listesi"nin kısayoludur:
// cari havuzu (`/pool/sacks`, cursor'suz TAM liste) partinin bütün depo çuvallarını verir.
// =============================================================================
import type { ContentDumpScope } from '../../../services/sackDocs.service';

export type SackDocJob =
  | { kind: 'pick'; sackIds: string[]; title: string }
  | { kind: 'dump'; scope: ContentDumpScope; title: string; scopeLabel?: string };

/** Sunucu tavanı (`pick-list` · `content-dump` zod `max(200)`): aşan seçimde istek atılmaz. */
export const SACK_DOC_MAX = 200;

export const PICK_LIST_HINT = 'Sahada çuval aramak için gruplu özet (ürün·renk·en) — top barkodu içermez';
export const DUMP_HINT = 'Çuvalın içindeki topların dökümü (barkod bazında)';

export function pickJob(sackIds: readonly string[]): SackDocJob {
  return { kind: 'pick', sackIds: [...sackIds], title: `Çeki Listesi — ${sackIds.length} çuval` };
}

export function dumpJobForSacks(sacks: readonly { id: string; sackNo: string }[]): SackDocJob {
  const title = sacks.length === 1 ? `İçerik Dökümü — ${sacks[0]!.sackNo}` : `İçerik Dökümü — ${sacks.length} çuval`;
  return { kind: 'dump', scope: { sackIds: sacks.map((s) => s.id) }, title };
}

/** Parti dökümü: kapsam SUNUCUDA (`packingGroupId`); kâğıt partinin adını yazar (ad park yeri, kodla birlikte). */
export function dumpJobForLot(lot: { id: string; name: string; code?: string | null }): SackDocJob {
  const label = lot.code && lot.code !== lot.name ? `${lot.name} (${lot.code})` : lot.name;
  return { kind: 'dump', scope: { packingGroupId: lot.id }, title: `Parti Dökümü — ${label}`, scopeLabel: label };
}

/** Tavan aşımı metni (istek atılmadan söylenir) — yoksa null. Parti dökümü kapsamını sunucu sayar. */
export function docLimitText(job: SackDocJob): string | null {
  const n = job.kind === 'pick' ? job.sackIds.length : 'sackIds' in job.scope ? job.scope.sackIds.length : 0;
  return n > SACK_DOC_MAX ? `Bir belgede en fazla ${SACK_DOC_MAX} çuval olabilir (seçili ${n}).` : null;
}

export interface DocMenuItem {
  key: 'doc-pick' | 'doc-dump';
  icon: string;
  label: string;
  hint: string;
  job: SackDocJob;
}

/** Seçim "İşlemler (n)" altındaki belge maddeleri (masaüstü ② ÇIKTI kümesi). */
export function bulkDocItems(selected: readonly { id: string; sackNo: string }[]): DocMenuItem[] {
  if (selected.length === 0) return [];
  return [
    { key: 'doc-pick', icon: 'clipboard-list-outline', label: `Çeki listesi (${selected.length})`, hint: PICK_LIST_HINT, job: pickJob(selected.map((s) => s.id)) },
    { key: 'doc-dump', icon: 'file-search-outline', label: `İçerik dökümü (${selected.length})`, hint: DUMP_HINT, job: dumpJobForSacks(selected) },
  ];
}

/**
 * Parti ⋮ belge maddeleri: yalnız parti modu + açık + depoda çuvalı olan partide (`sackIds` =
 * partinin depo çuvalları). Sevk edilmiş (CLOSED) partide yok — döküm kapsamı havuz çuvalıdır.
 */
export function lotDocItems(p: {
  lotMode: boolean;
  lot: { id: string; name: string; code?: string | null; status?: string } | null;
  sackIds: readonly string[];
}): DocMenuItem[] {
  if (!p.lotMode || !p.lot || p.lot.status === 'CLOSED' || p.sackIds.length === 0) return [];
  return [
    { key: 'doc-dump', icon: 'file-search-outline', label: 'Parti dökümü', hint: `${p.sackIds.length} çuvalın top bazlı dökümü`, job: dumpJobForLot(p.lot) },
    { key: 'doc-pick', icon: 'clipboard-list-outline', label: `Çeki listesi (${p.sackIds.length})`, hint: PICK_LIST_HINT, job: pickJob(p.sackIds) },
  ];
}

/** Tek çuval ⋮ "İçerik dökümü" (masaüstü çuval editörü). */
export function singleDocItem(sack: { id: string; sackNo: string }): DocMenuItem {
  return { key: 'doc-dump', icon: 'file-search-outline', label: 'İçerik dökümü', hint: DUMP_HINT, job: dumpJobForSacks([sack]) };
}

/** Yazdırma iptali (kullanıcı sistem diyaloğunu kapattı) hata sayılmaz — irsaliye ekranıyla aynı ölçüt. */
export function isPrintCancel(e: unknown): boolean {
  return /did not complete|cancel/i.test((e as Error)?.message ?? '');
}
