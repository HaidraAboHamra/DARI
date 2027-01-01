import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import {
  type AccountSecurity,
  type AuthTokens,
  type CompleteProviderInput,
  completeProviderSchema,
  CONTACT_SETTINGS_KEY,
  DEFAULT_CONTACT_SETTINGS,
  type FinishProviderInput,
  finishProviderSchema,
  type HandoffInput,
  handoffSchema,
  type LoginMethods,
  type PasswordLoginInput,
  passwordLoginSchema,
  type ProviderResult,
  type RecoverPasswordInput,
  recoverPasswordSchema,
  type RefreshTokenInput,
  refreshTokenSchema,
  type RegisterInput,
  registerSchema,
  type RequestOtpInput,
  requestOtpSchema,
  type SetPasswordInput,
  setPasswordSchema,
  type SignInProvider,
  signInProviderSchema,
  type StartProviderInput,
  startProviderSchema,
  type VerifyOtpInput,
  verifyOtpSchema,
} from '@dari/contracts';
import { asc, eq } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { Client, type ClientMeta, CurrentUser, OptionalUser, Public } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { userIdentities, userPasswords } from '../../infrastructure/database/schema';
import { SettingsService } from '../platform/settings.service';
import { UsersService } from '../users/users.service';
import { OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { ProviderSignInService } from './provider.service';
import { TokenService } from './token.service';

@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly providers: ProviderSignInService,
    private readonly settings: SettingsService,
  ) {}

  /** What works right now: the login screens show only these. */
  @Public()
  @Get('methods')
  async methods(): Promise<LoginMethods> {
    const [code, contact] = await Promise.all([this.otp.channel(), this.settings.get(CONTACT_SETTINGS_KEY, DEFAULT_CONTACT_SETTINGS)]);
    return { password: true, code, telegram: this.providers.enabled('telegram'), google: this.providers.enabled('google'), supportPhone: contact.supportPhone };
  }

  // ── phone + password ──
  @Public()
  @Post('password/register')
  register(@Body(zod(registerSchema)) body: RegisterInput, @Client() client: ClientMeta): Promise<AuthTokens> {
    return this.passwords.register(body, client);
  }

  @Public()
  @Post('password/login')
  @HttpCode(200)
  login(@Body(zod(passwordLoginSchema)) body: PasswordLoginInput, @Client() client: ClientMeta): Promise<AuthTokens> {
    return this.passwords.login(body, client);
  }

  @Public()
  @Post('password/recover')
  @HttpCode(200)
  recover(@Body(zod(recoverPasswordSchema)) body: RecoverPasswordInput, @Client() client: ClientMeta): Promise<AuthTokens> {
    return this.passwords.recover(body, client);
  }

  @Put('password')
  @HttpCode(204)
  async setPassword(@CurrentUser() user: AuthUser, @Body(zod(setPasswordSchema)) body: SetPasswordInput): Promise<void> {
    await this.passwords.set(user, body);
  }

  @Get('security')
  async security(@CurrentUser() user: AuthUser): Promise<AccountSecurity> {
    const [me, [password], identities] = await Promise.all([
      this.users.findById(user.id),
      this.db.select({ id: userPasswords.userId }).from(userPasswords).where(eq(userPasswords.userId, user.id)),
      this.db.select().from(userIdentities).where(eq(userIdentities.userId, user.id)).orderBy(asc(userIdentities.id)),
    ]);
    return {
      phoneVerified: me.phoneVerifiedAt !== null,
      hasPassword: !!password,
      identities: identities.map((i) => ({ provider: i.provider, label: i.label, linkedAt: i.createdAt.toISOString() })),
    };
  }

  // ── one-time code ──
  @Public()
  @Post('otp/request')
  @HttpCode(202)
  requestOtp(@Body(zod(requestOtpSchema)) body: RequestOtpInput, @Client() client: ClientMeta) {
    return this.otp.request(body.phone, client.ip);
  }

  /** Signs in; for someone already signed in with this number it only confirms the number. */
  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  async verifyOtp(@Body(zod(verifyOtpSchema)) body: VerifyOtpInput, @Client() client: ClientMeta, @OptionalUser() caller: AuthUser | null): Promise<AuthTokens> {
    await this.otp.verify(body.phone, body.code);
    const user = (caller && (await this.users.confirmOwnPhone(caller.id, body.phone))) ?? (await this.users.claimVerified(body.phone));
    return this.tokens.issue(user, { deviceName: body.deviceName ?? client.userAgent ?? undefined, ip: client.ip });
  }

  // ── Telegram / Google ──
  @Public()
  @Post('provider/handoff')
  @HttpCode(200)
  handoff(@Body(zod(handoffSchema)) body: HandoffInput, @Client() client: ClientMeta): Promise<ProviderResult> {
    return this.providers.handoff(body, client);
  }

  @Public()
  @Post('provider/complete')
  @HttpCode(200)
  complete(@Body(zod(completeProviderSchema)) body: CompleteProviderInput, @Client() client: ClientMeta): Promise<AuthTokens> {
    return this.providers.complete(body, client);
  }

  @Public()
  @Post('provider/:provider/start')
  @HttpCode(200)
  start(@Param('provider', zod(signInProviderSchema)) provider: SignInProvider, @Body(zod(startProviderSchema)) body: StartProviderInput, @OptionalUser() user: AuthUser | null) {
    return this.providers.start(provider, body, user);
  }

  @Public()
  @Post('provider/:provider/finish')
  @HttpCode(200)
  finish(@Param('provider', zod(signInProviderSchema)) provider: SignInProvider, @Body(zod(finishProviderSchema)) body: FinishProviderInput, @Client() client: ClientMeta): Promise<ProviderResult> {
    return this.providers.finish(provider, body, client);
  }

  @Delete('provider/:provider')
  @HttpCode(204)
  async unlink(@CurrentUser() user: AuthUser, @Param('provider', zod(signInProviderSchema)) provider: SignInProvider): Promise<void> {
    await this.providers.unlink(user.id, provider);
  }

  // ── sessions ──
  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body(zod(refreshTokenSchema)) body: RefreshTokenInput, @Client() client: ClientMeta): Promise<AuthTokens> {
    return this.tokens.rotate(body.refreshToken, { ip: client.ip });
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: AuthUser): Promise<void> {
    await this.tokens.revoke(user.sessionId, user.id);
  }
}
