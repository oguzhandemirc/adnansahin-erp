import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import ModuleSheet, { sheet } from '../../../components/ModuleSheet';
import ModalTextInput from '../../../components/ModalTextInput';
import { packingService, type PackingGroupSummary } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { useAttemptToken } from '../../../offline/attemptToken';
import { colors, palette, radius, spacing, typography } from '../../../theme';
import {
  LOT_NOTE_MAX,
  assignButtonLabel,
  assignDescription,
  assignSuccessText,
  assignTargetKey,
  assignTargetLabel,
  assignTargets,
  buildAssignRequest,
  type AssignRequest,
  type AssignTarget,
} from './lotManage';
import { invalidateLotViews } from './useLotMenu';

// =============================================================================
// "Partiye Al (n)" — seçili çuvalları bir partiye alır (masaüstü `AssignPackingGroupDialog`,
// lot=true ikizi): yeni parti (numarayı sistem verir; not opsiyonel) · carinin açık bir
// partisi · (parti içindeysen) havuz. Hedefte YENİ ambalaj no; kaynakta boşluk kalır.
// Paketleme'de çuvallar tek caridedir → engel doğmaz; "Tüm Çuvallar"da masaüstünün "tek cari"
// engeli `block` ile gelir (`assignBlock`, aynı metin). Token mantıksal deneme başına: her açılış yeni deneme.
// =============================================================================

function send(req: AssignRequest): Promise<{ name: string | null }> {
  if (req.op === 'create') return packingService.createPackingGroupWithSacks(req.body).then((r) => ({ name: r.data.name }));
  if (req.op === 'add') return packingService.addSacksToPackingGroup(req.groupId, req.sackIds).then((r) => ({ name: r.data.name }));
  return packingService.removeSacksFromPackingGroup(req.sackIds).then(() => ({ name: null }));
}

export function useAssignLot(p: {
  customerId: string | null;
  currentLotId: string | null;
  lots: readonly PackingGroupSummary[];
  onDone: () => void;
  /** Seçim engeli ("Tüm Çuvallar": müşterisiz / çok cari — `assignBlock`); varsa pencere nedeni söyler, düğme pasif. */
  block?: string | null;
}) {
  const qc = useQueryClient();
  const attempt = useAttemptToken();
  const [sackIds, setSackIds] = useState<string[] | null>(null);
  const [target, setTarget] = useState<AssignTarget>({ kind: 'new' });
  const [note, setNote] = useState('');
  const targets = assignTargets({ lots: p.lots, currentLotId: p.currentLotId });

  const open = (ids: readonly string[]) => {
    if (ids.length === 0) return;
    attempt.renew();
    setTarget({ kind: 'new' });
    setNote('');
    setSackIds([...ids]);
  };
  const close = () => setSackIds(null);

  const mut = useMutation({
    mutationFn: () => send(buildAssignRequest(target, { customerId: p.customerId ?? '', sackIds: sackIds ?? [], note, clientToken: attempt.token() })),
    onSuccess: ({ name }) => {
      attempt.onSuccess();
      Toast.show({ type: 'success', text1: assignSuccessText(sackIds?.length ?? 0, target, name) });
      close();
      if (p.customerId) invalidateLotViews(qc, p.customerId);
      p.onDone();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      attempt.onFailure(e);
      Toast.show({ type: 'error', text1: 'Partiye alınamadı', text2: e.message });
    },
  });

  const sheetEl = (
    <AssignLotView
      count={sackIds === null ? null : sackIds.length}
      busy={mut.isPending}
      block={p.block ?? null}
      onClose={close}
      onConfirm={() => mut.mutate()}
      targets={targets}
      target={target}
      onTarget={setTarget}
      note={note}
      onNote={setNote}
    />
  );
  return { open, sheet: sheetEl };
}

function AssignLotView(p: {
  /** null = kapalı. */
  count: number | null;
  busy: boolean;
  block: string | null;
  onClose: () => void;
  onConfirm: () => void;
  targets: AssignTarget[];
  target: AssignTarget;
  onTarget: (t: AssignTarget) => void;
  note: string;
  onNote: (v: string) => void;
}) {
  const count = p.count ?? 0;
  return (
    <ModuleSheet
      visible={p.count !== null}
      onDismiss={() => !p.busy && p.onClose()}
      size="sm"
      title="Partiye Al / Transfer"
      subtitle={assignDescription(count)}
      subtitleLines={0}
      footer={
        <>
          <Button onPress={p.onClose} disabled={p.busy}>
            Vazgeç
          </Button>
          <Button mode="contained" loading={p.busy} disabled={p.busy || count === 0 || !!p.block} onPress={p.onConfirm} testID="assign-lot-confirm">
            {p.busy ? 'Atanıyor…' : assignButtonLabel(count)}
          </Button>
        </>
      }
    >
      {p.block ? (
        <Text style={styles.block} testID="assign-lot-block">
          {p.block}
        </Text>
      ) : null}
      <Text style={sheet.label}>Hedef</Text>
      {p.targets.map((t) => (
        <TargetRow key={assignTargetKey(t)} t={t} on={assignTargetKey(t) === assignTargetKey(p.target)} onPress={() => p.onTarget(t)} />
      ))}
      {p.target.kind === 'new' ? (
        <ModalTextInput
          mode="outlined"
          label="Parti notu (opsiyonel)"
          value={p.note}
          onChangeText={p.onNote}
          maxLength={LOT_NOTE_MAX}
          multiline
          placeholder="örn. cuma sabahı kapıdan alınacak"
          style={sheet.input}
        />
      ) : null}
    </ModuleSheet>
  );
}

function TargetRow({ t, on, onPress }: { t: AssignTarget; on: boolean; onPress: () => void }) {
  return (
    <TouchableRipple onPress={onPress} style={[styles.row, on && styles.rowOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <View style={styles.rowInner}>
        <Icon source={on ? 'radiobox-marked' : 'radiobox-blank'} size={22} color={colors.brand} />
        <Text style={[styles.rowText, t.kind !== 'lot' && styles.rowTextSpecial]} numberOfLines={2}>
          {assignTargetLabel(t)}
        </Text>
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, minHeight: 52, justifyContent: 'center' },
  rowOn: { borderColor: colors.brand, backgroundColor: palette.amber[50] },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  rowText: { flex: 1, fontSize: typography.size.base, color: colors.text },
  rowTextSpecial: { fontWeight: '700' },
  block: { fontSize: typography.size.sm, fontWeight: '700', color: colors.dangerText, backgroundColor: colors.dangerContainer, borderRadius: radius.sm, padding: spacing.sm },
});
