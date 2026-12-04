import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { authIdentity } from '@repo/db/postgres/schema/auth-access-schema';
import { user } from '@repo/db/postgres/schema/auth-schema';
import { and, eq, getTableColumns } from 'drizzle-orm';
import { DRIZZLE, type DrizzleDB } from '../../database/database.module.js';

type IdentityExecutor = Pick<DrizzleDB, 'select' | 'insert'>;
type AppUser = typeof user.$inferSelect;

@Injectable()
export class IdentityService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async resolveFirebaseIdentity({
    uid,
    email,
    displayName,
    emailVerified,
  }: {
    uid: string;
    email: string | null | undefined;
    displayName: string | null | undefined;
    emailVerified: boolean;
  }): Promise<AppUser> {
    const mapped = await this.findMapped({ db: this.db, subject: uid });
    if (mapped) {
      return this.syncMappedUser({ mapped, emailVerified });
    }
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail) {
      throw new ForbiddenException({
        message:
          'An email address is required to create an application account',
        code: 'EMAIL_REQUIRED',
      });
    }

    return this.db.transaction(async (tx) => {
      const id = crypto.randomUUID();
      await tx
        .insert(user)
        .values({
          id,
          name: displayName?.trim() || normalizedEmail.split('@')[0],
          email: normalizedEmail,
          emailVerified,
          role: 'user',
        })
        .onConflictDoNothing({ target: user.email });
      const [account] = await tx
        .select()
        .from(user)
        .where(eq(user.email, normalizedEmail))
        .limit(1);
      if (!account) throw new Error('Failed to create application user');

      if (account.id !== id) {
        const concurrent = await this.findMapped({ db: tx, subject: uid });
        if (concurrent) return concurrent;
        throw new ForbiddenException({
          message:
            'This Firebase account must be linked to the existing application account',
          code: 'IDENTITY_LINK_REQUIRED',
        });
      }

      await tx
        .insert(authIdentity)
        .values({ provider: 'firebase', subject: uid, userId: id })
        .onConflictDoNothing();
      const mapped = await this.findMapped({ db: tx, subject: uid });
      if (!mapped) throw new Error('Failed to map Firebase identity');
      return this.syncMappedUser({ mapped, emailVerified });
    });
  }

  /** Postgres copies the verified ID token; it is not queried again via Admin getUser. */
  private async syncMappedUser({
    mapped,
    emailVerified,
  }: {
    mapped: AppUser;
    emailVerified: boolean;
  }) {
    if (mapped.emailVerified === emailVerified) return mapped;
    await this.db
      .update(user)
      .set({ emailVerified, updatedAt: new Date() })
      .where(eq(user.id, mapped.id));
    return { ...mapped, emailVerified };
  }

  private async findMapped({
    db,
    subject,
  }: {
    db: IdentityExecutor;
    subject: string;
  }) {
    const [row] = await db
      .select({ user: getTableColumns(user) })
      .from(authIdentity)
      .innerJoin(user, eq(user.id, authIdentity.userId))
      .where(
        and(
          eq(authIdentity.provider, 'firebase'),
          eq(authIdentity.subject, subject),
        ),
      )
      .limit(1);
    return row?.user;
  }
}
