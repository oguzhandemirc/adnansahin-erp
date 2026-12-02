// Ana menü (Bölüm Seçimi) karoların üstündeki yer: güncelleme varsa büyük kart, yoksa hiçbir şey.
// Ayrı bileşen: güncelleme durumu değişince yalnız bu yer yeniden çizilir, karo ızgarası değil.
import React from 'react';
import { StyleSheet, View } from 'react-native';

import UpdateHeroCard from './UpdateHeroCard';
import { useUpdateUi } from './updateUiContext';
import { bannerView } from '../../services/playUpdateBanner';

export default function UpdateHeroSlot({ compact, inset }: { compact: boolean; inset: number }) {
  const ui = useUpdateUi();
  const view = ui.locked ? null : bannerView(ui.banner);
  if (!view) return null;
  const action = view.action;
  return (
    <View style={[styles.slot, { paddingHorizontal: inset, paddingTop: inset }]}>
      <UpdateHeroCard view={view} compact={compact} onAction={action ? () => ui.onAction(action) : undefined} />
    </View>
  );
}

const styles = StyleSheet.create({ slot: { width: '100%' } });
