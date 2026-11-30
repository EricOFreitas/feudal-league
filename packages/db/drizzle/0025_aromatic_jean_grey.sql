CREATE TABLE "stored_replays" (
	"match_id" bigint PRIMARY KEY NOT NULL,
	"profile_id" integer,
	"bytes" integer,
	"stored_at" timestamp with time zone,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"last_try_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "stored_replays" ADD CONSTRAINT "stored_replays_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;