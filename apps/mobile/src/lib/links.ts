import { Linking } from 'react-native';
import { webBase } from './web-base';

/** Screens that answer to the same address as on the website. */
const SHARED = /^\/(b|courier|deliveries|delivery|drive|events|go|jobs|news|orders|property|rewards|rides|addresses|security|services|tickets|bookings|wallet)(\/|\?|$)/;

/** The app's screen for an address written for the website, or null when only the website has it. */
export function screenFor(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  const path = href.replace(/^\/account\//, '/');
  return SHARED.test(path) ? path : null;
}

export const call = (phone: string): void => void Linking.openURL(`tel:${phone}`);
/** Directions in the phone's own map app. */
export const routeTo = (p: { lat: number; lng: number }): void => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`);
/** The public page of a delivery, for whoever is waiting for it. */
export const trackUrl = (token: string): string => `${webBase()}/track/${token}`;
/** A ride as its rider shares it with family. */
export const rideUrl = (token: string): string => `${webBase()}/ride/${token}`;
