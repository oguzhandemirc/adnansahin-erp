// =============================================================================
// KK1 — Makine RULETİ: tek görünen satır; dikey kaydırınca satır satır döner, savurunca doğal
// ivmeyle akar, satıra oturur. Yalnız makine adı yazar (ilk satır "Makinesiz" — makine
// opsiyoneldir). Seçim YALNIZ kaydırma oturunca (momentum sonu) ya da gecikmeli bırakışta
// yazılır — parmak dolaşırken kayıt değişmez. Yeni paket yok: ScrollView + snapToInterval
// (FlatList DEĞİL: sayfa ScrollView içinde iç içe VirtualizedList uyarısı; ≤ ~100 satır ucuz).
// Sayfa kaydırmasıyla çakışmasın diye `nestedScrollEnabled` (Android iç içe dikey kaydırmada
// dokunuşu önce rulet alır).
// DOKUNUŞ (2026-11-30 kullanıcı kararı): ayrı liste düğmesi YOK — rulete dokununca `onPress`
// (makine seçim kartı) açılır. Satırlar `Pressable`: küçük parmak kıpırtısı dokunuş sayılır,
// gerçek kaydırma başlayınca ScrollView dokunuşu üstlenir ve basış İPTAL olur (kart açılmaz).
// Görünüm: dolu mavi zemin, beyaz yazı, çerçeve yok.
// =============================================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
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

/** Rulet yüksekliği (tek görünen satır) = satırdaki sorun tuşlarının boyu. */
export const WHEEL_HEIGHT = 78;
/** Satır yüksekliği = kaydırma adımı (çerçeve yok → rulet yüksekliğine eşit). */
export const WHEEL_ROW_H = WHEEL_HEIGHT;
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

export default function MachineWheel({ machines, value, onChange, onPress, style, testID = 'kk1-makine-rulet' }: {
  machines: { id: string; name: string }[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** Dokunuş (kaydırma değil) — makine seçim kartını açar. */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const t = sourceTones.machine;
  const rows = useMemo<Row[]>(() => [{ id: null, name: NO_MACHINE_LABEL }, ...machines], [machines]);
  const w = useWheel(rows, value, onChange);
  return (
    <View
      style={[s.wrap, { backgroundColor: t.solidBg }, style]}
      testID={testID}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Makine"
      accessibilityHint="Dokununca makine listesi açılır; yukarı/aşağı kaydırınca makine değişir."
      accessibilityValue={{ text: rows[w.center]?.name ?? NO_MACHINE_LABEL }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
      onAccessibilityAction={(e) => {
        const a = e.nativeEvent.actionName;
        if (a === 'activate') onPress?.();
        else w.step(a === 'increment' ? 1 : -1);
      }}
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
          <Pressable
            key={item.id ?? '__none__'}
            testID={`${testID}-satir-${item.id ?? 'yok'}`}
            onPress={onPress}
            android_ripple={{ color: 'rgba(255,255,255,0.18)' }}
            style={s.row}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={[s.rowText, { color: t.solidText }, item.id === null && s.rowTextNone]}
            >
              {item.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { height: WHEEL_HEIGHT, borderRadius: radius.md, overflow: 'hidden' },
  row: { height: WHEEL_ROW_H, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  rowText: { fontSize: typography.size.display, fontWeight: typography.weight.bold, textAlign: 'center' },
  rowTextNone: { fontStyle: 'italic', fontWeight: typography.weight.semibold },
});
