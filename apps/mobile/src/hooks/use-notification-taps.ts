import { notificationHref } from '@dari/contracts';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { screenFor } from '@/lib/links';

/** A pressed notification opens what it speaks about, also when it is what started the app. */
export function useNotificationTaps(ready: boolean): void {
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return;
    const open = (pressed: Notifications.NotificationResponse | null) => {
      const to = screenFor(notificationHref(pressed?.notification.request.content.data));
      if (to) router.push(to as never);
    };
    void Notifications.getLastNotificationResponseAsync()
      .then(async (pressed) => {
        open(pressed);
        // Told once: the next start of the app must not open it again.
        if (pressed) await Notifications.clearLastNotificationResponseAsync();
      })
      .catch(() => undefined);
    const later = Notifications.addNotificationResponseReceivedListener(open);
    return () => later.remove();
  }, [ready]);
}
