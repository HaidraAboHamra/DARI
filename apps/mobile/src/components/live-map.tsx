import { createElement } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { webBase } from '@/lib/web-base';
import { colors } from '@/theme';

const PAGE = { ride: ['ride-map', 'خريطة الرحلة'], delivery: ['track', 'خريطة التوصيلة'] } as const;

/** Where the car or the courier is now, on the map the Dari website serves for this link. */
export function LiveMap({ of, token }: { of: keyof typeof PAGE; token: string }) {
  const [page, title] = PAGE[of];
  const uri = `${webBase()}/embed/${page}?token=${encodeURIComponent(token)}`;
  if (Platform.OS === 'web') {
    return createElement('iframe', { src: uri, title, style: { border: 0, width: '100%', height: '100%' } });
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
