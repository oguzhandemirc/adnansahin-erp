// Her ekranın çerçevesi: varsa güncelleme şeridi EN ÜSTTE akışta durur, uygulamanın geri kalanı
// onun altına itilir. Şerit durum çubuğu payını kendisi aldığı için alttaki ağaca üst güvenli
// alan 0 verilir (`useSafeAreaInsets` kullanan başlıklar çift boşluk bırakmaz; yerel
// `SafeAreaView` konumunu kendisi ölçtüğü için zaten 0 bulur). Ağaç yapısı şerit gelip
// giderken DEĞİŞMEZ — gezinme durumu yeniden kurulmaz.
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import UpdateStrip from './UpdateStrip';
import { useUpdateUi, type UpdateUi } from './updateUiContext';
import { installedFromPlay } from '../../services/playUpdate';
import { bekleyenYazimSayisi } from '../../offline/pendingStationWrites';
import { bannerView } from '../../services/playUpdateBanner';

interface StripContent {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  tone: 'play' | 'politika';
}

/** Sürüm eski (politika) → bugünkü metin; değilse Play uyarısı; kilitliyken şerit yok (örtü var). */
export function stripContent(ui: UpdateUi, pendingWrites: number, fromPlay: boolean): StripContent | null {
  if (ui.locked) return null;
  const v = bannerView(ui.banner);
  const action = v?.action ?? null;
  const act = action ? { actionLabel: v?.stripLabel, onAction: () => ui.onAction(action) } : {};
  if (ui.policyOld && ui.previewStep === null) {
    const text =
      pendingWrites > 0
        ? `Sürümünüz eski · ${pendingWrites} kayıt gönderilince güncellenecek`
        : fromPlay
          ? 'Sürümünüz eski · boşta olduğunuz ilk anda güncellenecek'
          : 'Sürümünüz eski · Google Play’den güncelleyin';
    return { text, tone: 'politika', ...act };
  }
  return v ? { text: v.strip, tone: 'play', ...act } : null;
}

export default function UpdateFrame({ children }: { children: React.ReactNode }) {
  const ui = useUpdateUi();
  const insets = useSafeAreaInsets();
  const content = stripContent(ui, bekleyenYazimSayisi(), installedFromPlay());
  const shown = content !== null;
  const inner = useMemo(
    () => (shown ? { ...insets, top: 0 } : insets),
    [shown, insets],
  );
  return (
    <View style={styles.root}>
      {content ? (
        <UpdateStrip
          text={content.text}
          actionLabel={content.actionLabel}
          onAction={content.onAction}
          tone={content.tone}
          insets={{ top: insets.top, left: insets.left, right: insets.right }}
        />
      ) : null}
      <SafeAreaInsetsContext.Provider value={inner}>
        <View style={styles.root}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
