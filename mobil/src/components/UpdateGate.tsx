// =============================================================================
// TeksERP Mobil — zorunlu sürüm kilidi örtüsü
// =============================================================================
// Güncellemenin TEK yolu Google Play'dir. Durumun sahibi `update/UpdateProvider`:
//  · Sunucu politikası (`/api/client-policy/mobil`) bu sürümü eski sayıyor VE Play'in
//    zorunlu (tam ekran) akışı açılabiliyor VE kuyruk boşsa → bu örtü (kilit).
//  · Kilit koşulu yoksa uyarı her ekranın üstündeki şerittir (`update/UpdateFrame`),
//    ana menüde ayrıca büyük kart (`update/UpdateHeroSlot`).
// Play dışı kurulumda Play yolu susar; politika şeridi yine görünür.
// =============================================================================

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from 'react-native-paper';

import { useUpdateUi } from './update/updateUiContext';
import { colors } from '../theme/tokens';

export default function UpdateGate() {
  const ui = useUpdateUi();
  if (!ui.locked) return null;
  return (
    <View style={styles.ortu} pointerEvents="auto">
      <Text style={styles.baslik}>Güncelleme gerekli</Text>
      <Text style={styles.alt}>
        Sunucu daha yeni bir uygulama sürümü bekliyor. Google Play’den güncelleyin.
      </Text>
      <Button mode="contained" buttonColor={colors.brand} style={styles.dugme} onPress={ui.updateMandatory}>
        Güncelle
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  ortu: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(24,29,49,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    zIndex: 9999,
    elevation: 9999,
  },
  baslik: { color: '#fff', fontSize: 20, fontWeight: '700' },
  alt: { color: '#c7cbe0', fontSize: 15, textAlign: 'center', paddingHorizontal: 32 },
  dugme: { marginTop: 20, borderRadius: 10, minWidth: 200 },
});
