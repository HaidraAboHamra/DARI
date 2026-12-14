import { Controller, Get, HttpCode, Inject, Module, Post, ServiceUnavailableException } from '@nestjs/common';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { RequirePermission } from '../../common/auth/decorators';

/** What the admin panel shows on «ربط واتساب». `configured: false` when no gateway is installed. */
export interface WhatsAppLinkStatus {
  configured: boolean;
  state?: 'starting' | 'qr' | 'authenticated' | 'ready' | 'disconnected' | 'auth_failure' | 'error';
  /** QR image (data: URL) while waiting for a scan. */
  qr?: string | null;
  /** Linked account number (digits, international) once ready. */
  phone?: string | null;
  error?: string | null;
}

/**
 * Admin bridge to the WhatsApp gateway (deploy/wa-gateway) that sends login codes from the
 * owner's own WhatsApp account. The gateway is never exposed directly to the browser.
 */
@Controller({ version: '1' })
export class WhatsAppLinkController {
  constructor(@Inject(ENV) private readonly env: Env) {}

  @RequirePermission('settings.manage')
  @Get('admin/whatsapp')
  async status(): Promise<WhatsAppLinkStatus> {
    if (!this.env.WA_GATEWAY_URL) return { configured: false };
    const s = await this.call<Omit<WhatsAppLinkStatus, 'configured'>>('GET', '/status');
    return { configured: true, state: s.state, qr: s.qr ?? null, phone: s.phone ?? null, error: s.error ?? null };
  }

  @RequirePermission('settings.manage')
  @Post('admin/whatsapp/logout')
  @HttpCode(200)
  async logout(): Promise<{ ok: true }> {
    if (!this.env.WA_GATEWAY_URL) throw new ServiceUnavailableException('WhatsApp gateway is not configured');
    await this.call('POST', '/logout');
    return { ok: true };
  }

  private async call<T>(method: 'GET' | 'POST', path: string): Promise<T> {
    try {
      const res = await fetch(`${this.env.WA_GATEWAY_URL!.replace(/\/$/, '')}${path}`, {
        method,
        headers: { authorization: `Bearer ${this.env.WA_GATEWAY_TOKEN ?? ''}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`gateway responded ${res.status}`);
      return (await res.json()) as T;
    } catch {
      throw new ServiceUnavailableException('WhatsApp gateway is unreachable');
    }
  }
}

@Module({ controllers: [WhatsAppLinkController] })
export class WhatsAppLinkModule {}
