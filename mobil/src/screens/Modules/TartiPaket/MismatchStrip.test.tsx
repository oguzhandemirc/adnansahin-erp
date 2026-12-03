// BEKÇİ — içerik uyuşmazlığı uyarısı TEK SATIR, ayrıntı varsayılan KAPALI (kullanıcı 2026-12-03:
// "bu siparişe uygun olmayabilir bölümü çok yer kaplıyor"). Bilgi kaybolmaz: dokununca top
// satırları (barkod — neden), "… ve N top daha", bilgi ve dip notu açılır.
// Negatif sonda: `MismatchStrip` içinde `useState(false)` → `useState(true)` yapılınca
// "varsayılan kapalı" testleri kırmızıya düşer (2026-12-03 koşuldu).
import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithPaper } from '../../../test/render';
import { InfoStrip, MismatchStrip } from './MismatchStrip';
import { PreviewHeader } from './SevkOnizlemeParts';
import { LotSackRow } from './LotSackRow';
import { MISMATCH_FOOT } from './sackOps';
import type { PoolSack } from '../../../services/packing.service';

jest.mock('../../../services/packing.service', () => ({
  packingService: {
    checkSackMismatches: jest.fn(async () => ({
      s1: [
        { kind: 'OTHER_CUSTOMER', severity: 'warning', rollId: 'r1', barcode: 'B-001', message: 'başka müşteri için ayrılmış' },
        { kind: 'OTHER_CUSTOMER', severity: 'warning', rollId: 'r2', barcode: 'B-002', message: 'farklı renk' },
        { kind: 'PRODUCED_FOR', severity: 'info', rollId: 'r3', barcode: 'B-003', message: 'bilgi' },
      ],
    })),
    getSackContents: jest.fn(async () => ({ data: { rolls: [] } })),
  },
}));

const LINES = [
  { key: 'a', barcode: 'B-001', message: 'başka müşteri için ayrılmış' },
  { key: 'b', barcode: 'B-002', message: 'farklı renk' },
];

describe('MismatchStrip — tek satır, dokununca ayrıntı', () => {
  it('⭐ varsayılan KAPALI: başlık görünür, top satırları ve dip notu görünmez', () => {
    renderWithPaper(<MismatchStrip title="2 top bu müşteri için uygun olmayabilir" lines={LINES} more={3} foot={MISMATCH_FOOT} testID="mm" />);
    expect(screen.getByText('2 top bu müşteri için uygun olmayabilir')).toBeTruthy();
    expect(screen.getByText('Ayrıntı')).toBeTruthy();
    expect(screen.queryByTestId('mm-detail')).toBeNull();
    expect(screen.queryByText(/farklı renk/)).toBeNull();
    expect(screen.queryByText(MISMATCH_FOOT)).toBeNull();
  });

  it('başlık tek satır (numberOfLines=1) — satırı şişirmez, dar ekranda kırpılır', () => {
    renderWithPaper(<MismatchStrip title="2 top bu müşteri için uygun olmayabilir" lines={LINES} testID="mm" />);
    expect(screen.getByText('2 top bu müşteri için uygun olmayabilir').props.numberOfLines).toBe(1);
  });

  it('⭐ dokununca bilgi kaybolmadan açılır; ikinci dokunuş kapatır', () => {
    renderWithPaper(<MismatchStrip title="2 top uygun olmayabilir" lines={LINES} more={3} info="1 top başka müşteri için üretilmişti" foot={MISMATCH_FOOT} testID="mm" />);
    fireEvent.press(screen.getByTestId('mm-toggle'));
    expect(screen.getByTestId('mm-detail')).toBeTruthy();
    expect(screen.getByText(/başka müşteri için ayrılmış/)).toBeTruthy();
    expect(screen.getByText(/farklı renk/)).toBeTruthy();
    expect(screen.getByText('B-001')).toBeTruthy();
    expect(screen.getByText('… ve 3 top daha')).toBeTruthy();
    expect(screen.getByText('1 top başka müşteri için üretilmişti')).toBeTruthy();
    expect(screen.getByText(MISMATCH_FOOT)).toBeTruthy();
    expect(screen.getByText('Gizle')).toBeTruthy();
    fireEvent.press(screen.getByTestId('mm-toggle'));
    expect(screen.queryByTestId('mm-detail')).toBeNull();
  });

  it('InfoStrip: kapalıyken tek satır, dokununca tam metin', () => {
    renderWithPaper(<InfoStrip text="1 top başka müşteri için üretilmişti — işlem gerekmiyor." testID="inf" />);
    const t = screen.getByText(/başka müşteri için üretilmişti/);
    expect(t.props.numberOfLines).toBe(1);
    fireEvent.press(screen.getByTestId('inf'));
    expect(screen.getByText(/başka müşteri için üretilmişti/).props.numberOfLines).toBeUndefined();
  });
});

describe('Sevkiyat önizleme başlığı — uyuşmazlık ayrı şeritte', () => {
  const totals = { sackCount: 3, rollCount: 9, meters: 450, kg: null };
  it('⭐ uyuşmazlık tek satırda, top satırları varsayılan gizli; uyarı bloğuna karışmaz', () => {
    renderWithPaper(
      <PreviewHeader
        totals={totals}
        lines={[]}
        notes={[{ key: 'w0', tone: 'warning', text: 'Sahiplik uyuşmuyor' }]}
        more={0}
        mismatch={{ title: '2 çuvalda 2 top uygun olmayabilir', lines: LINES }}
      />,
    );
    expect(screen.getByText('2 çuvalda 2 top uygun olmayabilir')).toBeTruthy();
    expect(screen.getByText('• Sahiplik uyuşmuyor')).toBeTruthy();
    expect(screen.queryByText(/farklı renk/)).toBeNull();
    fireEvent.press(screen.getByTestId('sevk-onizleme-mismatch-toggle'));
    expect(screen.getByText(/farklı renk/)).toBeTruthy();
    expect(screen.getByText(MISMATCH_FOOT)).toBeTruthy();
  });
  it('uyuşmazlık yoksa şerit yok', () => {
    renderWithPaper(<PreviewHeader totals={totals} lines={[]} notes={[]} more={0} mismatch={null} />);
    expect(screen.queryByTestId('sevk-onizleme-mismatch')).toBeNull();
  });
});

describe('Parti çuval satırı — açık içerikte uyarı tek satır', () => {
  const sack = {
    id: 's1',
    sackNo: 'CV-1',
    rollCount: 3,
    swatchCount: 0,
    totalQty: 150,
    weightKg: null,
    notes: null,
    tags: [],
    swatches: [],
    rolls: ['r1', 'r2', 'r3'].map((id) => ({ id, barcode: `B-${id}`, currentQty: 50, item: { name: 'Keten' }, color: null })),
  } as unknown as PoolSack;
  const noop = () => {};
  it('⭐ çuval açıkken uyarı başlığı görünür, top nedenleri varsayılan gizli; dokununca açılır', async () => {
    renderWithPaper(
      <LotSackRow
        sack={sack}
        active={false}
        expanded
        selected={false}
        onToggleSelect={noop}
        onPress={noop}
        weighing={false}
        weighBusy={false}
        onWeigh={noop}
        onMenu={noop}
        rollSelected={new Set()}
        onToggleRoll={noop}
        onRollOps={noop}
        onClearRolls={noop}
        onRemoveRoll={noop}
        onRemoveSwatch={noop}
      />,
    );
    await waitFor(() => expect(screen.getByText('2 top bu müşteri için uygun olmayabilir')).toBeTruthy());
    expect(screen.queryByText(/başka müşteri için ayrılmış/)).toBeNull();
    expect(screen.queryByText(/başka müşteri için üretilmişti/)).toBeNull();
    await act(async () => {
      fireEvent.press(screen.getByTestId('lot-sack-mismatch-strip-s1-toggle'));
    });
    expect(screen.getByText(/başka müşteri için ayrılmış/)).toBeTruthy();
    expect(screen.getByText(/1 top başka müşteri için üretilmişti/)).toBeTruthy();
  });
});
