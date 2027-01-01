import * as Notifications from 'expo-notifications';
import { Platform, Vibration } from 'react-native';
import { hasPush } from './push';

const CHANNEL = 'offers';
const PATTERN = [0, 600, 250, 600, 250, 600];

/** An offer waits half a minute and the phone may be on the handlebar: it shakes, and sounds like a message. */
export async function ring(title: string, body: string, href: string): Promise<void> {
  if (Platform.OS === 'web') return;
  Vibration.vibrate(PATTERN);
  // With push on, the server's own message makes the sound.
  if (await hasPush()) return;
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'عروض التوصيل والمشاوير', importance: Notifications.AndroidImportance.MAX, vibrationPattern: PATTERN });
  await Notifications.scheduleNotificationAsync({ content: { title, body, sound: 'default', data: { href } }, trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null });
}

/** Asked when a shift starts, so offers can be heard. */
export const allowRinging = async (): Promise<void> => void (Platform.OS !== 'web' && (await Notifications.requestPermissionsAsync().catch(() => undefined)));
