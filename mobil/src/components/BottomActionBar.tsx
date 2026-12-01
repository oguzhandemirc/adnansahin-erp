import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Icon, Text, TouchableRipple } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, typography } from '../theme';

// =============================================================================
// Ekranın ALTINDA SABİT eylem menüsü — ikon + kısa yazı, eşit genişlikte tuşlar.
// Başlığın ikinci katındaki çiplerin (telefon) ve başlık ikonlarının (tablet)
// yerini alır: tek akış, iki cihazda aynı yer. Dokunma hedefi ≥ 56dp; alt güvenli
// alan (gesture çubuğu) boşluğu bileşenin içindedir, ekran ayrıca eklemez.
// En çok 5 tuş — fazlası sığmaz (≈411dp telefonda tuş başı ~80dp).
// =============================================================================

export const BOTTOM_ACTION_MAX = 5;
/** Dokunma hedefi alt sınırı (dp). */
export const BOTTOM_ACTION_MIN_HEIGHT = 56;

export interface BottomAction {
  key: string;
  /** MaterialCommunityIcons adı. */
  icon: string;
  /** Kısa yazı (tek satır; uzunsa kesilir — `labelLines: 2` ile iki satıra kırılır). */
  label: string;
  /** Yazı satır sınırı (varsayılan 1). Sayı taşıyan uzun etiket ("Hepsini Sevk Et (12)") için 2. */
  labelLines?: 1 | 2;
  onPress: () => void;
  disabled?: boolean;
  /** Birincil (vurgulu) tuş — dolu marka zemini, beyaz ikon/yazı. Ekranda en çok bir tane. */
  primary?: boolean;
  /** Ekran okuyucu için uzun açıklama; verilmezse `label`. */
  accessibilityLabel?: string;
}

export default function BottomActionBar({
  actions,
  above,
}: {
  actions: readonly BottomAction[];
  /** Tuş satırının HEMEN üstündeki tek satır (ör. donanım okuyucu tetik ipucu). Tuş yoksa yalnız bu çizilir. */
  above?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  if (__DEV__ && actions.length > BOTTOM_ACTION_MAX) {
    console.warn(`BottomActionBar: en çok ${BOTTOM_ACTION_MAX} tuş (${actions.length} verildi, fazlası çizilmez)`);
  }
  const shown = actions.slice(0, BOTTOM_ACTION_MAX);
  if (above != null) {
    return (
      <View style={[styles.wrap, { paddingBottom: insets.bottom }]} testID="bottom-action-bar">
        {above}
        {shown.length > 0 ? <View style={styles.row}>{shown.map(renderItem)}</View> : null}
      </View>
    );
  }
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]} testID="bottom-action-bar">
      {shown.map(renderItem)}
    </View>
  );
}

function renderItem(a: BottomAction) {
  return (
    <TouchableRipple
      key={a.key}
      onPress={a.onPress}
      disabled={a.disabled}
      style={[styles.item, a.primary && styles.itemPrimary]}
      accessibilityRole="button"
      accessibilityLabel={a.accessibilityLabel ?? a.label}
      accessibilityState={{ disabled: !!a.disabled }}
      testID={`bottom-action-${a.key}`}
    >
      <View style={[styles.itemInner, a.disabled && styles.disabled]}>
        <Icon source={a.icon} size={24} color={a.primary ? colors.textOnDark : colors.brand} />
        <Text style={[styles.label, a.primary && styles.labelPrimary]} numberOfLines={a.labelLines ?? 1}>
          {a.label}
        </Text>
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderStrong,
  },
  wrap: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderStrong,
  },
  row: { flexDirection: 'row' },
  item: { flex: 1, minHeight: BOTTOM_ACTION_MIN_HEIGHT + 8 },
  itemPrimary: { backgroundColor: colors.brand },
  labelPrimary: { color: colors.textOnDark },
  itemInner: {
    flex: 1,
    minHeight: BOTTOM_ACTION_MIN_HEIGHT + 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
  },
  disabled: { opacity: 0.4 },
  label: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    color: colors.text,
    textAlign: 'center',
  },
});
