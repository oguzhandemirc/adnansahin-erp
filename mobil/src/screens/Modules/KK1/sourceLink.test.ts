import {
  EMPTY_SOURCE,
  MAX_SOURCE_DEFECTS,
  afterEntrySubmitted,
  lastMachineStorageKey,
  restoreMachine,
  isSourceMachineInvalid,
  kk1EntryFingerprint,
  reconcileMachine,
  retrySourceQuery,
  sourcePayload,
  sourceVisibility,
  toggleDefect,
} from './sourceLink';
import { entryFingerprint } from '../../../offline/entryAttempt';

const base = { semiMode: false, doffActive: false, machinesLoaded: true, machineCount: 3, defectCount: 4 };
const BOTH = { machine: true, defect: true };
const picked = { machineId: 'm1', machineLabel: 'Tezgâh 1', defectTypeIds: ['d1', 'd2'] };

describe('sourceVisibility — ne zaman çizilir', () => {
  it('yeni backend + dolu listeler → ikisi de görünür', () => {
    expect(sourceVisibility(base)).toEqual(BOTH);
  });
  it('eski backend (404 → veri yok) → ikisi de gizli, ekran bugünkü gibi', () => {
    expect(sourceVisibility({ ...base, machinesLoaded: false })).toEqual({ machine: false, defect: false });
  });
  it('boş makine listesi → Makine gizli, Sorun kalır', () => {
    expect(sourceVisibility({ ...base, machineCount: 0 })).toEqual({ machine: false, defect: true });
  });
  it('sorun kataloğu 403/boş → Sorun gizli', () => {
    expect(sourceVisibility({ ...base, defectCount: 0 })).toEqual({ machine: true, defect: false });
  });
  it('yarı mamul ve doff akışında ikisi de gizli (backend 400)', () => {
    expect(sourceVisibility({ ...base, semiMode: true })).toEqual({ machine: false, defect: false });
    expect(sourceVisibility({ ...base, doffActive: true })).toEqual({ machine: false, defect: false });
  });
});

describe('sourcePayload — gövde parçası', () => {
  it('boşken anahtar HİÇ yok', () => {
    const p = sourcePayload(EMPTY_SOURCE, BOTH);
    expect(p).toEqual({});
    expect('sourceMachineId' in p).toBe(false);
    expect('sourceDefectTypeIds' in p).toBe(false);
  });
  it('doluyken iki alan da var', () => {
    expect(sourcePayload(picked, BOTH)).toEqual({ sourceMachineId: 'm1', sourceDefectTypeIds: ['d1', 'd2'] });
  });
  it('görünmeyen alan seçili kalsa da gönderilmez (yarı mamule geçiş)', () => {
    expect(sourcePayload(picked, { machine: false, defect: false })).toEqual({});
    expect(sourcePayload(picked, { machine: true, defect: false })).toEqual({ sourceMachineId: 'm1' });
  });
  it('sorunlar tekrarsız ve en çok 5', () => {
    const ids = ['a', 'a', 'b', 'c', 'd', 'e', 'f'];
    expect(sourcePayload({ ...EMPTY_SOURCE, defectTypeIds: ids }, BOTH).sourceDefectTypeIds).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('seçim yaşam döngüsü', () => {
  it('kayıttan sonra makine KALIR, sorun SIFIRLANIR', () => {
    expect(afterEntrySubmitted(picked)).toEqual({ ...picked, defectTypeIds: [] });
    expect(afterEntrySubmitted(EMPTY_SOURCE)).toBe(EMPTY_SOURCE);
  });
  it('toggleDefect: ekler/çıkarır, tavanda değişmez', () => {
    expect(toggleDefect(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleDefect(['a', 'b'], 'a')).toEqual(['b']);
    const full = ['1', '2', '3', '4', '5'];
    expect(full).toHaveLength(MAX_SOURCE_DEFECTS);
    expect(toggleDefect(full, '6')).toBe(full);
    expect(toggleDefect(full, '3')).toEqual(['1', '2', '4', '5']);
  });
  it('reconcileMachine: listeden düşen makine bırakılır, ad tazelenir, liste yokken dokunulmaz', () => {
    expect(reconcileMachine(picked, [{ id: 'm2', name: 'X' }])).toEqual({ ...picked, machineId: null, machineLabel: '' });
    expect(reconcileMachine(picked, [{ id: 'm1', name: 'Tezgâh 1A' }]).machineLabel).toBe('Tezgâh 1A');
    expect(reconcileMachine(picked, [{ id: 'm1', name: 'Tezgâh 1' }])).toBe(picked);
    expect(reconcileMachine(picked, undefined)).toBe(picked);
  });
});

describe('hata ve sorgu kararları', () => {
  it('SOURCE_MACHINE_INVALID yalnız 400 + details.code ile tanınır', () => {
    expect(isSourceMachineInvalid({ status: 400, details: { code: 'SOURCE_MACHINE_INVALID' } })).toBe(true);
    expect(isSourceMachineInvalid({ status: 400, details: { code: 'VALIDATION' } })).toBe(false);
    expect(isSourceMachineInvalid({ status: 400, code: 'SOURCE_MACHINE_INVALID' })).toBe(false);
    expect(isSourceMachineInvalid(null)).toBe(false);
  });
  it('404/403 yeniden denenmez; ağ hatası bir kez denenir', () => {
    expect(retrySourceQuery(0, { status: 404 })).toBe(false);
    expect(retrySourceQuery(0, { status: 403 })).toBe(false);
    expect(retrySourceQuery(0, { status: 'AG' })).toBe(true);
    expect(retrySourceQuery(1, { status: 500 })).toBe(false);
  });
});

describe('kk1EntryFingerprint — tek iz', () => {
  const v = { itemId: 'i', initialQty: 140, width: 150 };
  it('kaynaksız girişte iz bugünküyle birebir', () => {
    expect(kk1EntryFingerprint(v)).toBe(entryFingerprint({ itemId: 'i', initialQty: 140, width: 150 }));
  });
  it('yalnız makinede ya da sorunda ayrılan iki giriş FARKLI iz (ikinci top yutulmaz)', () => {
    expect(kk1EntryFingerprint({ ...v, sourceMachineId: 'm1' })).not.toBe(kk1EntryFingerprint({ ...v, sourceMachineId: 'm2' }));
    expect(kk1EntryFingerprint({ ...v, sourceMachineId: 'm1' })).not.toBe(kk1EntryFingerprint(v));
    expect(kk1EntryFingerprint({ ...v, sourceDefectTypeIds: ['a'] })).not.toBe(kk1EntryFingerprint(v));
  });
  it('aynı yük aynı iz (sorun sırası önemsiz) — çift basış tek top', () => {
    expect(kk1EntryFingerprint({ ...v, sourceMachineId: 'm1', sourceDefectTypeIds: ['b', 'a'] })).toBe(
      kk1EntryFingerprint({ ...v, sourceMachineId: 'm1', sourceDefectTypeIds: ['a', 'b'] }),
    );
  });
  it('renk ve emanet sahibi gövdeden okunur', () => {
    expect(kk1EntryFingerprint({ ...v, colorId: 'c1' })).not.toBe(kk1EntryFingerprint(v));
    expect(kk1EntryFingerprint({ ...v, ownerCustomerId: 'o1' })).not.toBe(kk1EntryFingerprint(v));
  });
});

describe('son makine cihaz hafızası', () => {
  it('anahtar kullanıcı bazında; kullanıcı yoksa saklama yok', () => {
    expect(lastMachineStorageKey('u-1')).toBe('kk1_last_machine_u-1');
    expect(lastMachineStorageKey('a b/c')).toBe('kk1_last_machine_a_b_c');
    expect(lastMachineStorageKey(null)).toBeNull();
  });
  it('restoreMachine: listede varsa ad gelir, yoksa makinesiz, liste yoksa id bekler, elle seçim ezilmez', () => {
    const list = [{ id: 'm1', name: 'Tezgâh 1' }];
    expect(restoreMachine(EMPTY_SOURCE, 'm1', list)).toEqual({ ...EMPTY_SOURCE, machineId: 'm1', machineLabel: 'Tezgâh 1' });
    expect(restoreMachine(EMPTY_SOURCE, 'yok', list)).toEqual(EMPTY_SOURCE);
    expect(restoreMachine(EMPTY_SOURCE, 'm1', undefined).machineId).toBe('m1');
    expect(restoreMachine(picked, 'm9', list)).toBe(picked);
    expect(restoreMachine(EMPTY_SOURCE, null, list)).toBe(EMPTY_SOURCE);
  });
});
