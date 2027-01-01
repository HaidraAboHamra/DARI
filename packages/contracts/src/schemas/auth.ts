import { z } from 'zod';
import { SIGN_IN_PROVIDERS } from '../enums';
import { phoneSchema } from './common';

export const requestOtpSchema = z.object({ phone: phoneSchema });
export type RequestOtpInput = z.infer<typeof requestOtpSchema>;

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/, 'الرمز يجب أن يكون 6 أرقام'),
  deviceName: z.string().trim().max(100).optional(),
});
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

export const refreshTokenSchema = z.object({ refreshToken: z.string().min(20).max(500) });
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const PASSWORD_MIN = 8;
const TRIVIAL = /^(.)\1+$|^(?:0?123456789?0?|87654321|password|qwertyui|12341234|11223344)$/i;
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `كلمة السر ${PASSWORD_MIN} أحرف أو أرقام على الأقل`)
  .max(128, 'كلمة السر طويلة جداً')
  .refine((p) => !TRIVIAL.test(p), 'كلمة السر سهلة التخمين، اختر غيرها');

/** A password must not be the phone number itself (the first thing anyone tries). */
export const passwordIsPhone = (password: string, phone: string): boolean => {
  const digits = password.replace(/\D/g, '');
  return digits.length === password.length && digits.length >= 8 && phone.endsWith(digits.replace(/^0+/, '').slice(-9));
};

const deviceName = z.string().trim().max(100).optional();

export const registerSchema = z
  .object({ phone: phoneSchema, password: passwordSchema, name: z.string().trim().min(2, 'اكتب اسمك').max(80), deviceName })
  .refine((v) => !passwordIsPhone(v.password, v.phone), { path: ['password'], message: 'لا تجعل رقم هاتفك كلمة السر' });
export type RegisterInput = z.infer<typeof registerSchema>;

/** What someone invited by link chooses for themselves; their name and rights come from the invitation. */
export const acceptInviteSchema = z
  .object({ phone: phoneSchema, password: passwordSchema, deviceName })
  .refine((v) => !passwordIsPhone(v.password, v.phone), { path: ['password'], message: 'لا تجعل رقم هاتفك كلمة السر' });
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

export const passwordLoginSchema = z.object({ phone: phoneSchema, password: z.string().min(1).max(128), deviceName });
export type PasswordLoginInput = z.infer<typeof passwordLoginSchema>;

export const setPasswordSchema = z.object({ current: z.string().max(128).optional(), password: passwordSchema });
export type SetPasswordInput = z.infer<typeof setPasswordSchema>;

/** A one-time code from Dari support (or the server's own tool) plus the new password. */
export const recoverPasswordSchema = z.object({
  phone: phoneSchema,
  code: z.string().trim().transform((c) => c.replace(/[\s-]/g, '').toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]{8}$/, 'الرمز 8 أحرف وأرقام')),
  password: passwordSchema,
  deviceName,
});
export type RecoverPasswordInput = z.infer<typeof recoverPasswordSchema>;

export const signInProviderSchema = z.enum(SIGN_IN_PROVIDERS);
export const startProviderSchema = z.object({
  client: z.enum(['web', 'app']).default('web'),
  next: z.string().max(300).optional(),
  /** Attach to the signed-in account instead of signing in. */
  link: z.boolean().default(false),
});
export type StartProviderInput = z.infer<typeof startProviderSchema>;
export const finishProviderSchema = z.object({ code: z.string().min(1).max(4000), state: z.string().min(20).max(200), deviceName });
export type FinishProviderInput = z.infer<typeof finishProviderSchema>;
export const handoffSchema = z.object({ code: z.string().min(20).max(200), secret: z.string().min(20).max(200) });
export type HandoffInput = z.infer<typeof handoffSchema>;
export const completeProviderSchema = z.object({ ticket: z.string().min(20).max(200), phone: phoneSchema, name: z.string().trim().min(2).max(80).optional(), deviceName });
export type CompleteProviderInput = z.infer<typeof completeProviderSchema>;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  citySlug: z.string().trim().max(60).optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/** Account deletion must be typed out on purpose: it cannot be undone. */
export const ACCOUNT_DELETE_PHRASE = 'احذف حسابي';
export const deleteAccountSchema = z.object({
  confirm: z.literal(ACCOUNT_DELETE_PHRASE, { message: `اكتب «${ACCOUNT_DELETE_PHRASE}» للتأكيد` }),
});
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
