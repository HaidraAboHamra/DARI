import { createElement } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from '@/theme';
import { webBase } from './city-map-view';

/** The live trip map (pickup, destination, the driver's car), served by the Dari website. */
export function RideMapView({ token }: { token: string }) {
  const uri = `${webBase()}/embed/ride-map?token=${encodeURIComponent(token)}`;
  if (Platform.OS === 'web') {
    return createElement('iframe', { src: uri, title: 'خريطة الرحلة', style: { border: 0, width: '100%', height: '100%' } });
  }
  return (
    <WebView
      source={{ uri }}
      startInLoadingState
      renderLoading={() => (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ivory }}>
          <ActivityIndicator color={colors.gold} size="large" />
        </View>
      )}
      javaScriptEnabled
      domStorageEnabled
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      style={{ flex: 1, backgroundColor: colors.ivory }}
    />
  );
}
