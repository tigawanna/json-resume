ALTER TABLE "sync_event" ALTER COLUMN "payload" SET DATA TYPE jsonb USING "payload"::jsonb;
