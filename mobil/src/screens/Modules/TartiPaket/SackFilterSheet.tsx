import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text, TouchableRipple } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';
import ModuleSheet, { SheetField, sheet } from '../../../components/ModuleSheet';
import MultiSelectSheet, { type MultiSelectOption } from '../../../components/MultiSelectSheet';
import ModalTextInput from '../../../components/ModalTextInput';
import DateRangeSheet from '../../../components/filters/DateRangeSheet';
import { itemService } from '../../../services/item.service';
import { colorService } from '../../../services/color.service';
import { qualityGradeService } from '../../../services/qualityGrade.service';
import { packingService } from '../../../services/packing.service';
import { useTruncationWarning } from '../../../hooks/useTruncationWarning';
import { colors, radius, spacing, typography } from '../../../theme';
import {
  EMPTY_FILTERS,
  SCOPE_LABELS,
  TRI_TITLES,
  UNTAGGED,
  activeFilterCount,
  parseWidth,
  triLabel,
  type PickedRef,
  type SackFilters,
  type SackScope,
  type TriState,
} from './sackSearch';

// =============================================================================
// "Filtre (n)" — masaüstü `SACK_FILTERS_TUM`ün telefon sayfası: Kapsam · Kumaş · Renk · Kalite ·
// En · Tartı · İçerik · İz (VEYA) · Not · Tarih. Taslak üzerinde çalışır, "Uygula" ile listeye
// geçer. Katalog seçicileri doğrudan modal açar (combobox yok); süzme sunucuda.
// =============================================================================

type MultiKey = 'items' | 'colors' | 'grades' | 'tags';
const MULTI_TITLES: Record<MultiKey, string> = { items: 'Kumaş', colors: 'Renk', grades: 'Kalite', tags: 'İz (VEYA)' };

function useFilterLookups(enabled: boolean): Record<MultiKey, { options: MultiSelectOption[]; loading: boolean }> {
  const opt = { enabled, staleTime: 10 * 60 * 1000 };
  const itemsQ = useQuery({
    queryKey: ['items', 'sack-filter'],
    queryFn: () => itemService.getAll({ page: 1, pageSize: 500, sortBy: 'name', sortOrder: 'asc', filters: { isActive: 'true' } }),
    ...opt,
  });
  const colorsQ = useQuery({
    queryKey: ['colors', 'sack-filter'],
    queryFn: () => colorService.getAll({ page: 1, pageSize: 500, sortBy: 'name', sortOrder: 'asc', filters: { isActive: 'true' } }),
    ...opt,
  });
  // Tek atışlık katalog: tavanı aşarsa liste sessizce kırpılmasın (bekçi `picker-truncation.guard`).
  useTruncationWarning(itemsQ.data?.pagination, 'Kumaş');
  useTruncationWarning(colorsQ.data?.pagination, 'Renk');
  const gradesQ = useQuery({ queryKey: ['quality-grades', 'sack-filter'], queryFn: () => qualityGradeService.list(), ...opt });
  const tagsQ = useQuery({ queryKey: ['sack-tags', 'sack-filter'], queryFn: () => packingService.listSackTags(), ...opt });
  return useMemo(
    () => ({
      items: { options: (itemsQ.data?.data ?? []).map((i) => ({ id: i.id, label: i.name, sublabel: i.code })), loading: itemsQ.isLoading },
      colors: { options: (colorsQ.data?.data ?? []).map((c) => ({ id: c.id, label: c.name, sublabel: c.code })), loading: colorsQ.isLoading },
      // Kalite süzgeci KOD taşır (masaüstü `qualityGrade` = kod).
      grades: { options: (gradesQ.data?.data ?? []).map((g) => ({ id: g.code, label: g.name, sublabel: g.code })), loading: gradesQ.isLoading },
      tags: {
        options: [{ id: UNTAGGED, label: 'İzsiz (etiketi olmayan)' }, ...(tagsQ.data?.data ?? []).map((t) => ({ id: t.id, label: t.name, swatch: t.hex }))],
        loading: tagsQ.isLoading,
      },
    }),
    [itemsQ.data, itemsQ.isLoading, colorsQ.data, colorsQ.isLoading, gradesQ.data, gradesQ.isLoading, tagsQ.data, tagsQ.isLoading],
  );
}

/** Tek seçimli düğme kümesi — sarar (411 dp'de kırpılmaz), her düğme ≥ 48 dp. */
function OptionPills<T extends string>({ options, value, onChange }: { options: { value: T | null; label: string }[]; value: T | null; onChange: (v: T | null) => void }) {
  return (
    <View style={styles.pills}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <TouchableRipple
            key={o.value ?? '__all'}
            onPress={() => onChange(o.value)}
            style={[styles.pill, on && styles.pillOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
          >
            <Text style={[styles.pillText, on && styles.pillTextOn]}>{o.label}</Text>
          </TouchableRipple>
        );
      })}
    </View>
  );
}

const SCOPE_OPTIONS: { value: SackScope | null; label: string }[] = [
  { value: null, label: 'Depoda + Planlı' },
  ...(Object.keys(SCOPE_LABELS) as SackScope[]).map((k) => ({ value: k, label: SCOPE_LABELS[k] })),
];
const triOptions = (k: keyof typeof TRI_TITLES): { value: 'true' | 'false' | null; label: string }[] => [
  { value: null, label: 'Hepsi' },
  { value: 'true', label: triLabel(k, 'true') },
  { value: 'false', label: triLabel(k, 'false') },
];
const refsSummary = (refs: PickedRef[]) => (refs.length === 0 ? '' : refs.length <= 2 ? refs.map((r) => r.label).join(', ') : `${refs.length} seçili`);
const dmy = (d: Date) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;

interface Props {
  visible: boolean;
  value: SackFilters;
  onDismiss: () => void;
  onApply: (f: SackFilters) => void;
}

export function SackFilterSheet({ visible, value, onDismiss, onApply }: Props) {
  const [d, setD] = useState<SackFilters>(value);
  const [wMin, setWMin] = useState('');
  const [wMax, setWMax] = useState('');
  const [multi, setMulti] = useState<MultiKey | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setD(value);
    setWMin(value.widthMin != null ? String(value.widthMin) : '');
    setWMax(value.widthMax != null ? String(value.widthMax) : '');
  }, [visible, value]);
  const lookups = useFilterLookups(visible);
  const draft: SackFilters = { ...d, widthMin: parseWidth(wMin), widthMax: parseWidth(wMax) };
  const n = activeFilterCount(draft);
  const clear = () => {
    setD(EMPTY_FILTERS);
    setWMin('');
    setWMax('');
  };
  const overlays = (
    <>
      <MultiSelectOverlay which={multi} lookups={lookups} draft={d} onClose={() => setMulti(null)} onChange={(k, refs) => setD((p) => ({ ...p, [k]: refs }))} />
      <DateRangeSheet
        visible={dateOpen}
        onDismiss={() => setDateOpen(false)}
        initial={d.date ? { from: d.date.from, to: d.date.to } : null}
        onApply={(r) => {
          setD((p) => ({ ...p, date: { field: p.date?.field ?? 'createdAt', from: r.from, to: r.to } }));
          setDateOpen(false);
        }}
      />
    </>
  );
  return (
    <ModuleSheet
      visible={visible}
      onDismiss={onDismiss}
      size="sm"
      title={n > 0 ? `Filtre (${n})` : 'Filtre'}
      overlays={overlays}
      footer={
        <>
          <View style={sheet.footerLeft}>
            <Button onPress={clear} disabled={n === 0}>Temizle</Button>
          </View>
          <Button onPress={onDismiss}>Vazgeç</Button>
          <Button mode="contained" onPress={() => onApply(draft)} testID="sack-filter-apply">Uygula</Button>
        </>
      }
    >
      <FilterBody d={d} setD={setD} wMin={wMin} wMax={wMax} setWMin={setWMin} setWMax={setWMax} onMulti={setMulti} onDate={() => setDateOpen(true)} />
    </ModuleSheet>
  );
}

function MultiSelectOverlay(p: {
  which: MultiKey | null;
  lookups: ReturnType<typeof useFilterLookups>;
  draft: SackFilters;
  onClose: () => void;
  onChange: (k: MultiKey, refs: PickedRef[]) => void;
}) {
  const k = p.which ?? 'items';
  const { options, loading } = p.lookups[k];
  return (
    <MultiSelectSheet
      visible={p.which !== null}
      onDismiss={p.onClose}
      title={MULTI_TITLES[k]}
      options={options}
      loading={loading}
      searchable
      value={p.draft[k].map((r) => r.id)}
      onChange={(ids) => p.onChange(k, ids.map((id) => ({ id, label: options.find((o) => o.id === id)?.label ?? id })))}
      emptyText="Kayıt yok"
    />
  );
}

function FilterBody(p: {
  d: SackFilters;
  setD: React.Dispatch<React.SetStateAction<SackFilters>>;
  wMin: string;
  wMax: string;
  setWMin: (s: string) => void;
  setWMax: (s: string) => void;
  onMulti: (k: MultiKey) => void;
  onDate: () => void;
}) {
  const { d, setD } = p;
  const setTri = (k: keyof typeof TRI_TITLES) => (v: TriState) => setD((x) => ({ ...x, [k]: v }));
  const multiField = (k: MultiKey) => (
    <SheetField key={k} label={MULTI_TITLES[k]} value={refsSummary(d[k])} placeholder="Hepsi" onPress={() => p.onMulti(k)} />
  );
  return (
    <>
      <Text style={sheet.label}>Kapsam</Text>
      <OptionPills options={SCOPE_OPTIONS} value={d.scope} onChange={(v) => setD((x) => ({ ...x, scope: v }))} />
      {multiField('items')}
      {multiField('colors')}
      {multiField('grades')}
      <Text style={sheet.label}>En (cm)</Text>
      <View style={styles.widthRow}>
        <ModalTextInput mode="outlined" dense keyboardType="numeric" label="En az" value={p.wMin} onChangeText={p.setWMin} style={[sheet.input, styles.flex]} />
        <ModalTextInput mode="outlined" dense keyboardType="numeric" label="En çok" value={p.wMax} onChangeText={p.setWMax} style={[sheet.input, styles.flex]} />
      </View>
      {(['weighed', 'empty'] as const).map((k) => (
        <View key={k}>
          <Text style={sheet.label}>{TRI_TITLES[k]}</Text>
          <OptionPills options={triOptions(k)} value={d[k]} onChange={setTri(k)} />
        </View>
      ))}
      {multiField('tags')}
      <Text style={sheet.label}>{TRI_TITLES.hasNote}</Text>
      <OptionPills options={triOptions('hasNote')} value={d.hasNote} onChange={setTri('hasNote')} />
      <SheetField
        label="Tarih"
        value={d.date ? `${dmy(d.date.from)} – ${dmy(d.date.to)}` : ''}
        placeholder="Tüm tarihler"
        onPress={p.onDate}
      />
      {d.date ? (
        <OptionPills
          options={[{ value: 'createdAt', label: 'Oluşturma' }, { value: 'weighedAt', label: 'Tartı' }]}
          value={d.date.field}
          onChange={(v) => setD((x) => (x.date ? { ...x, date: { ...x.date, field: v ?? 'createdAt' } } : x))}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pill: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pillOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  pillText: { fontSize: typography.size.sm, color: colors.text },
  pillTextOn: { color: colors.brand, fontWeight: '700' },
  widthRow: { flexDirection: 'row', gap: spacing.sm },
});
