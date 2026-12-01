import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityIndicator, Button, Icon, Text, TouchableRipple } from 'react-native-paper';
import Toast from 'react-native-toast-message';
import { useMutation, useQuery } from '@tanstack/react-query';
import ModuleSheet from '../../../components/ModuleSheet';
import { packingService, type PoolSack, type PoolSackTag } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import { colors, radius, spacing, typography } from '../../../theme';
import {
  TAGS_SHEET_HINT,
  buildBulkTagPayload,
  checkboxView,
  dropRemoveIntents,
  nextIntent,
  summarizeBulkTagResult,
  tagIntentText,
  tagTextColor,
  tagTriState,
  tagsSheetTitle,
  type TagIntent,
  type TagTriState,
} from './sackOps';

// =============================================================================
// İz bırak / kaldır — masaüstü `SackTagsBulkMenu` ikizi (tek çuval ⋮ ve seçili çuvallar aynı
// pencere). Kutular ÜÇ DURUMLU (hepsinde / bazısında / hiçbirinde) ve niyet metni yazılır; "Tüm
// izleri kaldır" tek tek kaldırmaları düşürür. Sonuç PARÇALI olabilir (`skipped`) → söylenir.
// Uç: `POST /shipping/sacks/tags/bulk` (tek çuvalda da toplu uç — masaüstü gibi).
// =============================================================================

/** İz niyetlerini toplu uca gönderen mutasyon. */
function useBulkTagsMutation(payload: ReturnType<typeof buildBulkTagPayload>, onDismiss: () => void, onDone: () => void) {
  return useMutation({
    mutationFn: () => packingService.bulkSackTags(payload!),
    onSuccess: (res) => {
      Toast.show({ ...summarizeBulkTagResult(res.data), visibilityTime: 8000 });
      onDismiss();
      onDone();
    },
    onError: (e: Error) => {
      if (isWorkSessionLost(e)) return;
      Toast.show({ type: 'error', text1: 'İz uygulanamadı', text2: e.message });
    },
  });
}

export function SackTagsSheet({ sacks, onDismiss, onDone }: { sacks: Pick<PoolSack, 'id' | 'sackNo' | 'tags'>[] | null; onDismiss: () => void; onDone: () => void }) {
  const [intents, setIntents] = useState<Record<string, TagIntent>>({});
  const [removeAll, setRemoveAll] = useState(false);
  useEffect(() => {
    if (sacks) {
      setIntents({});
      setRemoveAll(false);
    }
  }, [sacks]);
  const tagsQ = useQuery({
    queryKey: ['sack-tags', 'active'],
    queryFn: async () => (await packingService.listSackTags()).data,
    staleTime: 60_000,
    enabled: sacks !== null,
  });
  const list = sacks ?? [];
  const payload = buildBulkTagPayload(
    list.map((s) => s.id),
    intents,
    removeAll,
  );
  const mut = useBulkTagsMutation(payload, onDismiss, onDone);
  const tags = tagsQ.data ?? [];

  return (
    <ModuleSheet
      visible={sacks !== null}
      onDismiss={() => !mut.isPending && onDismiss()}
      size="sm"
      title={tagsSheetTitle(list.length, list.length === 1 ? list[0].sackNo : null)}
      subtitle={TAGS_SHEET_HINT}
      subtitleLines={0}
      footer={
        <>
          <Button onPress={onDismiss} disabled={mut.isPending}>
            Vazgeç
          </Button>
          <Button mode="contained" loading={mut.isPending} disabled={!payload || mut.isPending} onPress={() => mut.mutate()} testID="sack-tags-apply">
            Uygula
          </Button>
        </>
      }
    >
      {tagsQ.isLoading ? <ActivityIndicator style={styles.loading} color={colors.brand} /> : null}
      {tagsQ.error ? <Text style={styles.error}>İzler alınamadı: {(tagsQ.error as Error).message}</Text> : null}
      {!tagsQ.isLoading && !tagsQ.error && tags.length === 0 ? (
        <Text style={styles.muted}>Tanımlı iz yok — panelde Tanımlar › Çuval İzleri ekranından ekleyin.</Text>
      ) : null}
      {tags.map((tag) => {
        const state = tagTriState(list, tag.id);
        return (
          <TagRow
            key={tag.id}
            tag={tag}
            state={state}
            intent={intents[tag.id] ?? 'keep'}
            removeAll={removeAll}
            onPress={() => setIntents((prev) => ({ ...prev, [tag.id]: nextIntent(state, prev[tag.id] ?? 'keep') }))}
          />
        );
      })}
      {tags.length > 0 ? (
        <RemoveAllRow
          removeAll={removeAll}
          onPress={() => {
            setRemoveAll((v) => !v);
            setIntents((prev) => dropRemoveIntents(prev));
          }}
        />
      ) : null}
    </ModuleSheet>
  );
}

/** Üç durumlu iz kutusu satırı. */
function TagRow(props: { tag: PoolSackTag; state: TagTriState; intent: TagIntent; removeAll: boolean; onPress: () => void }) {
  const { tag, state, intent, removeAll, onPress } = props;
  const view = checkboxView(state, intent);
  const icon = view.checked ? 'checkbox-marked' : view.indeterminate ? 'minus-box' : 'checkbox-blank-outline';
  return (
    <TouchableRipple
      disabled={removeAll}
      onPress={onPress}
      style={[styles.row, removeAll && styles.rowOff]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: view.indeterminate ? 'mixed' : view.checked, disabled: removeAll }}
      accessibilityLabel={`${tag.name} ${tagIntentText(state, intent)}`}
      testID={`sack-tag-${tag.id}`}
    >
      <View style={styles.rowInner}>
        <Icon source={icon} size={24} color={view.changed ? colors.brand : colors.textSecondary} />
        <View style={[styles.chip, { backgroundColor: tag.hex }]}>
          <Text style={[styles.chipText, { color: tagTextColor(tag.hex) }]} numberOfLines={1}>
            {tag.name}
          </Text>
        </View>
        <Text style={[styles.intent, view.changed && styles.intentChanged]}>{tagIntentText(state, intent)}</Text>
      </View>
    </TouchableRipple>
  );
}

/** "Tüm izleri kaldır" anahtarı. */
function RemoveAllRow({ removeAll, onPress }: { removeAll: boolean; onPress: () => void }) {
  return (
    <TouchableRipple
      onPress={onPress}
      style={[styles.row, removeAll && styles.removeAllOn]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: removeAll }}
      testID="sack-tags-remove-all"
    >
      <View style={styles.rowInner}>
        <Icon source="trash-can-outline" size={22} color={removeAll ? colors.danger : colors.textSecondary} />
        <Text style={[styles.removeAllText, removeAll && { color: colors.danger }]}>Tüm izleri kaldır</Text>
        {removeAll ? <Icon source="check" size={20} color={colors.danger} /> : null}
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  loading: { marginVertical: spacing.lg },
  error: { fontSize: typography.size.sm, color: colors.danger },
  muted: { fontSize: typography.size.sm, color: colors.textMuted },
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, minHeight: 52, justifyContent: 'center' },
  rowOff: { opacity: 0.4 },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md },
  chip: { flexShrink: 1, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  chipText: { fontSize: typography.size.sm, fontWeight: '700' },
  intent: { marginLeft: 'auto', fontSize: typography.size.xs, color: colors.textSecondary },
  intentChanged: { color: colors.brand, fontWeight: '700' },
  removeAllOn: { borderColor: colors.danger },
  removeAllText: { flex: 1, fontSize: typography.size.base, fontWeight: '600', color: colors.text },
});
