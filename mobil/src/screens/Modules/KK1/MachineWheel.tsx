// =============================================================================
// KK1 — Makine RULETİ: tek görünen satır; dikey kaydırınca satır satır döner, savurunca doğal
// ivmeyle akar, satıra oturur. Yalnız makine adı yazar (ilk satır "Makinesiz" — makine
// opsiyoneldir). Seçim YALNIZ kaydırma oturunca (momentum sonu) ya da gecikmeli bırakışta
// yazılır — parmak dolaşırken kayıt değişmez. Yeni paket yok: ScrollView + snapToInterval
// (FlatList DEĞİL: sayfa ScrollView içinde iç içe VirtualizedList uyarısı; ≤ ~100 satır ucuz).
// Sayfa kaydırmasıyla çakışmasın diye `nestedScrollEnabled` (Android iç içe dikey kaydırmada
// dokunuşu önce rulet alır).
// =============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Text } from 'react-native-paper';
import { radius, sourceTones, spacing, typography } from '../../../theme';

/** Rulet dış yüksekliği (tek görünen satır) = satırdaki düğmelerin boyu. */
export const WHEEL_HEIGHT = 64;
const WHEEL_BORDER = 2;
/** İç satır yüksekliği = kaydırma adımı (çerçeve düşülür). */
export const WHEEL_ROW_H = WHEEL_HEIGHT - WHEEL_BORDER * 2;
export const NO_MACHINE_LABEL = 'Makinesiz';
/** Savurmasız bırakışta momentum olayı gelmezse oturma gecikmesi. */
const SETTLE_MS = 250;

type Row = { id: string | null; name: string };
type ScrollEv = NativeSyntheticEvent<NativeScrollEvent>;

/** Ofsetten satır indeksi (sınırlı). Saf — testte de kullanılır. */
export function wheelIndexAt(offsetY: number, count: number): number {
  const i = Math.round(offsetY / WHEEL_ROW_H);
  return Math.max(0, Math.min(count - 1, i));
}

/** Kaydırma durumu: görünen satır (canlı) + oturunca seçim (commit). */
function useWheel(rows: Row[], value: string | null, onChange: (id: string | null) => void) {
  const valueIndex = Math.max(0, rows.findIndex((r) => r.id === value));
  const listRef = useRef<ScrollView>(null);
  const [center, setCenter] = useState(valueIndex);
  const centerRef = useRef(valueIndex);
  const dragging = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToIndex = useCallback((i: number, animated: boolean) => {
    listRef.current?.scrollTo({ x: 0, y: i * WHEEL_ROW_H, animated });
  }, []);
  const moveCenter = (i: number) => {
    if (i === centerRef.current) return;
    centerRef.current = i;
    setCenter(i);
  };
  const clearSettle = () => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = null;
  };
  useEffect(() => clearSettle, []);

  // Dışarıdan gelen değer (liste kartı, cihaz hafızası, düşen makine) → rulet oraya gider.
  useEffect(() => {
    if (dragging.current || centerRef.current === valueIndex) return;
    centerRef.current = valueIndex;
    setCenter(valueIndex);
    scrollToIndex(valueIndex, true);
  }, [valueIndex, scrollToIndex]);

  const commit = (i: number) => {
    dragging.current = false;
    moveCenter(i);
    const id = rows[i]?.id ?? null;
    if (id !== value) onChange(id);
  };
  const jump = (i: number) => {
    const k = Math.max(0, Math.min(rows.length - 1, i));
    scrollToIndex(k, true);
    commit(k);
  };

  const handlers = {
    onScroll: (e: ScrollEv) => moveCenter(wheelIndexAt(e.nativeEvent.contentOffset.y, rows.length)),
    onScrollBeginDrag: () => { dragging.current = true; clearSettle(); },
    onScrollEndDrag: (e: ScrollEv) => {
      const y = e.nativeEvent.contentOffset.y;
      clearSettle();
      settleTimer.current = setTimeout(() => jump(wheelIndexAt(y, rows.length)), SETTLE_MS);
    },
    onMomentumScrollBegin: clearSettle,
    onMomentumScrollEnd: (e: ScrollEv) => {
      clearSettle();
      commit(wheelIndexAt(e.nativeEvent.contentOffset.y, rows.length));
    },
  };
  // İlk yerleşimde seçili satıra otur (contentOffset bazı platformlarda yok sayılır).
  const onLayout = () => scrollToIndex(centerRef.current, false);
  return { listRef, center, valueIndex, onLayout, step: (d: number) => jump(centerRef.current + d), handlers };
}

export default function MachineWheel({ machines, value, onChange, style, testID = 'kk1-makine-rulet' }: {
  machines: { id: string; name: string }[];
  value: string | null;
  onChange: (id: string | null) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const t = sourceTones.machine;
  const rows = useMemo<Row[]>(() => [{ id: null, name: NO_MACHINE_LABEL }, ...machines], [machines]);
  const w = useWheel(rows, value, onChange);
  const active = rows[w.center]?.id != null;
  return (
    <View
      style={[s.wrap, { borderColor: t.border, backgroundColor: active ? t.softBg : s.wrap.backgroundColor }, style]}
      testID={testID}
      accessibilityRole="adjustable"
      accessibilityLabel="Makine"
      accessibilityValue={{ text: rows[w.center]?.name ?? NO_MACHINE_LABEL }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => w.step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
    >
      <ScrollView
        ref={w.listRef}
        testID={`${testID}-liste`}
        contentOffset={{ x: 0, y: w.valueIndex * WHEEL_ROW_H }}
        onLayout={w.onLayout}
        snapToInterval={WHEEL_ROW_H}
        decelerationRate="normal"
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        scrollEventThrottle={16}
        {...w.handlers}
      >
        {rows.map((item) => (
          <View key={item.id ?? '__none__'} testID={`${testID}-satir-${item.id ?? 'yok'}`} style={s.row}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[s.rowText, { color: t.softText }, item.id === null && s.rowTextNone]}
            >
              {item.name}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    height: WHEEL_HEIGHT,
    borderRadius: radius.md,
    borderWidth: WHEEL_BORDER,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  row: { height: WHEEL_ROW_H, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  rowText: { fontSize: typography.size.xxl, fontWeight: typography.weight.bold, textAlign: 'center' },
  rowTextNone: { fontStyle: 'italic', fontWeight: typography.weight.semibold },
});
