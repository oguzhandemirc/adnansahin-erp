// BEKÇİ — Sevkiyat parti görünümünde çuval işlemleri (Dilim C) masaüstü koşullarıyla aynı mı.
// Negatif sondalar (2026-12-01, bir kezlik, koşuldu ve geri alındı):
//  · `canSplit` → `selectedCount <= sackRollCount` yazıldı → "hepsi seçiliyken bölme pasif" ❌
//  · `buildBulkTagPayload` `removeAll` iken `remove` da gönderdi → "removeAll + remove birlikte gitmez" ❌
import {
  buildBulkTagPayload,
  buildReassignBody,
  bulkDistributeToast,
  bulkOps,
  canSplit,
  checkboxView,
  dropRemoveIntents,
  isCustomerMismatch,
  moveMismatchText,
  moveTargetMeta,
  moveTargets,
  nextIntent,
  pruneRollSelection,
  reassignToast,
  rollOps,
  sackMismatchView,
  sackOpKeys,
  sackTagChips,
  singleDistributeDescription,
  summarizeBulkTagResult,
  tagIntentText,
  tagTextColor,
  tagTriState,
  toggleRoll,
} from './sackOps';

const sack = (id: string, rollCount: number, swatchCount = 0) => ({ id, rollCount, swatchCount });
const tag = (id: string) => ({ id, code: id, name: id, hex: '#ff0000', isActive: true });

describe('çuval ⋮: dağıt yalnız dolu çuvalda', () => {
  it('dolu → dağıt + cari + iz; boş → cari + iz', () => {
    expect(sackOpKeys(sack('a', 2))).toEqual(['distribute', 'customer', 'tags']);
    expect(sackOpKeys(sack('a', 0, 1))).toEqual(['distribute', 'customer', 'tags']);
    expect(sackOpKeys(sack('a', 0))).toEqual(['customer', 'tags']);
  });
  it('açıklama top + kartela sayar', () => {
    expect(singleDistributeDescription(sack('a', 3, 2))).toBe('İçindeki 5 top/kartela serbest depoya çıkacak — istenirse tekrar okutulabilir.');
  });
});

describe('seçili çuvallar: İşlemler', () => {
  it('dağıt yalnız DOLU seçim, sil hepsi', () => {
    const ops = bulkOps([sack('a', 2), sack('b', 0), sack('c', 0, 1)]);
    const d = ops.find((o) => o.key === 'distribute')!;
    const s = ops.find((o) => o.key === 'delete')!;
    expect(d.label).toBe('Dağıt (2)');
    expect(d.sackIds).toEqual(['a', 'c']);
    expect(d.disabled).toBe(false);
    expect(d.hint).toMatch(/1 boş çuval dağıtılmaz/);
    expect(s.label).toBe('Sil (3)');
    expect(s.sackIds).toEqual(['a', 'b', 'c']);
  });
  it('yalnız boş seçim → dağıt pasif ve nedenini söyler; sil boşun tek yolu', () => {
    const ops = bulkOps([sack('b', 0)]);
    expect(ops[0]).toMatchObject({ key: 'distribute', disabled: true, label: 'Dağıt (0)' });
    expect(ops[0].hint).toMatch(/boş çuval dağıtılamaz/);
    expect(ops[1]).toMatchObject({ key: 'delete', disabled: false, hint: 'Seçili boş çuvallar silinir' });
  });
  it('toplu dağıt sonucu: atlanan sessiz geçmez', () => {
    expect(bulkDistributeToast({ message: '2 çuval dağıtıldı', atlanan: [] })).toEqual({ type: 'success', text1: '2 çuval dağıtıldı' });
    const t = bulkDistributeToast({ message: '1 çuval dağıtıldı, 1 çuval atlandı', atlanan: [{ sackNo: 'C-9', sebep: 'S-1 sevkiyatına atanmış' }] });
    expect(t.type).toBe('info');
    expect(t.text2).toBe('C-9: S-1 sevkiyatına atanmış');
  });
});

describe('çuval içinde top seçimi', () => {
  it('seçim tek çuvalda: başka çuvalın topu seçimi oraya taşır; son top çıkınca seçim biter', () => {
    let sel = toggleRoll(null, 's1', 'r1');
    sel = toggleRoll(sel, 's1', 'r2');
    expect([...sel!.ids]).toEqual(['r1', 'r2']);
    sel = toggleRoll(sel, 's2', 'r9');
    expect(sel).toEqual({ sackId: 's2', ids: new Set(['r9']) });
    expect(toggleRoll(sel, 's2', 'r9')).toBeNull();
  });
  it('listeden düşen top/çuval seçimden düşer', () => {
    const sel = { sackId: 's1', ids: new Set(['r1', 'r2']) };
    expect(pruneRollSelection(sel, [{ id: 's1', rolls: [{ id: 'r2' }] as never }])).toEqual({ sackId: 's1', ids: new Set(['r2']) });
    expect(pruneRollSelection(sel, [])).toBeNull();
  });
  it('bölme: kaynakta en az bir top kalmalı (hepsi seçiliyken pasif + nedeni)', () => {
    expect(canSplit(1, 3)).toBe(true);
    expect(canSplit(3, 3)).toBe(false);
    expect(canSplit(0, 3)).toBe(false);
    const split = rollOps(3, 3).find((o) => o.key === 'split')!;
    expect(split.disabled).toBe(true);
    expect(split.hint).toMatch(/en az bir top çuvalda kalmalı/);
    expect(rollOps(2, 3).map((o) => [o.key, o.disabled])).toEqual([
      ['distribute', false],
      ['move', false],
      ['split', false],
    ]);
    expect(rollOps(2, 3)[0].label).toBe('Depoya Çıkar (2)');
  });
});

describe('başka çuvala aktar', () => {
  const t = { id: 't', sackNo: 'C-7', customer: { id: 'c2', name: 'Beta' }, rollCount: 3, totalQty: 120.5, swatchCount: 1 };
  it('kaynak çuval hedeflerde yok', () => {
    expect(moveTargets([t, { ...t, id: 'src' }], 'src').map((r) => r.id)).toEqual(['t']);
  });
  it('farklı cari onay ister; ikisi de müşterisizse aynı sayılır', () => {
    expect(isCustomerMismatch('c1', t)).toBe(true);
    expect(isCustomerMismatch('c2', t)).toBe(false);
    expect(isCustomerMismatch(null, { customer: null })).toBe(false);
    expect(isCustomerMismatch(null, t)).toBe(true);
  });
  it('metinler', () => {
    expect(moveTargetMeta(t)).toBe('3 top · 120,5 m · 1 kartela');
    expect(moveMismatchText({ sourceCustomerName: null, target: t, count: 2 })).toMatch(/^Kaynak çuval Müşterisiz \(genel stok\), hedef çuval Beta müşterisine ait\. 2 top C-7/);
  });
});

describe('cariyi değiştir', () => {
  it('iki alan da açıkça gider; cari değişince şube düşer, değişmezse kalır', () => {
    const s = { customerId: 'c1', branchId: 'b1' };
    expect(buildReassignBody(s, 'c2')).toEqual({ customerId: 'c2', branchId: null });
    expect(buildReassignBody(s, 'c1')).toEqual({ customerId: 'c1', branchId: 'b1' });
    expect(buildReassignBody(s, null)).toEqual({ customerId: null, branchId: null });
  });
  it('etiketi bayatlayan top varsa uyarı', () => {
    expect(reassignToast({ data: {} })).toEqual({ type: 'success', text1: 'Çuval müşterisi güncellendi' });
    expect(reassignToast({ message: '3 topun etiketi yeniden basılmalı', data: { labelsStale: 3 } }).type).toBe('info');
  });
});

describe('iz bırak / kaldır (masaüstü sackTagBulk ikizi)', () => {
  const sacks = [{ tags: [tag('x')] }, { tags: [] }];
  it('üç durum', () => {
    expect(tagTriState(sacks, 'x')).toBe('some');
    expect(tagTriState([{ tags: [tag('x')] }], 'x')).toBe('all');
    expect(tagTriState([{ tags: undefined }], 'x')).toBe('none');
  });
  it('niyet döngüsü dokunmaya geri döner', () => {
    expect(nextIntent('all', 'keep')).toBe('remove');
    expect(nextIntent('all', 'remove')).toBe('keep');
    expect(nextIntent('none', 'keep')).toBe('add');
    expect(nextIntent('some', 'keep')).toBe('add');
    expect(nextIntent('some', 'add')).toBe('remove');
    expect(nextIntent('some', 'remove')).toBe('keep');
  });
  it('kutu görünümü ve metni', () => {
    expect(checkboxView('some', 'keep')).toEqual({ checked: false, indeterminate: true, changed: false });
    expect(checkboxView('none', 'add')).toEqual({ checked: true, indeterminate: false, changed: true });
    expect(tagIntentText('some', 'keep')).toBe('bazısında');
    expect(tagIntentText('all', 'remove')).toBe('kaldırılacak');
  });
  it('gövde: niyet yoksa null; removeAll ile remove birlikte gitmez; add kalır', () => {
    expect(buildBulkTagPayload(['s'], {}, false)).toBeNull();
    expect(buildBulkTagPayload([], { x: 'add' }, false)).toBeNull();
    expect(buildBulkTagPayload(['s'], { x: 'add', y: 'remove' }, false)).toEqual({ sackIds: ['s'], add: ['x'], remove: ['y'] });
    expect(buildBulkTagPayload(['s'], { x: 'add', y: 'remove' }, true)).toEqual({ sackIds: ['s'], add: ['x'], removeAll: true });
    expect(dropRemoveIntents({ x: 'add', y: 'remove' })).toEqual({ x: 'add' });
  });
  it('sonuç: atlanan sessiz geçmez', () => {
    expect(summarizeBulkTagResult({ added: 2, removed: 0, skipped: [] })).toEqual({ type: 'success', text1: '2 iz bırakıldı' });
    const r = summarizeBulkTagResult({ added: 1, removed: 1, skipped: [{ reason: 'a' }, { reason: 'b' }, { reason: 'c' }, { reason: 'd' }] });
    expect(r).toEqual({ type: 'info', text1: '1 iz bırakıldı, 1 iz kaldırıldı', text2: '4 çuval atlandı: a · b · c · +1 çuval' });
  });
  it('çip rengi masaüstüyle aynı eşik; pasif iz gizlenmez, soluk', () => {
    expect(tagTextColor('#000000')).toBe('#ffffff');
    expect(tagTextColor('#ffff00')).toBe('#000000');
    expect(tagTextColor('kırmızı')).toBe('#ffffff');
    expect(sackTagChips([{ ...tag('x'), isActive: false }])).toEqual([{ id: 'x', name: 'x', bg: '#ff0000', fg: '#ffffff', faded: true }]);
  });
});

describe('içerik uyuşmazlığı uyarısı (masaüstü ContentMismatchBanner)', () => {
  const sig = (i: number, severity: 'warning' | 'info') => ({ kind: 'LABEL_DIFFERS' as const, severity, rollId: `r${i}xxxxxxxx`, barcode: i === 0 ? null : `T${i}`, message: `m${i}` });
  it('sinyal yoksa null', () => {
    expect(sackMismatchView([])).toBeNull();
    expect(sackMismatchView(undefined)).toBeNull();
  });
  it('uyarılar somut (ilk 8 top, kalan sayılır); bilgi ayrı', () => {
    const v = sackMismatchView([...Array.from({ length: 10 }, (_, i) => sig(i, 'warning')), sig(20, 'info')])!;
    expect(v.warning!.title).toBe('10 top bu müşteri için uygun olmayabilir');
    expect(v.warning!.lines).toHaveLength(8);
    expect(v.warning!.lines[0].barcode).toBe('r0xxxxxx');
    expect(v.warning!.more).toBe(2);
    expect(v.info).toBe('1 top başka müşteri için üretilmişti — etiketleri bu müşteri için de geçerli, işlem gerekmiyor.');
  });
});
