import React, { useEffect, useRef } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenChrome from '../../../components/ScreenChrome';
import { usePortraitLock } from '../../../hooks/usePortraitLock';
import { useDeviceType } from '../../../hooks/useDeviceType';
import { useShipmentManualSackCountEnabled } from '../../../hooks/useFeatureFlags';
import { colors, spacing, typography } from '../../../theme';
import { DestinationLockRow } from './DestinationLockRow';
import { SevkKurOrders } from './SevkKurOrders';
import { SackCountField } from './SevkKurParts';
import { KurCustomerCard } from './SevkKurCustomer';
import { OnizlemeStep } from './OnizlemeStep';
import { SevkBasari } from './BasariPage';
import { kurCustomerView } from './sevkKur';
import { useSevkKur, type SevkKurState } from './useSevkKur';

// =============================================================================
// SEVKİYAT KUR (tam sayfa, iki adım) — masaüstü "Sevkiyat Kur — N çuval" penceresinin telefon
// ikizi, KOMPAKT (2026-12-02 "sayfadaki her şey daha compact"). 1) Kur: tek satır cari · parti →
// tek satır çuval adedi → sevk yönü YALNIZ seçim gerekiyorsa → sipariş listesi (sanal, tek
// kaydırıcı); "Sevk Et" GÖNDERMEZ, önizlemeyi açar. 2) Önizleme (`OnizlemeStep`): özet, uyarılar,
// çuval listesi, "Onayla ve Sevk Et". Geri (üst ok / Android) bir adım geri; gönderim uçuştayken
// hiçbir yere. 3) Başarı (`BasariPage`): tam ekran, dönüş bugünkü yere. Durum/mutasyon `useSevkKur`, kararlar `sevkKur.ts` + `sevkOnizleme.ts`.
// =============================================================================

function KurFooter({ s }: { s: SevkKurState }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.footer, { paddingBottom: spacing.sm + insets.bottom }]}>
      {!s.gate.enabled && s.gate.reason ? <Text style={styles.reason}>{s.gate.reason}</Text> : null}
      <Button
        mode="contained"
        icon="truck-fast"
        buttonColor={colors.successDark}
        disabled={!s.gate.enabled}
        onPress={s.openPreview}
        contentStyle={styles.btnContent}
        testID="sevk-kur-next"
      >
        Sevk Et
      </Button>
    </View>
  );
}

/** Sevk yönü — cariden/şubeden KİLİTLİ geliyorsa HİÇ çizilmez; yalnız ilk sevkte seçim. */
function DestinationPick({ s }: { s: SevkKurState }) {
  if (!s.customerId || !s.lock || s.lock.destination) return null;
  return (
    <View>
      <Text style={styles.section}>Sevk yönü</Text>
      <DestinationLockRow lock={s.lock} picked={s.picked} onPick={s.setPicked} hasBranch={!!s.branch.branchId} />
    </View>
  );
}

/** Listenin üstünde kayan bölüm: cari · parti, çuval adedi, (gerekirse) yön. */
function KurHeader({ s, manualEnabled }: { s: SevkKurState; manualEnabled: boolean }) {
  return (
    <View style={styles.header}>
      <KurCustomerCard
        customerName={s.customerName}
        pickable={s.customer.pickable}
        conflict={s.customer.conflict}
        onPick={s.customer.pick}
        lotName={s.lotName}
        branchName={s.branch.branchName}
      />
      {manualEnabled && <SackCountField value={s.manualText} onChange={s.setManualText} systemCount={s.sacks.length} invalid={s.manualInvalid} />}
      <DestinationPick s={s} />
    </View>
  );
}

function KurStep({ s }: { s: SevkKurState }) {
  const manualEnabled = useShipmentManualSackCountEnabled();
  const header = <KurHeader s={s} manualEnabled={manualEnabled} />;
  const orderHint = kurCustomerView({ ...s.customer, customerName: s.customerName, customerId: s.customerId }).orderHint;
  return (
    <>
      {s.customerId ? (
        <SevkKurOrders customerId={s.customerId} branchId={s.branch.branchId} selectedIds={s.orderIds} onToggle={s.toggleOrder} header={header} />
      ) : (
        <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {header}
          {orderHint ? <Text style={styles.muted}>Sipariş seçmek için önce müşteri seçin.</Text> : null}
        </ScrollView>
      )}
      <KurFooter s={s} />
    </>
  );
}

/** Android geri tuşu üst okla AYNI: önizlemeden Kur'a; gönderim uçuştayken yutulur. */
function useStepBack(s: SevkKurState) {
  const { step, pending } = s;
  const created = s.result !== null;
  const cancelRef = useRef(s.cancel);
  cancelRef.current = s.cancel;
  useEffect(() => {
    // Başarı sayfası kendi geri tuşunu yönetir (tek çıkış); burada yalnız önizleme / uçuş.
    if ((step === 'kur' && !pending) || created) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancelRef.current();
      return true;
    });
    return () => sub.remove();
  }, [step, pending, created]);
}

export default function SevkKurScreen() {
  usePortraitLock(useDeviceType() === 'phone');
  const s = useSevkKur();
  useStepBack(s);
  const count = s.loading ? s.params.sackIds.length : s.sacks.length;
  // Sevk kuruldu → tam ekran başarı sayfası (çubuk yok); dönüş bugünkü yere.
  if (s.result) return <SevkBasari result={s.result} onDone={s.close} />;
  const title = s.step === 'onizleme' ? 'Sevk Önizleme' : `Sevk Et — ${count} çuval`;

  return (
    <ScreenChrome title={title} onStepBack={s.cancel}>
      {s.loading ? <ActivityIndicator style={styles.loading} /> : s.step === 'onizleme' ? <OnizlemeStep s={s} /> : <KurStep s={s} />}
    </ScreenChrome>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: spacing.xxl },
  header: { gap: spacing.sm },
  loading: { marginTop: spacing.xxl },
  section: { fontSize: typography.size.sm, fontWeight: '700', color: colors.textSecondary },
  muted: { fontSize: typography.size.sm, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.sm },
  footer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  reason: { fontSize: typography.size.sm, fontWeight: '700', color: colors.warningText, textAlign: 'center' },
  btnContent: { height: 54 },
});
