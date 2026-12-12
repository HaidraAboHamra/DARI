import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  MERCHANT_SERVICES,
  type MerchantService,
  type ServiceSwitchInput,
  serviceSwitchSchema,
  type ActivateAddonInput,
  activateAddonSchema,
  type ApproveSubscriptionRequestInput,
  approveSubscriptionRequestSchema,
  type BillingPayment,
  type BusinessBilling,
  type CreateSubscriptionRequestInput,
  createSubscriptionRequestSchema,
  type DeclineSubscriptionRequestInput,
  declineSubscriptionRequestSchema,
  type SubscriptionRequest,
  subscriptionRequestQuerySchema,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { BillingService } from './billing.service';

/** The merchant side: «باقتي والخدمات». */
@Controller({ path: 'merchant/businesses/:id/billing', version: '1' })
export class MerchantBillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<BusinessBilling> {
    return this.billing.billingForMember(user, id);
  }

  @Post('requests')
  request(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(createSubscriptionRequestSchema)) body: CreateSubscriptionRequestInput): Promise<SubscriptionRequest> {
    return this.billing.request(user, id, body);
  }

  @Delete('requests/:requestId')
  @HttpCode(204)
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('requestId', ParseUUIDPipe) requestId: string): Promise<void> {
    return this.billing.cancel(user, id, requestId);
  }
}

/** The staff side: requests queue and direct activation. */
@Controller({ path: 'admin', version: '1' })
export class AdminBillingController {
  constructor(private readonly billing: BillingService) {}

  @RequirePermission('subscriptions.view')
  @Get('subscription-requests')
  requests(@Query(zod(subscriptionRequestQuerySchema)) q: z.infer<typeof subscriptionRequestQuerySchema>): Promise<SubscriptionRequest[]> {
    return this.billing.requests({ status: q.status });
  }

  @RequirePermission('subscriptions.manage')
  @Post('subscription-requests/:requestId/approve')
  approve(@CurrentUser() staff: AuthUser, @Param('requestId', ParseUUIDPipe) id: string, @Body(zod(approveSubscriptionRequestSchema)) body: ApproveSubscriptionRequestInput): Promise<SubscriptionRequest> {
    return this.billing.approve(staff, id, body);
  }

  @RequirePermission('subscriptions.manage')
  @Post('subscription-requests/:requestId/decline')
  decline(@CurrentUser() staff: AuthUser, @Param('requestId', ParseUUIDPipe) id: string, @Body(zod(declineSubscriptionRequestSchema)) body: DeclineSubscriptionRequestInput): Promise<SubscriptionRequest> {
    return this.billing.decline(staff, id, body.note);
  }

  @RequirePermission('subscriptions.view')
  @Get('businesses/:id/billing')
  businessBilling(@Param('id', ParseUUIDPipe) id: string): Promise<BusinessBilling> {
    return this.billing.billing(id);
  }

  @RequirePermission('subscriptions.manage')
  @Post('businesses/:id/addons')
  activateAddon(@CurrentUser() staff: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(activateAddonSchema)) body: ActivateAddonInput) {
    return this.billing.activateAddon(staff, id, body);
  }

  @RequirePermission('subscriptions.manage')
  @Put('businesses/:id/services/:service')
  switchService(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('service', zod(z.enum(MERCHANT_SERVICES))) service: MerchantService,
    @Body(zod(serviceSwitchSchema)) body: ServiceSwitchInput,
  ) {
    return this.billing.switchService(staff, id, service, body);
  }

  @RequirePermission('subscriptions.view')
  @Get('businesses/:id/payments')
  payments(@Param('id', ParseUUIDPipe) id: string): Promise<BillingPayment[]> {
    return this.billing.payments(id);
  }
}
