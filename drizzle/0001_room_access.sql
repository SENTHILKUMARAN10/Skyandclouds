ALTER TABLE rooms ADD COLUMN host_id text;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN locked integer DEFAULT 0 NOT NULL;
