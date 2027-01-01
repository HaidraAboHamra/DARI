import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  type CourierApplyInput,
  courierApplySchema,
  type CourierHome,
  courierOnlineSchema,
  type CourierPingInput,
  courierPingSchema,
  type CourierStepInput,
  courierStepSchema,
  deliveryReasonSchema,
  type DeliveryReceiptInput,
  deliveryReceiptSchema,
} from '@dari/contracts';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { CouriersService } from './couriers.service';
import { DeliveryService } from './delivery.service';
import { DispatchService } from './dispatch.service';

const id = new ParseUUIDPipe();

/**
 * «وضع المندوب»: join, go online, answer offers, deliver. Open to any signed-in person: what they
 * may do follows from their courier record, or from a delivery their shop gave them.
 */
@Controller({ path: 'courier', version: '1' })
export class CourierController {
  constructor(
    private readonly couriers: CouriersService,
    private readonly delivery: DeliveryService,
    private readonly dispatch: DispatchService,
  ) {}

  @Get()
  home(@CurrentUser() user: AuthUser): Promise<CourierHome> {
    return this.couriers.home(user);
  }

  @Post('apply')
  @HttpCode(200)
  apply(@CurrentUser() user: AuthUser, @Body(zod(courierApplySchema)) body: CourierApplyInput): Promise<CourierHome> {
    return this.couriers.apply(user, body);
  }

  @Post('ping')
  @HttpCode(200)
  ping(@CurrentUser() user: AuthUser, @Body(zod(courierPingSchema)) body: CourierPingInput): Promise<{ online: boolean }> {
    return this.couriers.ping(user, body);
  }

  /** Going offline needs no position; coming online does (it arrives with the next ping). */
  @Post('online')
  @HttpCode(200)
  async online(@CurrentUser() user: AuthUser, @Body(zod(courierOnlineSchema)) body: z.infer<typeof courierOnlineSchema>): Promise<CourierHome> {
    if (!body.online) await this.couriers.goOffline(user);
    return this.couriers.home(user);
  }

  @Post('offers/:id/accept')
  @HttpCode(200)
  async accept(@CurrentUser() user: AuthUser, @Param('id', id) offerId: string): Promise<CourierHome> {
    await this.dispatch.accept(user, offerId);
    return this.couriers.home(user);
  }

  @Post('offers/:id/decline')
  @HttpCode(200)
  async decline(@CurrentUser() user: AuthUser, @Param('id', id) offerId: string): Promise<CourierHome> {
    await this.dispatch.decline(user, offerId);
    return this.couriers.home(user);
  }

  @Post('tasks/:id/step')
  @HttpCode(200)
  async step(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(courierStepSchema)) body: CourierStepInput): Promise<CourierHome> {
    await this.delivery.step(user, taskId, body);
    return this.couriers.home(user);
  }

  @Post('tasks/:id/receipt')
  @HttpCode(200)
  async receipt(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(deliveryReceiptSchema)) body: DeliveryReceiptInput): Promise<CourierHome> {
    await this.delivery.receipt(user, taskId, body);
    return this.couriers.home(user);
  }

  @Post('tasks/:id/drop')
  @HttpCode(200)
  async drop(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(deliveryReasonSchema.default({}))) body: z.infer<typeof deliveryReasonSchema>): Promise<CourierHome> {
    await this.delivery.drop(user, taskId, body.reason);
    return this.couriers.home(user);
  }
}
