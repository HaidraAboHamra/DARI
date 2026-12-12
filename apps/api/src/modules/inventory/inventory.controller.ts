import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  type CreatePurchaseInput,
  createPurchaseSchema,
  type ExpiryReport,
  type RetailSettings,
  type RetailSettingsInput,
  retailSettingsSchema,
  type InventoryItem,
  type InventorySummary,
  type PurchaseInvoice,
  type RecipeInput,
  recipeSchema,
  type StockAdjustInput,
  stockAdjustSchema,
  type StockBatch,
  type StockCountInput,
  stockCountSchema,
  type StockMove,
  type StockQuery,
  stockQuerySchema,
  type StockTransferInput,
  stockTransferSchema,
  type UpsertItemInput,
  upsertItemSchema,
  type Warehouse,
  type WarehouseInput,
  warehouseSchema,
} from '@dari/contracts';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { zod } from '../../common/validation/zod.pipe';
import { InventoryService } from './inventory.service';

const movesQuery = z.object({ productId: z.uuid().optional() });
const batchesQuery = z.object({ withinDays: z.coerce.number().int().min(0).max(3650).optional() });

/** Inventory & purchasing — `/v1/merchant/businesses/:id/inventory/…`. */
@Controller({ path: 'merchant/businesses/:id/inventory', version: '1' })
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  summary(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<InventorySummary> {
    return this.inventory.summary(user, id);
  }

  /** Scale label format (supermarkets). */
  @Get('retail')
  retail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<RetailSettings> {
    return this.inventory.retailSettings(user, id);
  }
  @Put('retail')
  saveRetail(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(retailSettingsSchema)) body: RetailSettingsInput): Promise<RetailSettings> {
    return this.inventory.saveRetailSettings(user, id, body);
  }

  /** Lots by expiry bucket (pharmacies). */
  @Get('expiry')
  expiry(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ExpiryReport> {
    return this.inventory.expiryReport(user, id);
  }

  @Get('items')
  items(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(stockQuerySchema)) q: StockQuery): Promise<InventoryItem[]> {
    return this.inventory.items(user, id, q);
  }
  @Put('items/:productId')
  upsertItem(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(zod(upsertItemSchema)) body: UpsertItemInput,
  ): Promise<InventoryItem> {
    return this.inventory.upsertItem(user, id, productId, body);
  }
  @Put('items/:productId/recipe')
  setRecipe(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(zod(recipeSchema)) body: RecipeInput,
  ): Promise<InventoryItem> {
    return this.inventory.setRecipe(user, id, productId, body);
  }

  @Get('warehouses')
  warehouses(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Warehouse[]> {
    return this.inventory.warehouses(user, id);
  }
  @Post('warehouses')
  createWarehouse(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(warehouseSchema)) body: WarehouseInput): Promise<Warehouse> {
    return this.inventory.createWarehouse(user, id, body);
  }

  @Get('purchases')
  purchases(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<PurchaseInvoice[]> {
    return this.inventory.purchases(user, id);
  }
  @Post('purchases')
  createPurchase(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(createPurchaseSchema)) body: CreatePurchaseInput): Promise<PurchaseInvoice> {
    return this.inventory.createPurchase(user, id, body);
  }
  @Post('purchases/:purchaseId/void')
  voidPurchase(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('purchaseId', ParseUUIDPipe) purchaseId: string): Promise<PurchaseInvoice> {
    return this.inventory.voidPurchase(user, id, purchaseId);
  }

  @Post('counts')
  count(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(stockCountSchema)) body: StockCountInput) {
    return this.inventory.count(user, id, body);
  }
  @Post('adjustments')
  adjust(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(stockAdjustSchema)) body: StockAdjustInput) {
    return this.inventory.adjust(user, id, body);
  }
  @Post('transfers')
  transfer(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(zod(stockTransferSchema)) body: StockTransferInput) {
    return this.inventory.transfer(user, id, body);
  }

  @Get('moves')
  moves(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(movesQuery)) q: z.infer<typeof movesQuery>): Promise<StockMove[]> {
    return this.inventory.moves(user, id, q.productId);
  }
  @Get('batches')
  batches(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query(zod(batchesQuery)) q: z.infer<typeof batchesQuery>): Promise<StockBatch[]> {
    return this.inventory.batches(user, id, q.withinDays);
  }
}
