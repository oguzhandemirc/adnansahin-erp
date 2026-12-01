import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenChrome from '../../../components/ScreenChrome';
import { usePortraitLock } from '../../../hooks/usePortraitLock';
import { useDeviceType } from '../../../hooks/useDeviceType';
import { useShipmentManualSackCountEnabled } from '../../../hooks/useFeatureFlags';
import { colors, spacing, typography } from '../../../theme';
import { DestinationLockRow } from './DestinationLockRow';
import { SevkKurOrders } from './SevkKurOrders';
import { Notice, NoticeLine, PreviewPanel, SackCountField } from './SevkKurParts';
import { KurCustomerCard } from './SevkKurCustomer';
import { CUSTOMER_CONFLICT_TEXT, kurCustomerView } from './sevkKur';
import { useSevkKur, type SevkKurState } from './useSevkKur';

// =============================================================================
// SEVKİYAT KUR (tam sayfa) — masaüstü "Sevkiyat Kur — N çuval" penceresinin
// telefon ikizi. Yukarıdan aşağı: uyarılar → müşteri + parti → çuval adedi →
// sipariş / siparişsiz → canlı önizleme → sevk yönü; altta sabit tek düğme.
// Geri = vazgeç. Durum/mutasyon `useSevkKur`, kararlar `sevkKur.ts`.
// =============================================================================

function Warnings({ s }: { s: SevkKurState }) {
  return (
    <>
      {s.customer.conflict && (
        <Notice tone="danger" title="Seçim düzeltilmeli" testID="sevk-kur-customer-conflict">
          {CUSTOMER_CONFLICT_TEXT}
        </Notice>
      )}
      {!s.customer.conflict && s.branch.conflict && (
        <Notice tone="danger" title="Seçim düzeltilmeli">
          Çuvallar farklı şubelere ait — bir sevkiyat tek şubeye kurulur.
        </Notice>
      )}
      {s.noted.length > 0 && (
        <Notice tone="warning" title={`${s.noted.length} çuvalda not var`} testID="sevk-kur-notes">
          {s.noted.map((sk) => (
            <NoticeLine key={sk.id} mono={sk.sackNo} text={sk.notes ?? ''} />
          ))}
        </Notice>
      )}
      {s.mismatch && (
        <Notice tone="warning" title={s.mismatch.title}>
          {s.mismatch.lines.map((l) => (
            <NoticeLine key={l.key} mono={l.barcode} text={l.message} />
          ))}
        </Notice>
      )}
      {s.unweighed && (
        <Notice tone="danger" title="Tartısız çuval var">
          {s.unweighed}
        </Notice>
      )}
    </>
  );
}

function Footer({ s }: { s: SevkKurState }) {
  const insets = useSafeAreaInsets();
  const done = s.postWarnings.length > 0;
  return (
    <View style={[styles.footer, { paddingBottom: spacing.sm + insets.bottom }]}>
      {!done && !s.gate.enabled && s.gate.reason ? <Text style={styles.reason}>{s.gate.reason}</Text> : null}
      {done ? (
        <Button mode="contained" icon="check" onPress={s.close} contentStyle={styles.btnContent} testID="sevk-kur-close">
          Kapat
        </Button>
      ) : (
        <Button
          mode="contained"
          icon="truck-fast"
          buttonColor={colors.successDark}
          disabled={!s.gate.enabled}
          loading={s.pending}
          onPress={s.submit}
          contentStyle={styles.btnContent}
          testID="sevk-kur-submit"
        >
          {s.pending ? 'İşleniyor…' : 'Sevk Et'}
        </Button>
      )}
    </View>
  );
}

/** Müşteriye bağlı bölümler — sipariş · önizleme · sevk yönü (müşteri yokken çizilmez). */
function CustomerSections({ s, customerId }: { s: SevkKurState; customerId: string }) {
  return (
    <>
      <SevkKurOrders
        customerId={customerId}
        branchId={s.branch.branchId}
        orderless={s.orderless}
        onOrderless={s.setOrderless}
        selectedIds={s.orderIds}
        onToggle={s.toggleOrder}
      />
      <Text style={styles.section}>Önizleme</Text>
      <PreviewPanel preview={s.preview.data?.data} loading={s.preview.isLoading} error={s.preview.error} />
      <Text style={styles.section}>Sevk yönü</Text>
      <DestinationLockRow lock={s.lock} picked={s.picked} onPick={s.setPicked} hasBranch={!!s.branch.branchId} />
    </>
  );
}

export default function SevkKurScreen() {
  usePortraitLock(useDeviceType() === 'phone');
  const s = useSevkKur();
  const manualEnabled = useShipmentManualSackCountEnabled();
  const count = s.loading ? s.params.sackIds.length : s.sacks.length;

  return (
    <ScreenChrome title={`Sevkiyat Kur — ${count} çuval`} subtitle={s.customerName ?? undefined} onStepBack={s.cancel}>
      {s.loading ? (
        <ActivityIndicator style={styles.loading} />
      ) : (
        <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Warnings s={s} />
          <KurCustomerCard
            customerName={s.customerName}
            pickable={s.customer.pickable}
            conflict={s.customer.conflict}
            onPick={s.customer.pick}
            lotName={s.lotName}
            branchName={s.branch.branchName}
          />
          {manualEnabled && (
            <SackCountField value={s.manualText} onChange={s.setManualText} systemCount={s.sacks.length} invalid={s.manualInvalid} />
          )}
          {s.customerId ? (
            <CustomerSections s={s} customerId={s.customerId} />
          ) : kurCustomerView({ ...s.customer, customerName: s.customerName, customerId: s.customerId }).orderHint ? (
            <Text style={styles.muted}>Sipariş seçmek için önce müşteri seçin.</Text>
          ) : null}
          {s.postWarnings.length > 0 && (
            <Notice tone="warning" title="Sevkiyat kuruldu — dikkat" testID="sevk-kur-post-warnings">
              {s.postWarnings.map((w) => (
                <Text key={w} style={styles.postWarn}>• {w}</Text>
              ))}
            </Notice>
          )}
        </ScrollView>
      )}
      <Footer s={s} />
    </ScreenChrome>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl },
  loading: { marginTop: spacing.xxl },
  section: { fontSize: typography.size.sm, fontWeight: '700', color: colors.textSecondary, marginBottom: -spacing.xs },
  muted: { fontSize: typography.size.sm, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.sm },
  postWarn: { fontSize: typography.size.sm, color: colors.warningText, marginTop: 2 },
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
