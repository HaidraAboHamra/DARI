import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { RateLimiter } from '../../common/rate-limiter';
import { InvitesController } from './invites.controller';
import { InvitesService } from './invites.service';
import { OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { ProviderSignInService } from './provider.service';
import { RecoveryCodes } from './recovery-codes';
import { HttpSmsGateway, LoggingSmsGateway, SmsGateway, WhatsAppCloudGateway } from './sms.gateway';
import { TokenService } from './token.service';

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_SECRET,
        signOptions: { algorithm: 'HS256', issuer: 'dari' },
        verifyOptions: { algorithms: ['HS256'], issuer: 'dari' },
      }),
    }),
  ],
  controllers: [AuthController, InvitesController],
  providers: [
    RateLimiter,
    OtpService,
    TokenService,
    PasswordService,
    RecoveryCodes,
    InvitesService,
    ProviderSignInService,
    {
      provide: SmsGateway,
      inject: [ENV],
      useFactory: (env: Env): SmsGateway => {
        switch (env.SMS_PROVIDER) {
          case 'http':
            return new HttpSmsGateway(env.SMS_HTTP_URL!, env.SMS_HTTP_TOKEN, env.SMS_SENDER, env.WA_GATEWAY_URL ? { url: env.WA_GATEWAY_URL, token: env.WA_GATEWAY_TOKEN ?? '' } : undefined);
          case 'whatsapp':
            return new WhatsAppCloudGateway(env.WHATSAPP_PHONE_NUMBER_ID!, env.WHATSAPP_TOKEN!, env.WHATSAPP_OTP_TEMPLATE);
          default:
            return new LoggingSmsGateway();
        }
      },
    },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [TokenService, RecoveryCodes, RateLimiter],
})
export class AuthModule {}
