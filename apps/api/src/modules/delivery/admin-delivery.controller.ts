import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type AdminCourier,
  type AdminDeliveriesQuery,
  adminDeliveriesQuerySchema,
  type AdminDelivery,
  type CourierSettleInput,
  courierSettleSchema,
  couriersQuerySchema,
  type CourierUpdateInput,
  courierUpdateSchema,
  type DeliveryAssignInput,
  deliveryAssignSchema,
  type DeliveryResolveInput,
  deliveryResolveSchema,
  type DeliverySettings,
  deliverySettingsSchema,
  type Page,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { CouriersService } from './couriers.service';
import { DeliveryService } from './delivery.service';
import { DispatchService } from './dispatch.service';

const id = new ParseUUIDPipe();
const reasonSchema = z.object({ reason: z.string().trim().min(3, 'اكتب السبب').max(200) });

/** The operations desk: who delivers, what is on the road, and what went wrong. */
@Controller({ path: 'admin', version: '1' })
export class AdminDeliveryController {
  constructor(
    private readonly couriers: CouriersService,
    private readonly delivery: DeliveryService,
    private readonly dispatch: DispatchService,
  ) {}

  @RequirePermission('orders.view')
  @Get('couriers')
  list(@Query(zod(couriersQuerySchema)) q: z.infer<typeof couriersQuerySchema>): Promise<AdminCourier[]> {
    return this.couriers.list(q.status);
  }

  @RequirePermission('orders.manage')
  @Patch('couriers/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', id) userId: string, @Body(zod(courierUpdateSchema)) body: CourierUpdateInput): Promise<AdminCourier> {
    return this.couriers.update(user, userId, body);
  }

  @RequirePermission('wallet.manage')
  @Post('couriers/:id/settle')
  @HttpCode(200)
  settle(@CurrentUser() user: AuthUser, @Param('id', id) userId: string, @Body(zod(courierSettleSchema)) body: CourierSettleInput): Promise<AdminCourier> {
    return this.couriers.settle(user, userId, body);
  }

  @RequirePermission('orders.view')
  @Get('deliveries')
  deliveries(@Query(zod(adminDeliveriesQuerySchema)) q: AdminDeliveriesQuery): Promise<Page<AdminDelivery>> {
    return this.delivery.adminList(q);
  }

  @RequirePermission('orders.manage')
  @Post('deliveries/:id/assign')
  @HttpCode(200)
  assign(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(deliveryAssignSchema)) body: DeliveryAssignInput): Promise<AdminDelivery> {
    return this.delivery.assign(user, taskId, body.courierId);
  }

  @RequirePermission('orders.manage')
  @Post('deliveries/:id/resolve')
  @HttpCode(200)
  resolve(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(deliveryResolveSchema)) body: DeliveryResolveInput): Promise<AdminDelivery> {
    return this.delivery.resolve(user, taskId, body);
  }

  @RequirePermission('orders.manage')
  @Post('deliveries/:id/deliver')
  @HttpCode(200)
  deliver(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string): Promise<AdminDelivery> {
    return this.delivery.deliverByStaff(user, taskId);
  }

  @RequirePermission('orders.manage')
  @Post('deliveries/:id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(reasonSchema)) body: z.infer<typeof reasonSchema>): Promise<AdminDelivery> {
    return this.delivery.cancelByStaff(user, taskId, body.reason);
  }

  @RequirePermission('orders.view')
  @Get('delivery-settings')
  settings(): Promise<DeliverySettings> {
    return this.dispatch.settings();
  }

  @RequirePermission('settings.manage')
  @Put('delivery-settings')
  saveSettings(@CurrentUser() user: AuthUser, @Body(zod(deliverySettingsSchema)) body: DeliverySettings): Promise<DeliverySettings> {
    return this.dispatch.saveSettings(user, body);
  }
}
