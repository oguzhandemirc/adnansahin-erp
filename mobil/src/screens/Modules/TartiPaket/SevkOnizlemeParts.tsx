import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';
import ModuleSheet from '../../../components/ModuleSheet';
import { packingService, type PoolSack, type ShipmentPreviewLine } from '../../../services/packing.service';
import { colors, radius, spacing, typography } from '../../../theme';
import { Notice } from './SevkKurParts';
import { MismatchStrip } from './MismatchStrip';
import { MISMATCH_FOOT } from './sackOps';
import type { MismatchSummary } from './sevkKur';
import { orderAllocLines, sackContentLines, type PreviewNote, type PreviewSackRow, type PreviewTotals } from './sevkOnizleme';

// =============================================================================
// Sevkiyat önizleme adımının parçaları: büyük özet + sipariş tahsisi + tek uyarı bloğu,
// sabit yükseklikli (memo) çuval satırı ve çuval içeriği penceresi. İçerik YALNIZ açılınca
// çizilir; cari yolunda toplar elde (ağ yok), liste yolunda tek çuval ucu (`/contents`) çağrılır.
// =============================================================================

export const SACK_ROW_HEIGHT = 48;

const fmt1 = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });

function OrderBlock({ lines }: { lines: readonly ShipmentPreviewLine[] }) {
  if (lines.length === 0) return <Text style={styles.orderless}>Siparişsiz gidiyor</Text>;
  return (
    <View style={styles.orders} testID="sevk-onizleme-orders">
      {orderAllocLines(lines).map((l) => (
        <View key={l.key} style={styles.orderLine}>
          <Text style={styles.orderHead} numberOfLines={1}>
            {l.head}
          </Text>
          <Text style={[styles.orderQty, l.full ? styles.qtyFull : styles.qtyPart]}>{l.qty}</Text>
        </View>
      ))}
    </View>
  );
}

function NotesBlock({ notes, more }: { notes: readonly PreviewNote[]; more: number }) {
  if (notes.length === 0) return null;
  const danger = notes.some((n) => n.tone === 'danger');
  return (
    <Notice tone={danger ? 'danger' : 'warning'} testID="sevk-onizleme-notes">
      <View style={styles.noteList}>
        {notes.map((n) => (
          <Text key={n.key} style={[styles.note, n.tone === 'danger' && styles.noteDanger]} numberOfLines={2}>
            • {n.text}
          </Text>
        ))}
        {more > 0 && <Text style={styles.note}>+{more} uyarı daha</Text>}
      </View>
    </Notice>
  );
}

/** Listenin üstü: büyük özet → sipariş (ya da "Siparişsiz gidiyor") → tek uyarı bloğu. */
export function PreviewHeader(p: {
  totals: PreviewTotals;
  lines: readonly ShipmentPreviewLine[];
  notes: readonly PreviewNote[];
  more: number;
  mismatch?: MismatchSummary | null;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.summary} testID="sevk-onizleme-summary">
        <Text style={styles.big}>
          {p.totals.sackCount} çuval · {p.totals.rollCount} top
        </Text>
        <Text style={styles.bigSub}>
          {fmt1(p.totals.meters)} m{p.totals.kg != null ? ` · ${fmt1(p.totals.kg)} kg` : ''}
        </Text>
      </View>
      <OrderBlock lines={p.lines} />
      <NotesBlock notes={p.notes} more={p.more} />
      {p.mismatch ? <MismatchStrip title={p.mismatch.title} lines={p.mismatch.lines} foot={MISMATCH_FOOT} testID="sevk-onizleme-mismatch" /> : null}
      <Text style={styles.listTitle}>Çuvallar — içeriği görmek için dokunun</Text>
    </View>
  );
}

export const PreviewSackItem = memo(function PreviewSackItem({ row, onOpen }: { row: PreviewSackRow; onOpen: (row: PreviewSackRow) => void }) {
  return (
    <TouchableRipple onPress={() => onOpen(row)} style={styles.sackRow} accessibilityRole="button" testID={`onizleme-sack-${row.id}`}>
      <View style={styles.sackInner}>
        <Text style={styles.sackNo} numberOfLines={1}>
          {row.sackNo}
        </Text>
        <Text style={styles.sackMeta}>{row.rollCount} top</Text>
        <Text style={styles.sackM}>{fmt1(row.meters)} m</Text>
        <Icon source="chevron-right" size={20} color={colors.textMuted} />
      </View>
    </TouchableRipple>
  );
});

/** Çuval içeriği — elde top varsa ağ yok; yoksa tek istek (yalnız bu çuval, yalnız açılınca). */
function SackContentBody({ sackId, local }: { sackId: string; local: PoolSack | undefined }) {
  const q = useQuery({
    queryKey: ['sack-detail', sackId],
    queryFn: () => packingService.getSackDetail(sackId),
    enabled: !local,
    staleTime: 15_000,
  });
  const rolls = local ? local.rolls : q.data?.data.rolls;
  const swatchCount = local ? local.swatches.length : (q.data?.data.swatches.length ?? 0);
  if (!rolls) return q.isError ? <Text style={styles.muted}>İçerik alınamadı: {(q.error as Error).message}</Text> : <ActivityIndicator style={styles.loading} />;
  return (
    <View>
      {sackContentLines(rolls).map((r) => (
        <View key={r.key} style={styles.rollLine}>
          <View style={styles.flex}>
            <Text style={styles.rollTitle} numberOfLines={1}>
              {r.title}
            </Text>
            <Text style={styles.rollBarcode}>{r.barcode}</Text>
          </View>
          <Text style={styles.rollM}>{r.meters}</Text>
        </View>
      ))}
      {rolls.length === 0 && <Text style={styles.muted}>Bu çuvalda top yok.</Text>}
      {swatchCount > 0 && <Text style={styles.muted}>+ {swatchCount} kartela</Text>}
    </View>
  );
}

export function SackContentSheet({ row, local, onDismiss }: { row: PreviewSackRow | null; local: PoolSack | undefined; onDismiss: () => void }) {
  return (
    <ModuleSheet
      visible={row !== null}
      onDismiss={onDismiss}
      title={row ? `Çuval ${row.sackNo}` : ''}
      subtitle={row ? `${row.rollCount} top · ${fmt1(row.meters)} m${row.weightKg != null ? ` · ${fmt1(row.weightKg)} kg` : ''}` : undefined}
      size="sm"
      footer={
        <Button mode="contained" onPress={onDismiss}>
          Kapat
        </Button>
      }
    >
      {row ? <SackContentBody sackId={row.id} local={local} /> : null}
    </ModuleSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: spacing.sm, marginBottom: spacing.xs },
  summary: { alignItems: 'center', paddingVertical: spacing.md, borderRadius: radius.md, backgroundColor: colors.successContainer },
  big: { fontSize: typography.size.xxl, fontWeight: '800', color: colors.successText },
  bigSub: { fontSize: typography.size.lg, fontWeight: '700', color: colors.successText, marginTop: 2 },
  orderless: { fontSize: typography.size.sm, fontWeight: '700', color: colors.textSecondary, textAlign: 'center' },
  orders: { gap: 2 },
  orderLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  orderHead: { flex: 1, fontSize: typography.size.xs, color: colors.textSecondary },
  orderQty: { fontSize: typography.size.xs, fontWeight: '700' },
  qtyFull: { color: colors.successDark },
  qtyPart: { color: colors.warningText },
  noteList: { gap: 2 },
  note: { fontSize: typography.size.xs, color: colors.warningText },
  noteDanger: { color: colors.dangerText },
  listTitle: { fontSize: typography.size.xs, fontWeight: '700', color: colors.textMuted, marginTop: spacing.xs },
  sackRow: { height: SACK_ROW_HEIGHT, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sackInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  sackNo: { flex: 1, fontFamily: 'monospace', fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
  sackMeta: { fontSize: typography.size.sm, color: colors.textSecondary, width: 64, textAlign: 'right' },
  sackM: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text, width: 84, textAlign: 'right' },
  loading: { marginVertical: spacing.lg },
  muted: { fontSize: typography.size.sm, color: colors.textMuted, paddingVertical: spacing.sm },
  rollLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rollTitle: { fontSize: typography.size.sm, color: colors.text },
  rollBarcode: { fontFamily: 'monospace', fontSize: typography.size.xs, color: colors.textMuted },
  rollM: { fontSize: typography.size.sm, fontWeight: '700', color: colors.text },
});
