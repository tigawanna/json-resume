import type { INestApplication } from '@nestjs/common';
import { creditLedger, creditWallet } from '@repo/db/postgres/schema/credits-schema';
import { eq } from 'drizzle-orm';
import type { App } from 'supertest/types.js';
import type { DrizzleDB } from '../../src/database/database.module.js';
import { ResumeCreditSpendService } from '../../src/credits/resume-credit-spend.service.js';
import { createTestApp } from '../support/create-test-app.js';
import { personas } from '../support/personas.js';

describe('Concurrent résumé credit charges (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('serializes wallet debits for different résumés', async () => {
    await db.insert(creditWallet).values({
      userId: personas.member.id,
      monthlyBalance: 2,
      bonusBalance: 0,
      monthlyPeriodKey: new Date().toISOString().slice(0, 7),
    });
    const spend = app.get(ResumeCreditSpendService);
    await Promise.all([
      spend.spend({ userId: personas.member.id, resumeId: 'concurrent-resume-a' }),
      spend.spend({ userId: personas.member.id, resumeId: 'concurrent-resume-b' }),
    ]);

    const [wallet] = await db
      .select()
      .from(creditWallet)
      .where(eq(creditWallet.userId, personas.member.id));
    expect(wallet?.monthlyBalance).toBe(0);
    const ledger = await db
      .select()
      .from(creditLedger)
      .where(eq(creditLedger.userId, personas.member.id));
    expect(ledger.filter((row) => row.type === 'resume_spend')).toHaveLength(2);
  });
});
