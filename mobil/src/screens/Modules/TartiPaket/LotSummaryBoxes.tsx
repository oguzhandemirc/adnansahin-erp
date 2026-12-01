import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import { useQuery } from '@tanstack/react-query';
import ModuleSheet from '../../../components/ModuleSheet';
import { packingService, type PackingGroupSummary, type PackingLotCustomerSummary } from '../../../services/packing.service';
import { colors, radius, spacing, typography } from '../../../theme';
import { summaryBoxes, unweighedRowLot, unweighedRowMeta, type SummaryBox } from './lotList';

// =============================================================================
// Parti listesinin üstündeki CARİ ÖZETİ — dört küçük kutu, telefonda 2×2 (masaüstü
// `PackingLotSummaryCards`). "Tartılmamış çuval" dokununca carinin tartısız çuvalları
// (süzme sunucuda: `sack-search` `weighed=false`); satır → o çuvalın partisinde Paketleme.
// "Açık sipariş" yalnız sayıdır: mobilde cariye süzülü sipariş ekranı yok.
// =============================================================================

export function LotSummaryBoxes(p: {
  customerId: string;
  summary: PackingLotCustomerSummary | undefined;
  openLots: PackingGroupSummary[] | undefined;
  onOpenLot: (lot: string) => void;
}) {
  const [unweighedOpen, setUnweighedOpen] = useState(false);
  // Açık siparişler — Sevkiyat Kur seçicisiyle aynı uç (arama yok).
  const orders = useQuery({
    queryKey: ['packing', 'open-orders', p.customerId, null, ''],
    queryFn: () => packingService.listOpenOrders({ customerId: p.customerId }),
    staleTime: 30_000,
  });
  const boxes = summaryBoxes(p.summary, p.openLots, orders.data?.data);
  return (
    <>
      <View style={styles.grid} testID="lot-summary-boxes">
        {boxes.map((b) => (
          <Box key={b.key} b={b} onPress={b.key === 'unweighed' ? () => setUnweighedOpen(true) : undefined} />
        ))}
      </View>
      <UnweighedSheet
        customerId={p.customerId}
        visible={unweighedOpen}
        onDismiss={() => setUnweighedOpen(false)}
        onOpenLot={(lot) => {
          setUnweighedOpen(false);
          p.onOpenLot(lot);
        }}
      />
    </>
  );
}

function Box({ b, onPress }: { b: SummaryBox; onPress?: () => void }) {
  const body = (
    <View style={styles.boxInner}>
      <Text style={styles.boxTitle} numberOfLines={1}>
        {b.title}
      </Text>
      <Text style={[styles.boxValue, !b.active && styles.dim]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {b.value}
      </Text>
      <Text style={styles.boxHint} numberOfLines={1}>
        {b.hint}
      </Text>
    </View>
  );
  // Dokunulmayan kutu düz View — hiçbir şey yapmayan dokunma alanı olmayan bir yolu vaat eder.
  if (!b.tappable || !onPress) return <View style={styles.box}>{body}</View>;
  return (
    <TouchableRipple onPress={onPress} style={[styles.box, styles.boxTappable]} accessibilityRole="button" accessibilityLabel={`${b.title}: ${b.value}, listele`}>
      {body}
    </TouchableRipple>
  );
}

function UnweighedSheet(p: { customerId: string; visible: boolean; onDismiss: () => void; onOpenLot: (lot: string) => void }) {
  const q = useQuery({
    queryKey: ['unweighed-sacks', p.customerId],
    queryFn: () => packingService.listUnweighedSacks(p.customerId),
    enabled: p.visible,
    staleTime: 0,
  });
  const rows = q.data?.data ?? [];
  return (
    <ModuleSheet
      visible={p.visible}
      onDismiss={p.onDismiss}
      size="sm"
      title="Tartılmamış çuvallar"
      subtitle="Sevk öncesi tartılmalı. Çuvala dokun → partisinde açılır."
      footer={<Button onPress={p.onDismiss}>Kapat</Button>}
    >
      {q.isLoading ? <ActivityIndicator color={colors.brand} style={styles.loading} /> : null}
      {q.isError ? <Text style={styles.error}>Liste alınamadı: {(q.error as Error).message}</Text> : null}
      {!q.isLoading && !q.isError && rows.length === 0 ? <Text style={styles.muted}>Tartısız çuval yok.</Text> : null}
      {rows.map((r) => (
        <TouchableRipple key={r.id} onPress={() => p.onOpenLot(unweighedRowLot(r))} style={styles.row} accessibilityRole="button">
          <View style={styles.rowInner}>
            <View style={styles.flex}>
              <Text style={styles.rowName}>{r.sackNo}</Text>
              <Text style={styles.rowMeta}>{unweighedRowMeta(r)}</Text>
            </View>
            <Icon source="chevron-right" size={22} color={colors.textMuted} />
          </View>
        </TouchableRipple>
      ))}
      {q.data?.pagination.nextCursor ? <Text style={styles.muted}>İlk {rows.length} çuval gösteriliyor.</Text> : null}
    </ModuleSheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  // 2×2: telefonda iki sütun; tablette de iki sütun okunaklı (dört kutu tek satıra sığar ama sayılar küçülür).
  box: { flexBasis: '47%', flexGrow: 1, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  boxTappable: { borderColor: colors.brand },
  boxInner: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  boxTitle: { fontSize: typography.size.xs, color: colors.textSecondary },
  boxValue: { fontSize: typography.size.lg, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  dim: { color: colors.textMuted },
  boxHint: { fontSize: typography.size.xs, color: colors.textSecondary },
  loading: { marginVertical: spacing.lg },
  error: { fontSize: typography.size.sm, color: colors.danger },
  muted: { fontSize: typography.size.sm, color: colors.textMuted },
  flex: { flex: 1 },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, minHeight: 56, justifyContent: 'center' },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  rowName: { fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  rowMeta: { fontSize: typography.size.sm, color: colors.textSecondary },
});
