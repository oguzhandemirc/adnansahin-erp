import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, Text, TextInput, TouchableRipple } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQuery } from '@tanstack/react-query';
import ModuleSheet from '../../../components/ModuleSheet';
import ModalTextInput from '../../../components/ModalTextInput';
import { packingService, type SackTargetRow } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import {
  CUSTOMERLESS_LABEL,
  MOVE_ROLLS_DESCRIPTION,
  isCustomerMismatch,
  moveMismatchText,
  moveRollsTitle,
  moveTargetMeta,
  moveTargets,
} from './sackOps';

// =============================================================================
// "Başka Çuvala Aktar" — masaüstü `MoveRollsDialog` ikizi. Hedefler `sack-search` (scope=POOL,
// sunucu araması, en yeni üstte, 20 satır) — müşteri havuzundan DEĞİL: sunucu müşteri eşleşmesi
// aramaz, yalnız iki çuvalın da depoda olmasını ister; seçici bu kuralla birebir örtüşür.
// Farklı carinin çuvalı ENGELLENMEZ ama tek dokunuşla da taşınmaz: ayrı onay adımı.
// =============================================================================

export interface MoveRollsJob {
  sackId: string;
  rollIds: string[];
  sourceCustomerId: string | null;
  sourceCustomerName: string | null;
}

/** Seçili topları hedef çuvala taşıyan mutasyon. */
function useMoveRollsMutation(job: MoveRollsJob | null, count: number, onDismiss: () => void, onDone: () => void) {
  return useMutation({
    mutationFn: (targetSackId: string) => packingService.moveRollsToSack(job!.sackId, job!.rollIds, targetSackId),
    onSuccess: (res) => {
      Toast.show({ type: 'success', text1: res.message ?? `${count} top taşındı` });
      onDismiss();
      onDone();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'Aktarılamadı', text2: e.message });
    },
  });
}

export function MoveRollsSheet({ job, onDismiss, onDone }: { job: MoveRollsJob | null; onDismiss: () => void; onDone: () => void }) {
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 300);
  const [confirm, setConfirm] = useState<SackTargetRow | null>(null);
  useEffect(() => {
    if (job) {
      setSearch('');
      setConfirm(null);
    }
  }, [job]);
  const count = job?.rollIds.length ?? 0;

  const targetsQ = useQuery({
    queryKey: ['sack-search', 'move-targets', debounced],
    queryFn: () => packingService.searchPoolSackTargets(debounced),
    enabled: !!job,
    staleTime: 5_000,
  });
  const targets = job ? moveTargets(targetsQ.data?.data ?? [], job.sackId) : [];

  const mut = useMoveRollsMutation(job, count, onDismiss, onDone);

  const pick = (t: SackTargetRow) => {
    if (!job) return;
    if (isCustomerMismatch(job.sourceCustomerId, t)) setConfirm(t);
    else mut.mutate(t.id);
  };

  if (confirm && job) {
    return (
      <MoveMismatchConfirm
        message={moveMismatchText({ sourceCustomerName: job.sourceCustomerName, target: confirm, count })}
        pending={mut.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={() => mut.mutate(confirm.id)}
      />
    );
  }

  return (
    <ModuleSheet
      visible={job !== null}
      onDismiss={() => !mut.isPending && onDismiss()}
      size="sm"
      title={moveRollsTitle(count)}
      subtitle={MOVE_ROLLS_DESCRIPTION}
      subtitleLines={0}
      footer={
        <Button onPress={onDismiss} disabled={mut.isPending}>
          Vazgeç
        </Button>
      }
    >
      <ModalTextInput
        mode="outlined"
        dense
        placeholder="Çuval kodu / müşteri ara…"
        value={search}
        onChangeText={setSearch}
        left={<TextInput.Icon icon="magnify" />}
        testID="move-rolls-search"
      />
      {targetsQ.isLoading ? <ActivityIndicator style={styles.loading} color={colors.brand} /> : null}
      {targetsQ.error ? <Text style={styles.error}>Çuvallar alınamadı: {(targetsQ.error as Error).message}</Text> : null}
      {!targetsQ.isLoading && !targetsQ.error && targets.length === 0 ? (
        <Text style={styles.muted}>{debounced ? 'Aramayla eşleşen depo çuvalı yok.' : 'Depoda başka çuval yok — önce yeni çuval açın.'}</Text>
      ) : null}
      {targets.map((t) => (
        <MoveTargetRow
          key={t.id}
          target={t}
          mismatch={job ? isCustomerMismatch(job.sourceCustomerId, t) : false}
          disabled={mut.isPending}
          onPress={() => pick(t)}
        />
      ))}
    </ModuleSheet>
  );
}

/** Farklı carinin çuvalına aktarmadan önceki ayrı onay adımı. */
function MoveMismatchConfirm(props: { message: string; pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  const { message, pending, onCancel, onConfirm } = props;
  return (
    <ModuleSheet
      visible
      onDismiss={() => !pending && onCancel()}
      size="sm"
      title="Farklı müşteri"
      footer={
        <>
          <Button onPress={onCancel} disabled={pending}>
            Vazgeç
          </Button>
          <Button mode="contained" loading={pending} disabled={pending} onPress={onConfirm} testID="move-rolls-confirm-mismatch">
            Yine de Aktar
          </Button>
        </>
      }
    >
      <View style={styles.warnBox}>
        <Icon source="alert" size={20} color={colors.warningText} />
        <Text style={styles.warnText}>{message}</Text>
      </View>
    </ModuleSheet>
  );
}

/** Hedef çuval satırı. */
function MoveTargetRow(props: { target: SackTargetRow; mismatch: boolean; disabled: boolean; onPress: () => void }) {
  const { target: t, mismatch, disabled, onPress } = props;
  return (
    <TouchableRipple
      disabled={disabled}
      onPress={onPress}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`${t.sackNo} çuvalına aktar`}
      testID={`move-target-${t.id}`}
    >
      <View style={styles.rowInner}>
        <View style={styles.flex}>
          <Text style={styles.sackNo}>
            {t.sackNo} <Text style={styles.customer}>· {t.customer?.name ?? CUSTOMERLESS_LABEL}</Text>
          </Text>
          <Text style={styles.meta}>{moveTargetMeta(t)}</Text>
          {mismatch ? <Text style={styles.mismatch}>Farklı müşteri — yine de aktarılabilir</Text> : null}
        </View>
        <Icon source="swap-horizontal" size={20} color={colors.textSecondary} />
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loading: { marginVertical: spacing.lg },
  error: { fontSize: typography.size.sm, color: colors.danger },
  muted: { fontSize: typography.size.sm, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, minHeight: 56, justifyContent: 'center' },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  sackNo: { fontSize: typography.size.base, fontWeight: '700', color: colors.text },
  customer: { fontSize: typography.size.sm, fontWeight: '400', color: colors.textSecondary },
  meta: { fontSize: typography.size.xs, color: colors.textSecondary, fontVariant: ['tabular-nums'], marginTop: 1 },
  mismatch: { fontSize: typography.size.xs, color: colors.warningText, fontWeight: '600', marginTop: 1 },
  warnBox: { flexDirection: 'row', gap: spacing.sm, borderWidth: 1, borderColor: palette.amber[500], backgroundColor: palette.amber[50], borderRadius: radius.md, padding: spacing.md },
  warnText: { flex: 1, fontSize: typography.size.sm, color: colors.text },
});
