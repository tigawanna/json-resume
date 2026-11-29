CREATE TABLE "sync_projection_charge" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"user_id" text NOT NULL,
	"resume_id" text NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"queued_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp (3) with time zone,
	"completed_at" timestamp (3) with time zone,
	"last_error" text,
	CONSTRAINT "sync_projection_charge_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
ALTER TABLE "sync_projection_charge" ADD CONSTRAINT "sync_projection_charge_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sync_projection_charge_pending_idx" ON "sync_projection_charge" USING btree ("available_at","id") WHERE completed_at is null;--> statement-breakpoint
CREATE INDEX "sync_event_pendingProjection_idx" ON "sync_event" USING btree ("global_seq") WHERE projected_at is null and projection_failed_at is null;
--> statement-breakpoint

-- The previous TypeScript projector stamped child rows as successful without
-- materializing them because the tables have no user_id. Replay those events
-- through the parent-scoped SQL materializer during the cutover.
UPDATE sync_event
   SET projected_at = NULL, projection_attempts = 0,
       projection_failed_at = NULL, projection_error = NULL
 WHERE collection_id IN ('resumeExperienceBullet', 'resumeEducationBullet')
   AND projected_at IS NOT NULL;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION claim_projection_charges(p_limit integer DEFAULT 100)
RETURNS SETOF sync_projection_charge LANGUAGE plpgsql AS $$
BEGIN
  RETURN QUERY
  UPDATE sync_projection_charge
     SET attempts = attempts + 1,
         locked_until = now() + interval '2 minutes',
         updated_at = now()
   WHERE id IN (
     SELECT id
       FROM sync_projection_charge
      WHERE completed_at IS NULL
        AND available_at <= now()
        AND (locked_until IS NULL OR locked_until <= now())
      ORDER BY available_at, id
      LIMIT p_limit
      FOR UPDATE SKIP LOCKED
   )
  RETURNING *;
END $$;