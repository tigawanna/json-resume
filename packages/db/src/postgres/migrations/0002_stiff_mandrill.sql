ALTER TABLE "sync_event" ADD COLUMN "projection_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_event" ADD COLUMN "projection_failed_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "sync_event" ADD COLUMN "projection_error" text;--> statement-breakpoint
CREATE INDEX "sync_event_projectionFailedAt_idx" ON "sync_event" USING btree ("projection_failed_at");