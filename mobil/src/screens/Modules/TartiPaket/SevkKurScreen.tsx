import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { ActivityIndicator, Button, Text } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenChrome from "../../../components/ScreenChrome";
import { usePortraitLock } from "../../../hooks/usePortraitLock";
import { useDeviceType } from "../../../hooks/useDeviceType";
import { useShipmentManualSackCountEnabled } from "../../../hooks/useFeatureFlags";
import { colors, spacing, typography } from "../../../theme";
import { DestinationLockRow } from "./DestinationLockRow";
import { SevkKurOrders } from "./SevkKurOrders";
import { Notice, NoticeLine, SackCountField } from "./SevkKurParts";
import { KurCustomerCard } from "./SevkKurCustomer";
import { kurCustomerView } from "./sevkKur";
import { useSevkKur, type SevkKurState } from "./useSevkKur";

// =============================================================================
// SEVKİYAT KUR (tam sayfa) — masaüstü "Sevkiyat Kur — N çuval" penceresinin telefon ikizi,
// KOMPAKT (2026-12-02 "sayfadaki her şey daha compact"): tek satır cari · parti → tek satır
// çuval adedi → sevk yönü YALNIZ seçim gerekiyorsa → sipariş listesi (sanal, tek kaydırıcı);
// altta sabit tek düğme. Sipariş işaretlenmezse sevk siparişsiz gider. Geri = vazgeç.
// Durum/mutasyon `useSevkKur`, kararlar `sevkKur.ts`.
// =============================================================================

function Warnings({ s }: { s: SevkKurState }) {
  return (
    <>
      {s.noted.length > 0 && (
        <Notice
          tone="warning"
          title={`${s.noted.length} çuvalda not var`}
          testID="sevk-kur-notes"
        >
          {s.noted.map((sk) => (
            <NoticeLine key={sk.id} mono={sk.sackNo} text={sk.notes ?? ""} />
          ))}
        </Notice>
      )}
      {s.unweighed && (
        <Notice tone="danger" title="Tartısız çuval var">
          {s.unweighed}
        </Notice>
      )}
      {s.postWarnings.length > 0 && (
        <Notice
          tone="warning"
          title="Sevkiyat kuruldu — dikkat"
          testID="sevk-kur-post-warnings"
        >
          {s.postWarnings.map((w) => (
            <NoticeLine key={w} mono="•" text={w} />
          ))}
        </Notice>
      )}
    </>
  );
}

function Footer({ s }: { s: SevkKurState }) {
  const insets = useSafeAreaInsets();
  const done = s.postWarnings.length > 0;
  return (
    <View
      style={[styles.footer, { paddingBottom: spacing.sm + insets.bottom }]}
    >
      {!done && !s.gate.enabled && s.gate.reason ? (
        <Text style={styles.reason}>{s.gate.reason}</Text>
      ) : null}
      {done ? (
        <Button
          mode="contained"
          icon="check"
          onPress={s.close}
          contentStyle={styles.btnContent}
          testID="sevk-kur-close"
        >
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
          {s.pending ? "İşleniyor…" : "Sevk Et"}
        </Button>
      )}
    </View>
  );
}

/** Sevk yönü — cariden/şubeden KİLİTLİ geliyorsa HİÇ çizilmez; yalnız ilk sevkte seçim. */
function DestinationPick({ s }: { s: SevkKurState }) {
  if (!s.customerId || !s.lock || s.lock.destination) return null;
  return (
    <View>
      <Text style={styles.section}>Sevk yönü</Text>
      <DestinationLockRow
        lock={s.lock}
        picked={s.picked}
        onPick={s.setPicked}
        hasBranch={!!s.branch.branchId}
      />
    </View>
  );
}

/** Listenin üstünde kayan bölüm: cari · parti, çuval adedi, (gerekirse) yön. */
function KurHeader({
  s,
  manualEnabled,
}: {
  s: SevkKurState;
  manualEnabled: boolean;
}) {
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
      {manualEnabled && (
        <SackCountField
          value={s.manualText}
          onChange={s.setManualText}
          systemCount={s.sacks.length}
          invalid={s.manualInvalid}
        />
      )}
      <DestinationPick s={s} />
      <Warnings s={s} />
    </View>
  );
}

export default function SevkKurScreen() {
  usePortraitLock(useDeviceType() === "phone");
  const s = useSevkKur();
  const manualEnabled = useShipmentManualSackCountEnabled();
  const count = s.loading ? s.params.sackIds.length : s.sacks.length;
  const header = <KurHeader s={s} manualEnabled={manualEnabled} />;
  const orderHint = kurCustomerView({
    ...s.customer,
    customerName: s.customerName,
    customerId: s.customerId,
  }).orderHint;

  return (
    <ScreenChrome title={`Sevk Et — ${count} çuval`} onStepBack={s.cancel}>
      {s.loading ? (
        <ActivityIndicator style={styles.loading} />
      ) : s.customerId ? (
        <SevkKurOrders
          customerId={s.customerId}
          branchId={s.branch.branchId}
          selectedIds={s.orderIds}
          onToggle={s.toggleOrder}
          header={header}
        />
      ) : (
        <ScrollView
          style={styles.root}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {header}
          {orderHint ? (
            <Text style={styles.muted}>
              Sipariş seçmek için önce müşteri seçin.
            </Text>
          ) : null}
        </ScrollView>
      )}
      <Footer s={s} />
    </ScreenChrome>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.md, paddingBottom: spacing.xxl },
  header: { gap: spacing.sm },
  loading: { marginTop: spacing.xxl },
  section: {
    fontSize: typography.size.sm,
    fontWeight: "700",
    color: colors.textSecondary,
  },
  muted: {
    fontSize: typography.size.sm,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.sm,
  },
  footer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  reason: {
    fontSize: typography.size.sm,
    fontWeight: "700",
    color: colors.warningText,
    textAlign: "center",
  },
  btnContent: { height: 54 },
});
