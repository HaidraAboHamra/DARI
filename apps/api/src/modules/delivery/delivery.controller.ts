import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type CourierStats,
  type CreateDeliveryInput,
  createDeliverySchema,
  type CursorQuery,
  cursorQuerySchema,
  type DeliveryMessage,
  type DeliveryMessageInput,
  deliveryMessageSchema,
  type DeliveryRateInput,
  deliveryRateSchema,
  deliveryReasonSchema,
  type DeliveryTask,
  type DeliveryTrack,
  type ErrandQuote,
  type ErrandQuoteInput,
  errandQuoteSchema,
  type OrderDeliveryInput,
  orderDeliverySchema,
  type Page,
  type UpdateDeliveryStatusInput,
  updateDeliveryStatusSchema,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public, RequirePermission } from '../../common/auth/decorators';
import { ConflictError } from '../../common/errors/app-error';
import { zod } from '../../common/validation/zod.pipe';
import { CouriersService } from './couriers.service';
import { DeliveryService } from './delivery.service';
import { DispatchService } from './dispatch.service';

const id = new ParseUUIDPipe();
const boardQuery = cursorQuerySchema.extend({ city: z.string().trim().min(2).max(60) });
const statsQuery = z.object({ days: z.coerce.number().int().min(1).max(90).default(7) });
const answerSchema = z.object({ approve: z.boolean() });

/** «اطلب أي شيء» and following any delivery, for the person waiting for it. */
@Controller({ path: 'deliveries', version: '1' })
export class DeliveryController {
  constructor(
    private readonly delivery: DeliveryService,
    private readonly couriers: CouriersService,
    private readonly dispatch: DispatchService,
  ) {}

  @Post('quote')
  @HttpCode(200)
  quote(@CurrentUser() user: AuthUser, @Body(zod(errandQuoteSchema)) body: ErrandQuoteInput): Promise<ErrandQuote> {
    return this.delivery.quote(user, body);
  }

  @Post()
  request(@CurrentUser() user: AuthUser, @Body(zod(createDeliverySchema)) body: CreateDeliveryInput): Promise<DeliveryTask> {
    return this.delivery.request(user, body);
  }

  @Get()
  mine(@CurrentUser() user: AuthUser, @Query(zod(cursorQuerySchema)) q: CursorQuery): Promise<Page<DeliveryTask>> {
    return this.delivery.listMine(user, q.cursor, q.limit);
  }

  // ── Couriers: the open board and the statement ──

  @RequirePermission('delivery.work')
  @Get('board')
  async board(@CurrentUser() user: AuthUser, @Query(zod(boardQuery)) q: z.infer<typeof boardQuery>): Promise<Page<DeliveryTask>> {
    return { items: await this.couriers.board(user, q.city, q.limit), nextCursor: null };
  }

  @RequirePermission('delivery.work')
  @Get('assigned')
  assigned(@CurrentUser() user: AuthUser, @Query(zod(cursorQuerySchema)) q: CursorQuery): Promise<Page<DeliveryTask>> {
    return this.delivery.assignedToMe(user, q.cursor, q.limit);
  }

  @RequirePermission('delivery.work')
  @Get('stats')
  stats(@CurrentUser() user: AuthUser, @Query(zod(statsQuery)) q: z.infer<typeof statsQuery>): Promise<CourierStats> {
    return this.couriers.stats(user, q.days);
  }

  @RequirePermission('delivery.work')
  @Post(':id/claim')
  @HttpCode(200)
  async claim(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string): Promise<DeliveryTask> {
    await this.couriers.ensure(user);
    return this.delivery.get(user, await this.dispatch.claim(user, taskId));
  }

  @RequirePermission('delivery.work')
  @Patch(':id/status')
  update(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(updateDeliveryStatusSchema)) body: UpdateDeliveryStatusInput): Promise<DeliveryTask> {
    if (body.status !== 'picked_up' && body.status !== 'delivered') throw new ConflictError('حالة غير مسموحة للمندوب', 'INVALID_TRANSITION');
    return this.delivery.step(user, taskId, { step: body.status, code: body.code });
  }

  // ── One delivery ──

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string): Promise<DeliveryTask> {
    return this.delivery.get(user, taskId);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(deliveryReasonSchema.default({}))) body: z.infer<typeof deliveryReasonSchema>): Promise<DeliveryTask> {
    return this.delivery.cancel(user, taskId, body.reason);
  }

  /** «اشترِ لي»: yes or no to a bill above the budget. */
  @Post(':id/receipt')
  @HttpCode(200)
  answer(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(answerSchema)) body: z.infer<typeof answerSchema>): Promise<DeliveryTask> {
    return this.delivery.answerReceipt(user, taskId, body.approve);
  }

  @Post(':id/rate')
  @HttpCode(200)
  rate(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(deliveryRateSchema)) body: DeliveryRateInput): Promise<DeliveryTask> {
    return this.delivery.rate(user, taskId, body);
  }

  @Get(':id/messages')
  messages(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string): Promise<DeliveryMessage[]> {
    return this.delivery.messages(user, taskId);
  }

  @Post(':id/messages')
  @HttpCode(200)
  say(@CurrentUser() user: AuthUser, @Param('id', id) taskId: string, @Body(zod(deliveryMessageSchema)) body: DeliveryMessageInput): Promise<DeliveryMessage[]> {
    return this.delivery.say(user, taskId, body);
  }
}

/** The delivery of an order, for its customer and its shop; and the public link. */
@Controller({ version: '1' })
export class OrderTrackingController {
  constructor(private readonly delivery: DeliveryService) {}

  @Get('orders/:id/delivery')
  async ofOrder(@CurrentUser() user: AuthUser, @Param('id', id) orderId: string): Promise<{ delivery: DeliveryTask | null }> {
    return { delivery: await this.delivery.ofOrder(user, orderId) };
  }

  @Put('merchant/businesses/:businessId/orders/:orderId/delivery')
  setBearer(
    @CurrentUser() user: AuthUser,
    @Param('businessId', id) businessId: string,
    @Param('orderId', id) orderId: string,
    @Body(zod(orderDeliverySchema)) body: OrderDeliveryInput,
  ): Promise<DeliveryTask> {
    return this.delivery.setBearer(user, businessId, orderId, body);
  }

  @Public()
  @Get('track/:token')
  track(@Param('token') token: string): Promise<DeliveryTrack> {
    return this.delivery.track(token);
  }
}
