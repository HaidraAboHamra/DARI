import { Inject, Injectable } from '@nestjs/common';
import { MAX_SAVED_ADDRESSES, type SavedAddress, type SavedAddressInput, savedAddressSchema } from '@dari/contracts';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { userAddresses } from '../../infrastructure/database/schema';

/** The places a person orders to. Every change answers with the whole list: it is short, and the page shows it. */
@Injectable()
export class AddressesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async list(userId: string, db: DbExecutor = this.db): Promise<SavedAddress[]> {
    const rows = await db.select().from(userAddresses).where(eq(userAddresses.userId, userId)).orderBy(desc(userAddresses.isDefault), asc(userAddresses.id));
    return rows.map((a) => ({ id: a.id, label: a.label, place: a.place, isDefault: a.isDefault }));
  }

  add(userId: string, input: SavedAddressInput): Promise<SavedAddress[]> {
    const data = savedAddressSchema.parse(input);
    return this.db.transaction(async (tx) => {
      const mine = await this.list(userId, tx);
      if (mine.length >= MAX_SAVED_ADDRESSES) throw new ConflictError(`تستطيع حفظ ${MAX_SAVED_ADDRESSES} عنواناً؛ احذف واحداً أولاً`, 'TOO_MANY_ADDRESSES');
      const [row] = await tx.insert(userAddresses).values({ userId, ...data, isDefault: data.isDefault || mine.length === 0 }).returning({ id: userAddresses.id });
      if (data.isDefault) await this.onlyDefault(tx, userId, row!.id);
      return this.list(userId, tx);
    });
  }

  update(userId: string, id: string, input: SavedAddressInput): Promise<SavedAddress[]> {
    const data = savedAddressSchema.parse(input);
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(userAddresses).set(data).where(and(eq(userAddresses.id, id), eq(userAddresses.userId, userId))).returning({ id: userAddresses.id });
      if (!row) throw new NotFoundError('العنوان');
      if (data.isDefault) await this.onlyDefault(tx, userId, id);
      return this.list(userId, tx);
    });
  }

  async remove(userId: string, id: string): Promise<SavedAddress[]> {
    await this.db.delete(userAddresses).where(and(eq(userAddresses.id, id), eq(userAddresses.userId, userId)));
    return this.list(userId);
  }

  private async onlyDefault(tx: DbExecutor, userId: string, id: string): Promise<void> {
    await tx.update(userAddresses).set({ isDefault: false }).where(and(eq(userAddresses.userId, userId), ne(userAddresses.id, id), eq(userAddresses.isDefault, true)));
  }
}
