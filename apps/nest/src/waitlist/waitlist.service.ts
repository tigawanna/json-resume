import { Inject, Injectable, Logger } from '@nestjs/common';
import { waitlistEntry } from '@repo/db/postgres/schema/credits-schema';
import { and, eq, isNull } from 'drizzle-orm';
import { ClaimsService } from '../auth/claims/claims.service.js';
import { EntitlementsService } from '../auth/entitlements/entitlements.service.js';
import type { UserWithRole } from '../auth/helpers/utils.js';
import { CreditsService } from '../credits/credits.service.js';
import { DRIZZLE, type DrizzleDB } from '../database/database.module.js';
import type { JoinWaitlistDto } from './join.dto.js';

type WaitlistEntry = typeof waitlistEntry.$inferSelect;

@Injectable()
export class WaitlistService {
  private readonly logger = new Logger(WaitlistService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly credits: CreditsService,
    private readonly entitlements: EntitlementsService,
    private readonly claims: ClaimsService,
  ) {}

  /** Always answer joined. Skip insert on honeypot; claim the row when the session email matches. */
  async join({
    body,
    current,
  }: {
    body: JoinWaitlistDto;
    current?: UserWithRole;
  }) {
    if (body.website && body.website.trim().length > 0)
      return { joined: true as const };
    const eligibleUser = this.eligibleClaimUser({ body, current });
    if (!eligibleUser) {
      this.logger.log({
        event: 'waitlist.join',
        outcome: 'stored_without_activation',
        reason: this.skipReason({ body, current }),
        email: body.email,
        userId: current?.id ?? null,
      });
    }
    const [existing] = await this.db
      .select()
      .from(waitlistEntry)
      .where(eq(waitlistEntry.email, body.email))
      .limit(1);

    if (existing) {
      if (
        eligibleUser &&
        (!existing.userId || existing.userId === eligibleUser.id)
      ) {
        const activated = await this.linkExisting({
          entry: existing,
          current: eligibleUser,
        });
        if (activated)
          await this.activateCreditsAndClaims({ userId: eligibleUser.id });
      }
      return { joined: true as const };
    }

    const inserted = await this.db.transaction(async (tx) => {
      const [entry] = await tx
        .insert(waitlistEntry)
        .values({
          email: body.email,
          name: body.name,
          source: body.source,
          consentAt: new Date(),
          userId: eligibleUser?.id ?? null,
          claimedAt: eligibleUser ? new Date() : null,
        })
        .onConflictDoNothing({ target: waitlistEntry.email })
        .returning();
      if (!entry || !eligibleUser) return false;
      await this.activateInTransaction({ tx, userId: eligibleUser.id });
      return true;
    });
    if (inserted && eligibleUser) {
      await this.activateCreditsAndClaims({ userId: eligibleUser.id });
    }
    return { joined: true as const };
  }

  /** Attach an unclaimed waitlist row for this session email, then grant promotional premium. */
  async claim({ current }: { current: UserWithRole }) {
    if (!current.emailVerified) return { claimed: false };
    const email = current.email.trim().toLowerCase();
    const [existing] = await this.db
      .select()
      .from(waitlistEntry)
      .where(
        and(eq(waitlistEntry.email, email), eq(waitlistEntry.status, 'joined')),
      )
      .limit(1);
    if (!existing || (existing.userId && existing.userId !== current.id)) {
      return { claimed: false };
    }

    const result = await this.db.transaction(async (tx) => {
      const linked = existing.userId
        ? false
        : Boolean(
            (
              await tx
                .update(waitlistEntry)
                .set({ userId: current.id, claimedAt: new Date() })
                .where(
                  and(
                    eq(waitlistEntry.id, existing.id),
                    eq(waitlistEntry.status, 'joined'),
                    isNull(waitlistEntry.userId),
                  ),
                )
                .returning({ id: waitlistEntry.id })
            )[0],
          );
      const { granted } = await this.entitlements.grantWaitlistPremium({
        tx,
        userId: current.id,
      });
      if (linked || granted)
        await this.claims.enqueueInTransaction({ tx, userId: current.id });
      return { linked, activated: linked || granted };
    });
    if (result.activated)
      await this.activateCreditsAndClaims({ userId: current.id });
    return { claimed: result.linked };
  }

  private async linkExisting({
    entry,
    current,
  }: {
    entry: WaitlistEntry;
    current: UserWithRole;
  }) {
    return this.db.transaction(async (tx) => {
      const [linked] = await tx
        .update(waitlistEntry)
        .set({ userId: current.id, claimedAt: new Date(), status: 'joined' })
        .where(
          and(
            eq(waitlistEntry.id, entry.id),
            entry.userId
              ? eq(waitlistEntry.userId, entry.userId)
              : isNull(waitlistEntry.userId),
          ),
        )
        .returning({ id: waitlistEntry.id });
      const { granted } = await this.entitlements.grantWaitlistPremium({
        tx,
        userId: current.id,
      });
      if (linked || granted)
        await this.claims.enqueueInTransaction({ tx, userId: current.id });
      return Boolean(linked) || granted;
    });
  }

  private async activateInTransaction({
    tx,
    userId,
  }: {
    tx: Parameters<ClaimsService['enqueueInTransaction']>[0]['tx'];
    userId: string;
  }) {
    await this.entitlements.grantWaitlistPremium({ tx, userId });
    await this.claims.enqueueInTransaction({ tx, userId });
  }

  private async activateCreditsAndClaims({ userId }: { userId: string }) {
    await this.credits.allocation({ userId });
    await this.credits.grantCurrentPeriodIfMissing({ userId });
    await this.claims.enqueueAndDeliver({ userId });
  }

  private eligibleClaimUser({
    body,
    current,
  }: {
    body: JoinWaitlistDto;
    current?: UserWithRole;
  }) {
    if (!current || this.skipReason({ body, current })) return undefined;
    return current;
  }

  private skipReason({
    body,
    current,
  }: {
    body: JoinWaitlistDto;
    current?: UserWithRole;
  }): 'no_session' | 'banned' | 'email_unverified' | 'email_mismatch' | null {
    if (!current) return 'no_session';
    if (current.banned) return 'banned';
    if (!current.emailVerified) return 'email_unverified';
    if (current.email.trim().toLowerCase() !== body.email)
      return 'email_mismatch';
    return null;
  }
}
