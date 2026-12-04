ALTER TABLE "tournaments" ADD COLUMN "swiss_exit_at" smallint;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "swiss_decisive_best_of" smallint;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "swiss_tiebreak" varchar(8) DEFAULT 'h2h_mb' NOT NULL;