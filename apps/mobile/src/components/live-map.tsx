import { RIDE_PLAN, type RidePlanView } from '@dari/contracts';
import { createElement } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { webBase } from '@/lib/web-base';
import { colors } from '@/theme';

const PAGE = { ride: ['ride-map', 'خريطة الرحلة'], delivery: ['track', 'خريطة التوصيلة'] } as const;

/** Where the car or the courier is now, on the map the Dari website serves for this link. */
export function LiveMap({ of, token }: { of: keyof typeof PAGE; token: string }) {
  const [page, title] = PAGE[of];
  return <MapPage title={title} path={`${page}?token=${encodeURIComponent(token)}`} />;
}

/** A trip before it is ordered: both places, and the cars around. */
export const PlanMap = (plan: RidePlanView) => <MapPage title="المشوار على الخريطة" path={`ride-plan${RIDE_PLAN.write(plan)}`} />;

function MapPage({ title, path }: { title: string; path: string }) {
  const uri = `${webBase()}/embed/${path}`;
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
