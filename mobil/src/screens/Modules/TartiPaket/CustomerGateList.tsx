import React, { useCallback, useMemo, useRef } from 'react';
import { FlatList, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';
import { usePullRefresh } from '../../../components/usePullRefresh';
import type { ManualRefresh } from '../../../hooks/useManualRefresh';
import type { SackCustomerBucket } from '../../../services/packing.service';
import { colors, radius, spacing, typography } from '../../../theme';
import { AlphaStrip, ALPHA_STRIP_WIDTH } from './AlphaStrip';
import { alphaSections, alphaStripMode, jumpOffset, rowOffset } from './alphaIndex';

// =============================================================================
// Sevkiyat girişi CARİ LİSTESİ + sağ kenar alfabe şeridi. Satır yüksekliği SABİT
// (`ROW_HEIGHT` + `ROW_GAP`): `getItemLayout` ve şeridin atlama ofseti aynı aritmetikten;
// liste başlığı (köprü kartı + "Müşterisiz çuvallar") `onLayout` ile ölçülüp eklenir.
// =============================================================================

const ROW_HEIGHT = 56;
const ROW_GAP = spacing.xs + 2;
const LIST_PAD = spacing.md;
const GEOM = { pad: LIST_PAD, stride: ROW_HEIGHT + ROW_GAP };

interface Props {
  rows: SackCustomerBucket[];
  /** Arama yazılıyken şerit yok (arama sunucuda). */
  searching: boolean;
  hasMore: boolean;
  /** Çek-bırak yenileme (ekranın `useManualRefresh`i). Şerit sürüklemesi bunu tetiklemez (şerit listenin kardeşi). */
  refresh: ManualRefresh;
  onPress: (b: SackCustomerBucket) => void;
  onEndReached: () => void;
  header: React.ReactElement;
  empty: React.ReactElement;
  footer: React.ReactElement | null;
}

function CustomerRow({ b, onPress }: { b: SackCustomerBucket; onPress: (b: SackCustomerBucket) => void }) {
  // Satırda YALNIZ cari adı (sayılar parti ekranında); bekleyen çuvalı olmayan cari soluk yazılır.
  return (
    <TouchableRipple onPress={() => onPress(b)} style={styles.row} accessibilityRole="button" accessibilityLabel={b.name}>
      <View style={styles.rowInner}>
        <Text style={[styles.rowName, b.sackCount === 0 && styles.rowNameDim]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {b.name}
        </Text>
        <Icon source="chevron-right" size={22} color={colors.textMuted} />
      </View>
    </TouchableRipple>
  );
}

export function CustomerGateList(p: Props) {
  const listRef = useRef<FlatList<SackCustomerBucket>>(null);
  const headerH = useRef(0);
  const sections = useMemo(() => alphaSections(p.rows.map((r) => r.name)), [p.rows]);
  const refreshControl = usePullRefresh(p.refresh);
  const mode = alphaStripMode({ searching: p.searching, count: p.rows.length, hasMore: p.hasMore, sectionCount: sections.length });

  const getItemLayout = useCallback(
    (_: ArrayLike<SackCustomerBucket> | null | undefined, index: number) => ({
      length: GEOM.stride,
      offset: rowOffset(index, headerH.current, GEOM),
      index,
    }),
    [],
  );
  // Hedef satırın üstünde listenin üst iç boşluğu kadar pay kalır (satır arama kutusunun altında kırpılmasın).
  const jump = useCallback((index: number) => {
    listRef.current?.scrollToOffset({ offset: jumpOffset(index, headerH.current, GEOM), animated: false });
  }, []);

  return (
    <View style={styles.wrap}>
      <FlatList
        ref={listRef}
        data={p.rows}
        keyExtractor={(b) => b.customerId ?? '__customerless'}
        renderItem={({ item }) => <CustomerRow b={item} onPress={p.onPress} />}
        getItemLayout={getItemLayout}
        initialNumToRender={15}
        windowSize={11}
        // Yer şerit gelmeden ayrılır (yüklenirken satırlar daralıp genişlemesin).
        contentContainerStyle={[styles.content, mode !== 'off' && styles.contentWithStrip]}
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        onEndReachedThreshold={0.5}
        onEndReached={p.onEndReached}
        ListHeaderComponent={<View onLayout={(e: LayoutChangeEvent) => (headerH.current = e.nativeEvent.layout.height)}>{p.header}</View>}
        ListEmptyComponent={p.empty}
        ListFooterComponent={p.footer}
      />
      {mode === 'strip' ? <AlphaStrip sections={sections} onJump={jump} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  // flexGrow: boş listede de çek-bırak çalışsın.
  content: { flexGrow: 1, padding: LIST_PAD, paddingBottom: spacing.xxl },
  contentWithStrip: { paddingRight: ALPHA_STRIP_WIDTH + spacing.xs },
  // Sabit 56 dp (dokunma hedefi ≥ 48); uzun ad tek satırda küçülür, sığmazsa "…" ile biter.
  row: {
    height: ROW_HEIGHT,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: ROW_GAP,
    justifyContent: 'center',
  },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
  rowName: { flex: 1, fontSize: typography.size.base + 1, fontWeight: typography.weight.bold, color: colors.text },
  rowNameDim: { color: colors.textSecondary },
});
