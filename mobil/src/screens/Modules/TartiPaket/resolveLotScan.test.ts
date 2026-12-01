import { resolveLotScan, lotSwitchMessage } from './resolveLotScan';
import { POOL_LOT } from './sevkGiris';
import { sacksOfLot } from './sevkKur';
import { FALLBACK_SCAN_SERIES, classifyWithTable } from '../../../services/scanSeries.service';

const isSackKind = (code: string) => classifyWithTable(FALLBACK_SCAN_SERIES, code).kind === 'SACK';

// Carinin TÜM çuvalları: iki parti + havuz.
const CARI = [
  { id: 's1', sackNo: 'CV2209260001', packingGroupId: 'lot-a' },
  { id: 's2', sackNo: 'CV2209260002', packingGroupId: 'lot-b' },
  { id: 's3', sackNo: 'A-17', packingGroupId: null }, // elle kodlu, havuzda
  { id: 's4', sackNo: 'CV2209260004' }, // eski backend: alan yok → havuz
];
const LOT_A = sacksOfLot(CARI, 'lot-a');

describe('resolveLotScan — parti görünümünde başka partideki çuval', () => {
  it('aynı partideki çuval → select-sack (bugünkü davranış)', () => {
    expect(resolveLotScan('CV2209260001', LOT_A, CARI, isSackKind)).toEqual({ action: 'select-sack', sack: CARI[0] });
  });

  it('⭐ aynı carinin BAŞKA partisindeki çuval → görünmeyeni aktif yapmaz, o partiye geçer', () => {
    expect(resolveLotScan('cv2209260002 ', LOT_A, CARI, isSackKind)).toEqual({
      action: 'switch-lot',
      sack: CARI[1],
      packingGroupId: 'lot-b',
    });
  });

  it('havuzdaki (partisiz) çuval → havuza geçer; elle kod ve eksik alan dahil', () => {
    expect(resolveLotScan('A-17', LOT_A, CARI, isSackKind)).toMatchObject({ action: 'switch-lot', packingGroupId: POOL_LOT });
    expect(resolveLotScan('CV2209260004', LOT_A, CARI, isSackKind)).toMatchObject({ action: 'switch-lot', packingGroupId: POOL_LOT });
  });

  it('havuz görünümünden partili çuvala geçer', () => {
    const havuz = sacksOfLot(CARI, POOL_LOT);
    expect(resolveLotScan('CV2209260001', havuz, CARI, isSackKind)).toMatchObject({ action: 'switch-lot', packingGroupId: 'lot-a' });
  });

  it('başka carinin çuvalı → sack-not-in-pool (bugünkü hata kalır)', () => {
    expect(resolveLotScan('CV2209269999', LOT_A, CARI, isSackKind)).toEqual({ action: 'sack-not-in-pool' });
  });

  it('top kodu → scan-into-sack', () => {
    expect(resolveLotScan('TOP-123456', LOT_A, CARI, isSackKind)).toEqual({ action: 'scan-into-sack' });
  });
});

describe('lotSwitchMessage', () => {
  const groups = [{ id: 'lot-b', name: 'P-3' }];
  it('parti adıyla', () => expect(lotSwitchMessage('CV1', 'lot-b', groups)).toBe('Çuval CV1 — parti P-3 açıldı'));
  it('havuz', () => expect(lotSwitchMessage('CV1', POOL_LOT, groups)).toBe('Çuval CV1 — partisiz havuz açıldı'));
  it('ad bilinmiyorsa', () => expect(lotSwitchMessage('CV1', 'x', groups)).toBe('Çuval CV1 — partisi açıldı'));
});
