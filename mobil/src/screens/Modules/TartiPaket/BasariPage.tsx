import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { Button, Icon, Text } from 'react-native-paper';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';
import { getShipmentDispatchHtml } from '../../../services/shipmentDispatchPrint';
import { printHtml } from '../../../services/printHtml';
import { colors, spacing, typography } from '../../../theme';
import { SUCCESS_ANIM, autoCloseMs, successView, type ShipmentSuccess } from './sevkBasari';

// =============================================================================
// SEVK BAŞARI SAYFASI (tam ekran, "siparişiniz alındı" tarzı) — yeşil daire yaylanarak büyür,
// içinden beyaz tik çıkar, altında "Sevk edildi" + numara + tek satır özet; en altta büyük
// "Tamam". Yalnız transform/opacity canlanır (UI thread, zayıf cihaz); "hareketi azalt" açıksa
// son hâl doğrudan. "Tamam" / ~4 sn / Android geri → bugünkü dönüş (`onDone`); sevk ekranına
// geri dönülmez. "İrsaliye" mevcut yazdırma yolu (`getShipmentDispatchHtml`), basılınca
// kendiliğinden kapanma iptal. Kararlar `sevkBasari.ts`.
// =============================================================================

const CIRCLE = 168;
const back = Easing.out(Easing.back(1.7));

function useSuccessAnimation() {
  const reduced = useReducedMotion();
  const start = reduced ? 1 : 0;
  const circle = useSharedValue(start);
  const ring = useSharedValue(start);
  const check = useSharedValue(start);
  const text = useSharedValue(start);
  useEffect(() => {
    if (reduced) return;
    circle.value = withTiming(1, { duration: SUCCESS_ANIM.circleMs, easing: back });
    ring.value = withDelay(SUCCESS_ANIM.circleMs - 120, withTiming(1, { duration: 560, easing: Easing.out(Easing.cubic) }));
    check.value = withDelay(SUCCESS_ANIM.checkDelayMs, withTiming(1, { duration: SUCCESS_ANIM.checkMs, easing: back }));
    text.value = withDelay(SUCCESS_ANIM.textDelayMs, withTiming(1, { duration: SUCCESS_ANIM.textMs, easing: Easing.out(Easing.cubic) }));
  }, [reduced, circle, ring, check, text]);
  return {
    circle: useAnimatedStyle(() => ({ opacity: Math.min(1, circle.value * 2), transform: [{ scale: circle.value }] })),
    // Halka: daireden dışa doğru bir kez yayılıp söner (yalnız reduced değilse görünür).
    ring: useAnimatedStyle(() => ({ opacity: reduced || ring.value === 0 ? 0 : 0.35 * (1 - ring.value), transform: [{ scale: 1 + 0.45 * ring.value }] })),
    check: useAnimatedStyle(() => ({ opacity: check.value, transform: [{ scale: 0.3 + 0.7 * check.value }, { rotate: `${(1 - check.value) * -35}deg` }] })),
    text: useAnimatedStyle(() => ({ opacity: text.value, transform: [{ translateY: (1 - text.value) * 14 }] })),
  };
}

/** Tek çıkış: "Tamam", süre ve geri tuşu aynı yere — ve yalnız BİR kez. */
function useExit(onDone: () => void, delayMs: number | null) {
  const done = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const exit = useRef(() => {
    if (done.current) return;
    done.current = true;
    onDoneRef.current();
  }).current;
  useEffect(() => {
    if (delayMs == null) return undefined;
    const t = setTimeout(exit, delayMs);
    return () => clearTimeout(t);
  }, [delayMs, exit]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      exit();
      return true;
    });
    return () => sub.remove();
  }, [exit]);
  return exit;
}

function usePrintDispatch(shipmentId: string) {
  const [printing, setPrinting] = useState(false);
  const print = async (): Promise<void> => {
    setPrinting(true);
    try {
      await printHtml({ html: await getShipmentDispatchHtml(shipmentId), margins: { left: 0, top: 0, right: 0, bottom: 0 } });
    } catch (e) {
      const msg = (e as Error).message ?? '';
      if (!/did not complete|cancel/i.test(msg)) Toast.show({ type: 'error', text1: 'Yazdırılamadı', text2: msg });
    } finally {
      setPrinting(false);
    }
  };
  return { printing, print };
}

export function SevkBasari({ result, onDone }: { result: ShipmentSuccess; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const anim = useSuccessAnimation();
  const [printTouched, setPrintTouched] = useState(false);
  const exit = useExit(onDone, autoCloseMs({ warningCount: result.warnings.length, printTouched }));
  const { printing, print } = usePrintDispatch(result.id);
  const v = successView(result);
  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.md }]} testID="sevk-basari">
      <View style={styles.center}>
        <View style={styles.badge}>
          <Animated.View style={[styles.circle, styles.ring, anim.ring]} />
          <Animated.View style={[styles.circle, anim.circle]} />
          <Animated.View style={[styles.check, anim.check]}>
            <Icon source="check-bold" size={92} color={colors.textOnDark} />
          </Animated.View>
        </View>
        <Animated.View style={[styles.texts, anim.text]}>
          <Text style={styles.title} accessibilityRole="header">
            {v.title}
          </Text>
          <Text style={styles.number} selectable testID="sevk-basari-no">
            {v.number}
          </Text>
          <Text style={styles.summary}>{v.summary}</Text>
          {result.warnings.map((w) => (
            <Text key={w} style={styles.warn}>
              • {w}
            </Text>
          ))}
        </Animated.View>
      </View>
      <View style={styles.actions}>
        <Button
          mode="outlined"
          icon="printer"
          loading={printing}
          disabled={printing}
          onPress={() => {
            setPrintTouched(true);
            void print();
          }}
          contentStyle={styles.btnContent}
          testID="sevk-basari-irsaliye"
        >
          İrsaliye
        </Button>
        <Button mode="contained" buttonColor={colors.successDark} onPress={exit} contentStyle={styles.btnContentBig} labelStyle={styles.okLabel} testID="sevk-basari-tamam">
          Tamam
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl },
  badge: { width: CIRCLE, height: CIRCLE, alignItems: 'center', justifyContent: 'center' },
  circle: { position: 'absolute', width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, backgroundColor: colors.success },
  ring: { backgroundColor: colors.successContainer },
  check: { alignItems: 'center', justifyContent: 'center' },
  texts: { alignItems: 'center', gap: spacing.xs },
  title: { fontSize: typography.size.display, fontWeight: '800', color: colors.text, textAlign: 'center' },
  number: { fontFamily: 'monospace', fontSize: typography.size.xl, fontWeight: '700', color: colors.successDark },
  summary: { fontSize: typography.size.lg, color: colors.textSecondary, textAlign: 'center' },
  warn: { fontSize: typography.size.sm, color: colors.warningText, textAlign: 'center', marginTop: spacing.xs },
  actions: { gap: spacing.sm },
  btnContent: { height: 48 },
  btnContentBig: { height: 60 },
  okLabel: { fontSize: typography.size.lg, fontWeight: '800' },
});
