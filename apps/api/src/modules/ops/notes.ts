import type { StaffNote, StaffNoteEntity } from '@dari/contracts';
import { and, desc, eq } from 'drizzle-orm';
import type { Database } from '../../infrastructure/database/database.module';
import { staffNotes, users } from '../../infrastructure/database/schema';

/** Staff notes on one thing, newest first. */
export async function notesOn(db: Database, entityType: StaffNoteEntity, entityId: string): Promise<StaffNote[]> {
  const rows = await db
    .select({ n: staffNotes, name: users.name, phone: users.phone })
    .from(staffNotes)
    .leftJoin(users, eq(users.id, staffNotes.authorId))
    .where(and(eq(staffNotes.entityType, entityType), eq(staffNotes.entityId, entityId)))
    .orderBy(desc(staffNotes.id))
    .limit(50);
  return rows.map(({ n, name, phone }) => ({ id: n.id, body: n.body, author: phone ? { name, phone } : null, createdAt: n.createdAt.toISOString() }));
}
