import { relations } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";
import { user } from "./auth-schema.ts";
import { timestamps, timestamptz } from "./resume/shared-columns.ts";

/** Maps a provider subject (for example a Firebase UID) to the stable app user. */
export const authIdentity = pgTable(
  "auth_identity",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("auth_identity_provider_subject_idx").on(table.provider, table.subject),
    uniqueIndex("auth_identity_provider_user_idx").on(table.provider, table.userId),
  ],
);

/** Durable entitlement state. Firebase claims are only a projection of these rows. */
export const userEntitlement = pgTable(
  "user_entitlement",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Stable product code, currently `premium`. */
    code: text("code").notNull(),
    tier: text("tier"),
    /** `active` | `revoked` | `expired` */
    status: text("status").default("active").notNull(),
    /** `waitlist` | `purchase` | `admin` */
    source: text("source").notNull(),
    startsAt: timestamptz("starts_at").defaultNow().notNull(),
    expiresAt: timestamptz("expires_at"),
    grantedByUserId: text("granted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    revokedAt: timestamptz("revoked_at"),
    ...timestamps,
  },
  (table) => [
    index("user_entitlement_user_code_status_idx").on(
      table.userId,
      table.code,
      table.status,
      table.expiresAt,
    ),
  ],
);

/** Transactional desired-state queue for Firebase custom-claim delivery. */
export const authClaimOutbox = pgTable(
  "auth_claim_outbox",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    claims: jsonb("claims").$type<Record<string, unknown>>().notNull(),
    /** `pending` | `delivering` | `delivered` | `failed` | `superseded` */
    status: text("status").default("pending").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    availableAt: timestamptz("available_at").defaultNow().notNull(),
    deliveredAt: timestamptz("delivered_at"),
    lastError: text("last_error"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("auth_claim_outbox_user_version_idx").on(table.userId, table.version),
    index("auth_claim_outbox_status_available_idx").on(table.status, table.availableAt),
  ],
);

export const authIdentityRelations = relations(authIdentity, ({ one }) => ({
  user: one(user, { fields: [authIdentity.userId], references: [user.id] }),
}));

export const userEntitlementRelations = relations(userEntitlement, ({ one }) => ({
  user: one(user, { fields: [userEntitlement.userId], references: [user.id] }),
}));

export const authClaimOutboxRelations = relations(authClaimOutbox, ({ one }) => ({
  user: one(user, { fields: [authClaimOutbox.userId], references: [user.id] }),
}));
