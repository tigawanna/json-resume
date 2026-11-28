import type { INestApplication } from "@nestjs/common";
import { creditLedger, creditWallet } from "@repo/db/postgres/schema/credits-schema";
import { eq } from "drizzle-orm";
import request from "supertest";
import type { App } from "supertest/types.js";
import type { DrizzleDB } from "../../src/database/database.module.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";

describe("seeded admin credit mutations", () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;
  const admin = { "x-mock-user": personas.admin.id };
  const member = personas.member.id;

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

  it("grants bonus credits with a ledger entry and rejects negative adjustments", async () => {
    const before = await request(app.getHttpServer())
      .get(`/api/admin/credits/${member}`)
      .set(admin)
      .expect(200);
    expect(before.body.wallet.bonusBalance).toBe(0);

    const granted = await request(app.getHttpServer())
      .post(`/api/admin/credits/${member}/grants`)
      .set(admin)
      .send({ amount: 5, reason: "Seeded support grant" })
      .expect(200);
    expect(granted.body.wallet.bonusBalance).toBe(5);

    const [wallet] = await db.select().from(creditWallet).where(eq(creditWallet.userId, member));
    expect(wallet?.bonusBalance).toBe(5);
    const entries = await db.select().from(creditLedger).where(eq(creditLedger.userId, member));
    expect(entries).toEqual([
      expect.objectContaining({
        userId: member,
        amount: 5,
        bucket: "bonus",
        type: "admin_grant",
        reason: "Seeded support grant",
        createdByUserId: personas.admin.id,
      }),
    ]);

    await request(app.getHttpServer())
      .patch(`/api/admin/credits/${member}`)
      .set(admin)
      .send({ bucket: "bonus", amount: -1000, reason: "Must not overdraw" })
      .expect(400);
    const [unchanged] = await db.select().from(creditWallet).where(eq(creditWallet.userId, member));
    expect(unchanged?.bonusBalance).toBe(5);
    expect(await db.select().from(creditLedger).where(eq(creditLedger.userId, member))).toEqual(
      entries,
    );
  });
});
