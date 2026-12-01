// BEKÇİ — tablet sevk partisi yönetimi (masaüstü `LotRowMenu` / `AssignPackingGroupDialog` /
// `PackingLotActions` / `BulkDistributeSacksDialog` ikizi).
// Negatif sonda: `lotMenuItems` izni yok saydı → "⭐ izin yoksa Sil hiç çıkmaz" kırmızı;
// `buildAssignRequest` havuz hedefini `add`e çevirdi → "⭐ havuz hedefi remove-sacks" kırmızı.
import {
  LOT_MANAGE_PERMISSION,
  assignSuccessText,
  assignTargetLabel,
  assignTargets,
  buildAssignRequest,
  buildLotUpdateBody,
  distributeConfirmLabel,
  distributeResultText,
  distributeSummaryText,
  distributeTitle,
  lotBarKeys,
  rollOpsButtonLabel,
  lotDeletable,
  lotEditDirty,
  lotMenuItems,
  lotNoteStripText,
  lotRenameWarning,
  releaseConfirmLabel,
  releaseTitle,
  splitDistributePreview,
} from './lotManage';

const lot = (over: Partial<{ sackCount: number; status: 'OPEN' | 'CLOSED'; shippedSackCount: number }> = {}) => ({
  sackCount: 3,
  status: 'OPEN' as const,
  shippedSackCount: 0,
  ...over,
});

describe('parti ⋮ menüsü — görünürlük', () => {
  it('izin kodu sunucunun LOT_MANAGE kümesi', () => {
    expect(LOT_MANAGE_PERMISSION).toBe('shipping:packing-lot');
  });
  it('çuvallı açık parti: düzenle + havuza çıkar + depoya çek (Sil yok)', () => {
    expect(lotMenuItems({ lotMode: true, lot: lot(), canManage: true })).toEqual(['edit', 'release', 'distribute']);
  });
  it('boş parti + izin: düzenle + Sil', () => {
    expect(lotMenuItems({ lotMode: true, lot: lot({ sackCount: 0 }), canManage: true })).toEqual(['edit', 'delete']);
  });
  it('⭐ izin yoksa Sil hiç çıkmaz', () => {
    expect(lotMenuItems({ lotMode: true, lot: lot({ sackCount: 0 }), canManage: false })).toEqual(['edit']);
  });
  it('sevk edilmiş çuvalı olan parti silinmez; alan gelmezse silinmez (fail-closed)', () => {
    expect(lotMenuItems({ lotMode: true, lot: lot({ sackCount: 0, shippedSackCount: 2 }), canManage: true })).toEqual(['edit']);
    expect(lotDeletable({ sackCount: 0, shippedSackCount: undefined })).toBe(false);
  });
  it('⭐ parti modu kapalı / parti yok / sevk edilmiş parti: menü boş', () => {
    expect(lotMenuItems({ lotMode: false, lot: lot(), canManage: true })).toEqual([]);
    expect(lotMenuItems({ lotMode: true, lot: null, canManage: true })).toEqual([]);
    expect(lotMenuItems({ lotMode: true, lot: lot({ status: 'CLOSED' }), canManage: true })).toEqual([]);
  });
});

describe('adı / notu düzenle — PATCH gövdesi', () => {
  const g = { name: 'P-3', note: 'eski', seq: 3 };
  it('ad değişmediyse gönderilmez, not her zaman gider', () => {
    expect(buildLotUpdateBody(g, 'P-3', ' yeni ')).toEqual({ note: 'yeni' });
  });
  it('boş ad eski adı korur; boş not null (temizle)', () => {
    expect(buildLotUpdateBody(g, '  ', '')).toEqual({ note: null });
  });
  it('değişen ad kırpılarak gider', () => {
    expect(buildLotUpdateBody(g, ' Cuma tırı ', 'eski')).toEqual({ name: 'Cuma tırı', note: 'eski' });
  });
  it('değişiklik yoksa kaydet pasif', () => {
    expect(lotEditDirty(g, 'P-3', 'eski ')).toBe(false);
    expect(lotEditDirty({ name: 'P-3', note: null }, 'P-3', '')).toBe(false);
    expect(lotEditDirty(g, 'P-3', '')).toBe(true);
  });
  it('numaralı partide ad değişince sıra numarası uyarısı', () => {
    expect(lotRenameWarning(g, 'Cuma')).toContain('sıra numarasını bırakır (P-3)');
    expect(lotRenameWarning(g, 'P-3')).toBeNull();
    expect(lotRenameWarning({ name: 'X', seq: null }, 'Y')).toBeNull();
  });
});

describe('Partiye Al — hedefler ve istek', () => {
  const lots = [
    { id: 'a', name: 'P-1', sackCount: 4, status: 'OPEN' as const },
    { id: 'b', name: 'P-2', sackCount: 0, status: 'OPEN' as const },
  ];
  it('parti içinde: yeni + diğer açık partiler (bulunulan hariç) + havuz', () => {
    const t = assignTargets({ lots, currentLotId: 'a' });
    expect(t.map(assignTargetLabel)).toEqual(['Yeni sevk partisi (numarayı sistem verir)', 'P-2 — 0 açık çuval', 'Havuza çıkar (partisiz)']);
  });
  it('havuz görünümünde havuz hedefi yok', () => {
    expect(assignTargets({ lots, currentLotId: null }).map((x) => x.kind)).toEqual(['new', 'lot', 'lot']);
  });
  const base = { customerId: 'c1', sackIds: ['s1', 's2'], note: '', clientToken: 't1' };
  it('yeni parti: POST /packing-groups gövdesi (not boşsa yok, token var)', () => {
    expect(buildAssignRequest({ kind: 'new' }, base)).toEqual({
      op: 'create',
      body: { customerId: 'c1', sackIds: ['s1', 's2'], clientToken: 't1' },
    });
    expect(buildAssignRequest({ kind: 'new' }, { ...base, note: ' cuma ' })).toMatchObject({ body: { note: 'cuma' } });
  });
  it('var olan parti: POST /packing-groups/:id/sacks', () => {
    expect(buildAssignRequest({ kind: 'lot', id: 'b', name: 'P-2', sackCount: 0 }, base)).toEqual({ op: 'add', groupId: 'b', sackIds: ['s1', 's2'] });
  });
  it('⭐ havuz hedefi remove-sacks', () => {
    expect(buildAssignRequest({ kind: 'pool' }, base)).toEqual({ op: 'remove', sackIds: ['s1', 's2'] });
  });
  it('başarı metni', () => {
    expect(assignSuccessText(2, { kind: 'new' }, 'P-7')).toBe('2 çuval "P-7" partisine alındı.');
    expect(assignSuccessText(1, { kind: 'pool' }, null)).toBe('1 çuval partiden çıkarıldı → carinin havuzu');
  });
});

describe('havuza çıkar / depoya çek metinleri', () => {
  it('havuza çıkar', () => {
    expect(releaseTitle('P-3')).toBe('P-3: çuvalları havuza çıkar');
    expect(releaseConfirmLabel(5)).toBe('Çıkar (5 çuval)');
    expect(distributeTitle('P-3')).toBe('P-3: topları depoya çek');
  });
  it('⭐ depoya çek önizlemesi: engelli çuval listeden düşmez, ayrı gösterilir', () => {
    const rows = [
      { sackId: '1', sackNo: 'Ç-1', rollCount: 2, totalMeters: 80, engel: null },
      { sackId: '2', sackNo: 'Ç-2', rollCount: 1, totalMeters: 40, engel: 'Sevkiyata atanmış' },
    ];
    const { uygun, engelli } = splitDistributePreview(rows);
    expect(uygun.map((s) => s.sackNo)).toEqual(['Ç-1']);
    expect(engelli.map((s) => s.sackNo)).toEqual(['Ç-2']);
    expect(distributeConfirmLabel(uygun.length)).toBe('1 çuvalı boşalt ve sil');
    expect(distributeSummaryText({ dagitilacak: 1, toplamTop: 2, toplamMetraj: 80.4 })).toBe('1 çuval dağıtılacak — 2 top / 80 m depoya çıkacak.');
    expect(distributeResultText(1, [{ sackNo: 'Ç-2', sebep: 'Sevkiyata atanmış' }])).toBe(
      '1 çuval boşaltıldı ve silindi · atlanan: Ç-2: Sevkiyata atanmış',
    );
  });
});

describe('alt menü ve not satırı', () => {
  it('seçim varken Listeden/Kartela yerine Partiye Al (parti modu) + İşlemler; Sevk Et yerinde, en çok 5 tuş', () => {
    expect(lotBarKeys({ selecting: true, lotMode: true })).toEqual(['okut', 'yeni-cuval', 'partiye-al', 'islemler', 'sevk']);
    expect(lotBarKeys({ selecting: false, lotMode: true })).toEqual(['okut', 'yeni-cuval', 'listeden', 'kartela', 'sevk']);
    expect(lotBarKeys({ selecting: true, lotMode: false })).toEqual(['okut', 'yeni-cuval', 'islemler', 'sevk']);
    for (const selecting of [true, false]) for (const lotMode of [true, false]) expect(lotBarKeys({ selecting, lotMode }).length).toBeLessThanOrEqual(5);
  });
  it('açık çuvalda top seçimi varken Listeden/Kartela yerine Top İşlemleri; çuval seçimiyle birlikte Partiye Al düşer, en çok 5 tuş', () => {
    expect(lotBarKeys({ selecting: false, lotMode: true, rollSelecting: true })).toEqual(['okut', 'yeni-cuval', 'top-islemleri', 'sevk']);
    expect(lotBarKeys({ selecting: false, lotMode: false, rollSelecting: true })).toEqual(['okut', 'yeni-cuval', 'top-islemleri', 'sevk']);
    expect(lotBarKeys({ selecting: true, lotMode: true, rollSelecting: true })).toEqual(['okut', 'yeni-cuval', 'top-islemleri', 'islemler', 'sevk']);
    expect(lotBarKeys({ selecting: false, lotMode: true, rollSelecting: false })).toEqual(['okut', 'yeni-cuval', 'listeden', 'kartela', 'sevk']);
    for (const selecting of [true, false])
      for (const lotMode of [true, false])
        for (const rollSelecting of [true, false]) expect(lotBarKeys({ selecting, lotMode, rollSelecting }).length).toBeLessThanOrEqual(5);
  });
  it('Top İşlemleri tuş etiketi seçili top sayısını taşır', () => {
    expect(rollOpsButtonLabel(3)).toBe('Top İşlemleri (3)');
  });
  it('parti notu satırı', () => {
    expect(lotNoteStripText('  cuma\n sabahı ')).toEqual({ text: 'cuma sabahı', empty: false });
    expect(lotNoteStripText(null)).toEqual({ text: 'Parti notu ekle…', empty: true });
  });
});
