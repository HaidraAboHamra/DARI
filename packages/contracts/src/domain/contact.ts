import { z } from 'zod';
import { phoneSchema } from '../schemas/common';

/** How people reach Dari itself: shown to whoever cannot sign in, and on the tracking page. */
export interface ContactSettings {
  supportPhone: string | null;
}
export const CONTACT_SETTINGS_KEY = 'contact';
export const DEFAULT_CONTACT_SETTINGS: ContactSettings = { supportPhone: null };
export const contactSettingsSchema = z.object({ supportPhone: phoneSchema.nullable() });
