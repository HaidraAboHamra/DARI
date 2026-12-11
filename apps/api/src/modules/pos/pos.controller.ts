import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  type CloseShiftInput,
  closeShiftSchema,
  isoDateSchema,
  type OpenShiftInput,
  openShiftSchema,
  type PosCatalog,
  type PosDaySummary,
  type PosRegister,
  type PosRegisterInput,
  posRegisterSchema,
  type PosSale,
  type PosSaleInput,
  posSaleSchema,
  type PosSalesQuery,
  posSalesQuerySchema,
  type PosShift,
  type PosSyncInput,
  posSyncSchema,
  type PosSyncResult,
  type UpdatePosRegisterInput,
  updatePosRegisterSchema,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { PosService } from './pos.service';

const registerQuery = z.object({ registerId: z.uuid() });
const shiftsQuery = z.object({ registerId: z.uuid().optional() });
const summaryQuery = z.object({ date: isoDateSchema.optional() });
const voidBody = z.object({ reason: z.string().trim().max(300).optional() });

/** Point of sale — `/v1/merchant/businesses/:id/pos/…`. */
@Controller({ path: 'merchant/businesses/:id/pos', version: '1' })
export class PosController {
  constructor(private readonly pos: PosService) {}

  @Get('registers')
  registers(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<PosRegister[]> {
    return this.pos.registers(user, id);
  }
  @Post('registers')
  createRegister(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(posRegisterSchema)) body: PosRegisterInput): Promise<PosRegister> {
    return this.pos.createRegister(user, id, body);
  }
  @Patch('registers/:registerId')
  updateRegister(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('registerId', ParseUUIDPipe) registerId: string,
    @Body(zod(updatePosRegisterSchema)) body: UpdatePosRegisterInput,
  ): Promise<PosRegister> {
    return this.pos.updateRegister(user, id, registerId, body);
  }

  /** Snapshot the cashier device stores to sell offline. */
  @Get('catalog')
  catalog(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(registerQuery)) q: { registerId: string }): Promise<PosCatalog> {
    return this.pos.catalogFor(user, id, q.registerId);
  }

  @Get('shifts')
  shifts(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(shiftsQuery)) q: { registerId?: string }): Promise<PosShift[]> {
    return this.pos.shifts(user, id, q.registerId);
  }
  @Post('shifts')
  openShift(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(openShiftSchema)) body: OpenShiftInput): Promise<PosShift> {
    return this.pos.openShift(user, id, body);
  }
  @Get('shifts/:shiftId')
  shift(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('shiftId', ParseUUIDPipe) shiftId: string): Promise<PosShift> {
    return this.pos.shift(user, id, shiftId);
  }
  @Post('shifts/:shiftId/close')
  closeShift(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
    @Body(zod(closeShiftSchema)) body: CloseShiftInput,
  ): Promise<PosShift> {
    return this.pos.closeShift(user, id, shiftId, body);
  }

  /** The offline queue: many sales, each stored once by its device id. */
  @Post('sync')
  sync(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(posSyncSchema)) body: PosSyncInput): Promise<PosSyncResult[]> {
    return this.pos.sync(user, id, body);
  }

  @Get('sales')
  sales(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(posSalesQuerySchema)) q: PosSalesQuery): Promise<PosSale[]> {
    return this.pos.sales(user, id, q);
  }
  @Post('sales')
  createSale(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(posSaleSchema)) body: PosSaleInput): Promise<PosSale> {
    return this.pos.createSale(user, id, body);
  }
  @Get('sales/:saleId')
  sale(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('saleId', ParseUUIDPipe) saleId: string): Promise<PosSale> {
    return this.pos.sale(user, id, saleId);
  }
  @Post('sales/:saleId/void')
  voidSale(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('saleId', ParseUUIDPipe) saleId: string,
    @Body(zod(voidBody)) body: { reason?: string },
  ): Promise<PosSale> {
    return this.pos.voidSale(user, id, saleId, body.reason);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(summaryQuery)) q: { date?: string }): Promise<PosDaySummary> {
    return this.pos.summary(user, id, q.date);
  }
}
