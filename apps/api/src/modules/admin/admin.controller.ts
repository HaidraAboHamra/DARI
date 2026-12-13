import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { type AdminDashboard, type AdminMerchantQuery, adminMerchantQuerySchema, type AdminMerchantRow, type AdminUserQuery, adminUserQuerySchema, type AdminUserRow, type AuditQuery, auditQuerySchema, type AuditRow, featureSchema, phoneSchema, type RecordPaymentInput, recordPaymentSchema, setRoleSchema, setAccessSchema, type SetAccessInput, addStaffSchema, type AddStaffInput, type Subscription, type UserProfile } from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequirePermission } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { BusinessAccessService } from '../directory/business-access.service';
import { PlansService } from '../directory/plans.service';
import { BillingService } from '../billing/billing.service';
import { AdminConsoleService } from './admin-console.service';
import { AdminService } from './admin.service';

const phoneQuery = z.object({ phone: phoneSchema });

@Controller({ version: '1' })
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly plans: PlansService,
    private readonly access: BusinessAccessService,
    private readonly billing: BillingService,
    private readonly console: AdminConsoleService,
  ) {}

  @RequirePermission('dashboard.view')
  @Get('admin/dashboard')
  dashboard(@CurrentUser() user: AuthUser): Promise<AdminDashboard> {
    return this.console.dashboard(user);
  }

  @RequirePermission('businesses.view')
  @Get('admin/merchants')
  merchants(@Query(zod(adminMerchantQuerySchema)) q: AdminMerchantQuery): Promise<AdminMerchantRow[]> {
    return this.console.merchantsList(q);
  }

  @RequirePermission('businesses.view')
  @Get('admin/merchants/:id')
  merchant(@Param('id', ParseUUIDPipe) id: string): Promise<AdminMerchantRow> {
    return this.console.merchant(id);
  }

  @RequirePermission('users.view')
  @Get('admin/users/search')
  users(@Query(zod(adminUserQuerySchema)) q: AdminUserQuery): Promise<AdminUserRow[]> {
    return this.console.usersList(q);
  }

  @RequirePermission('audit.view')
  @Get('admin/audit')
  audit(@Query(zod(auditQuerySchema)) q: AuditQuery): Promise<AuditRow[]> {
    return this.console.audit(q);
  }

  @Get('merchant/businesses/:id/subscription')
  async subscription(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Subscription> {
    await this.access.require(user, id, 'orders.view');
    return this.plans.subscription(id);
  }

  @RequirePermission('subscriptions.manage')
  @Post('admin/businesses/:id/payments')
  record(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(recordPaymentSchema)) body: RecordPaymentInput) {
    return this.billing.activatePlan(admin, id, body);
  }

  @RequirePermission('finance.view')
  @Get('admin/revenue')
  revenue() {
    return this.admin.revenueSummary();
  }

  @RequirePermission('businesses.feature')
  @Patch('admin/businesses/:id/featured')
  featureBusiness(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(featureSchema)) body: z.infer<typeof featureSchema>) {
    return this.admin.featureBusiness(admin, id, body.days);
  }

  @RequirePermission('businesses.feature')
  @Patch('admin/listings/:id/featured')
  featureListing(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(featureSchema)) body: z.infer<typeof featureSchema>) {
    return this.admin.featureListing(admin, id, body.days);
  }

  @RequirePermission('users.view')
  @Get('admin/users')
  findUser(@Query(zod(phoneQuery)) q: z.infer<typeof phoneQuery>): Promise<UserProfile> {
    return this.admin.findUserByPhone(q.phone);
  }

  @RequirePermission('users.roles')
  @Patch('admin/users/:id/access')
  setAccess(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(setAccessSchema)) body: SetAccessInput): Promise<UserProfile> {
    return this.admin.setAccess(admin, id, body);
  }

  @RequirePermission('users.roles')
  @Post('admin/staff')
  addStaff(@CurrentUser() admin: AuthUser, @Body(zod(addStaffSchema)) body: AddStaffInput): Promise<UserProfile> {
    return this.admin.addStaff(admin, body);
  }

  @RequirePermission('users.roles')
  @Patch('admin/users/:id/role')
  setRole(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(setRoleSchema)) body: z.infer<typeof setRoleSchema>): Promise<UserProfile> {
    return this.admin.setRole(admin, id, body.role);
  }
}
