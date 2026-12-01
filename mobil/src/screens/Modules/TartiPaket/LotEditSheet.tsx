import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation } from '@tanstack/react-query';
import ModuleSheet, { sheet } from '../../../components/ModuleSheet';
import ModalTextInput from '../../../components/ModalTextInput';
import { packingService, type PackingGroupSummary } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { colors, spacing, typography } from '../../../theme';
import {
  LOT_EDIT_DESCRIPTION,
  LOT_NAME_MAX,
  LOT_NOTE_MAX,
  buildLotUpdateBody,
  lotEditDirty,
  lotRenameWarning,
} from './lotManage';

// =============================================================================
// Parti ⋮ → "Adı / notu düzenle" (masaüstü `PackingGroupEditDialog`, lot=true ikizi).
// Ad yalnız dolu ve değişmişse gider; not her zaman (boş = temizle). Ön-dolu alanlar
// modalda `ModalTextInput` (portal gecikmesi imleci çökertir — mobil/CLAUDE.md).
// =============================================================================

type EditLot = Pick<PackingGroupSummary, 'id' | 'name' | 'note' | 'seq'>;

export default function LotEditSheet({ lot, onDismiss, onSaved }: { lot: EditLot | null; onDismiss: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  // Her AÇILIŞTA o partinin güncel değerleriyle başlar.
  useEffect(() => {
    setName(lot?.name ?? '');
    setNote(lot?.note ?? '');
  }, [lot?.id, lot?.name, lot?.note]);

  const mut = useMutation({
    mutationFn: () => packingService.updatePackingGroup(lot!.id, buildLotUpdateBody(lot!, name, note)),
    onSuccess: (res) => {
      Toast.show({ type: 'success', text1: `"${res.data.name}" güncellendi.` });
      onDismiss();
      onSaved();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'Parti güncellenemedi', text2: e.message });
    },
  });

  const warning = lot ? lotRenameWarning(lot, name) : null;
  const dirty = !!lot && lotEditDirty(lot, name, note);

  return (
    <ModuleSheet
      visible={lot !== null}
      onDismiss={() => !mut.isPending && onDismiss()}
      size="sm"
      title="Sevk partisini düzenle"
      subtitle={LOT_EDIT_DESCRIPTION}
      subtitleLines={0}
      footer={
        <>
          <Button onPress={onDismiss} disabled={mut.isPending}>
            Vazgeç
          </Button>
          <Button mode="contained" loading={mut.isPending} disabled={mut.isPending || !dirty} onPress={() => mut.mutate()} testID="lot-edit-save">
            {mut.isPending ? 'Kaydediliyor…' : 'Kaydet'}
          </Button>
        </>
      }
    >
      <ModalTextInput mode="outlined" label="Ad" value={name} onChangeText={setName} maxLength={LOT_NAME_MAX} style={sheet.input} testID="lot-edit-name" />
      {warning ? <Text style={styles.warn}>{warning}</Text> : null}
      <ModalTextInput
        mode="outlined"
        label="Not"
        value={note}
        onChangeText={setNote}
        maxLength={LOT_NOTE_MAX}
        multiline
        numberOfLines={3}
        placeholder="örn. cuma sabahı kapıdan alınacak"
        style={[sheet.input, styles.note]}
        testID="lot-edit-note"
      />
      <Text style={styles.counter}>
        {note.trim().length} / {LOT_NOTE_MAX}
      </Text>
    </ModuleSheet>
  );
}

const styles = StyleSheet.create({
  warn: { fontSize: typography.size.xs, color: colors.textSecondary, marginTop: -spacing.xs },
  note: { minHeight: 88 },
  counter: { alignSelf: 'flex-end', fontSize: typography.size.xs, color: colors.textSecondary },
});
