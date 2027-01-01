import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type AdminCustomer,
  adminOrderCancelSchema,
  type AdminOrderDetail,
  type AdminOrderRow,
  type AdminOrdersQuery,
  adminOrdersQuerySchema,
  type AdminReassignInput,
  adminReassignSchema,
  type CompensateInput,
  compensateSchema,
  CONTACT_SETTINGS_KEY,
  type ContactSettings,
  contactSettingsSchema,
  DEFAULT_CONTACT_SETTINGS,
  type ExecutiveOverview,
  hasPlatformPermission,
  seesPeople,
  type LiveOps,
  type OverviewRangeQuery,
  overviewRangeSchema,
  type Page,
  type RecoveryCode,
  REPORT_EXPORTS,
  type ReportExport,
  type StaffNote,
  type StaffNoteInput,
  staffNoteSchema,
  type SupportCreateInput,
  supportCreateSchema,
  type SupportQuery,
  supportQuerySchema,
  type SupportReplyInput,
  supportReplySchema,
  type SupportSummary,
  type SupportTicket,
  type SupportTicketRow,
  type SupportUpdateInput,
  supportUpdateSchema,
  suspendSchema,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { ForbiddenError } from '../../common/errors/app-error';
import { zod } from '../../common/validation/zod.pipe';
import { SettingsService } from '../platform/settings.service';
import { AdminOrdersService } from './admin-orders.service';
import { CustomersService } from './customers.service';
import { LiveService } from './live.service';
import { OverviewService } from './overview.service';
import { type ReportTable, ReportsService } from './reports.service';
import { SupportService } from './support.service';

const messageBody = z.object({ body: z.string().trim().min(1, 'اكتب ردك').max(2000) });

/** The operations console: executive numbers, the live desk, orders, people, support and exports. */
@Controller({ path: 'admin', version: '1' })
export class AdminOpsController {
  constructor(
    private readonly overviewService: OverviewService,
    private readonly liveService: LiveService,
    private readonly orders: AdminOrdersService,
    private readonly customers: CustomersService,
    private readonly support: SupportService,
    private readonly reports: ReportsService,
    private readonly settings: SettingsService,
  ) {}

  @RequirePermission('reports.view')
  @Get('overview')
  overview(@CurrentUser() user: AuthUser, @Query(zod(overviewRangeSchema)) q: OverviewRangeQuery): Promise<ExecutiveOverview> {
    return this.overviewService.overview(q, seesPeople(user));
  }

  /** Each layer is filled only for those allowed to see it (rides.view / orders.view). */
  @RequirePermission('dashboard.view')
  @Get('live')
  live(@CurrentUser() user: AuthUser): Promise<LiveOps> {
    return this.liveService.live(user);
  }

  @RequirePermission('reports.view')
  @Get('reports/:kind')
  report(@CurrentUser() user: AuthUser, @Param('kind') kind: string, @Query(zod(overviewRangeSchema)) q: OverviewRangeQuery): Promise<ReportTable> {
    const k = z.enum(REPORT_EXPORTS).parse(kind) as ReportExport;
    if (k === 'transactions' && !hasPlatformPermission(user, 'wallet.view') && !hasPlatformPermission(user, 'finance.view')) throw new ForbiddenError();
    if (k === 'customers' && !seesPeople(user)) throw new ForbiddenError();
    return this.reports.build(k, q, seesPeople(user));
  }

  // ── orders ──
  @RequirePermission('orders.view')
  @Get('orders')
  listOrders(@Query(zod(adminOrdersQuerySchema)) q: AdminOrdersQuery): Promise<Page<AdminOrderRow>> {
    return this.orders.list(q);
  }

  @RequirePermission('orders.view')
  @Get('orders/:id')
  order(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<AdminOrderDetail> {
    return this.orders.detail(user, id);
  }

  @RequirePermission('orders.manage')
  @Post('orders/:id/cancel')
  @HttpCode(204)
  async cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(adminOrderCancelSchema)) body: { reason: string }): Promise<void> {
    await this.orders.cancel(user, id, body.reason);
  }

  @RequirePermission('orders.manage')
  @Post('orders/:id/reassign')
  @HttpCode(204)
  async reassign(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(adminReassignSchema)) body: AdminReassignInput): Promise<void> {
    await this.orders.reassign(user, id, body);
  }

  @RequirePermission('orders.manage')
  @Post('orders/:id/compensate')
  @HttpCode(204)
  async compensate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(compensateSchema)) body: CompensateInput): Promise<void> {
    if (!hasPlatformPermission(user, 'wallet.manage')) throw new ForbiddenError('التعويض يحتاج صلاحية إدارة المحافظ');
    await this.orders.compensate(user, id, body);
  }

  @RequirePermission('dashboard.view')
  @Post('notes')
  note(@CurrentUser() user: AuthUser, @Body(zod(staffNoteSchema)) body: StaffNoteInput): Promise<StaffNote> {
    const needs = body.entityType === 'order' ? 'orders.view' : body.entityType === 'ride' ? 'rides.view' : body.entityType === 'business' ? 'businesses.view' : 'users.view';
    if (!hasPlatformPermission(user, needs)) throw new ForbiddenError();
    return this.orders.addNote(user, body);
  }

  // ── people ──
  @RequirePermission('users.view')
  @Get('customers/:id')
  customer(@Param('id', ParseUUIDPipe) id: string): Promise<AdminCustomer> {
    return this.customers.get(id);
  }

  @RequirePermission('customers.manage')
  @Post('customers/:id/suspend')
  @HttpCode(204)
  async suspend(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(suspendSchema)) body: { reason: string }): Promise<void> {
    await this.customers.suspend(user, id, body.reason);
  }

  @RequirePermission('customers.manage')
  @Post('customers/:id/reactivate')
  @HttpCode(204)
  async reactivate(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.customers.reactivate(user, id);
  }

  @RequirePermission('customers.manage')
  @Post('customers/:id/sign-out')
  @HttpCode(204)
  async signOut(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.customers.signOutEverywhere(user, id);
  }

  @RequirePermission('customers.manage')
  @Post('customers/:id/recovery-code')
  recoveryCode(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<RecoveryCode> {
    return this.customers.recoveryCode(user, id);
  }

  @RequirePermission('customers.manage')
  @Post('customers/:id/confirm-phone')
  @HttpCode(204)
  async confirmPhone(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.customers.confirmPhone(user, id);
  }

  // ── how people reach Dari ──
  @RequirePermission('support.view')
  @Get('contact')
  contact(): Promise<ContactSettings> {
    return this.settings.get(CONTACT_SETTINGS_KEY, DEFAULT_CONTACT_SETTINGS);
  }

  @RequirePermission('settings.manage')
  @Put('contact')
  setContact(@CurrentUser() user: AuthUser, @Body(zod(contactSettingsSchema)) body: ContactSettings): Promise<ContactSettings> {
    return this.settings.set(CONTACT_SETTINGS_KEY, body, user.id);
  }

  // ── support desk ──
  @RequirePermission('support.view')
  @Get('support/summary')
  supportSummary(@CurrentUser() user: AuthUser): Promise<SupportSummary> {
    return this.support.summary(user);
  }

  @RequirePermission('support.view')
  @Get('support/tickets')
  tickets(@CurrentUser() user: AuthUser, @Query(zod(supportQuerySchema)) q: SupportQuery): Promise<Page<SupportTicketRow>> {
    return this.support.list(q, undefined, user.id);
  }

  @RequirePermission('support.view')
  @Get('support/tickets/:id')
  ticket(@Param('id', ParseUUIDPipe) id: string): Promise<SupportTicket> {
    return this.support.ticket(id, true);
  }

  @RequirePermission('support.manage')
  @Post('support/tickets/:id/messages')
  reply(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(supportReplySchema)) body: SupportReplyInput): Promise<SupportTicket> {
    return this.support.reply(user, id, body);
  }

  @RequirePermission('support.manage')
  @Patch('support/tickets/:id')
  updateTicket(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(supportUpdateSchema)) body: SupportUpdateInput): Promise<SupportTicket> {
    return this.support.update(user, id, body);
  }
}

/** Help for everyone: open a ticket, follow it, reply. */
@Controller({ path: 'support', version: '1' })
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post('tickets')
  open(@CurrentUser() user: AuthUser, @Body(zod(supportCreateSchema)) body: SupportCreateInput): Promise<SupportTicket> {
    return this.support.open(user, body);
  }

  @Get('tickets')
  mine(@CurrentUser() user: AuthUser): Promise<SupportTicketRow[]> {
    return this.support.mine(user);
  }

  @Get('tickets/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<SupportTicket> {
    return this.support.getMine(user, id);
  }

  @Post('tickets/:id/messages')
  reply(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(messageBody)) body: z.infer<typeof messageBody>): Promise<SupportTicket> {
    return this.support.replyMine(user, id, body.body);
  }
}
