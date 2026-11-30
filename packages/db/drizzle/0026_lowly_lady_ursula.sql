CREATE TABLE "clan_members" (
	"clan_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"source" varchar(8) DEFAULT 'game' NOT NULL,
	"game_rank" smallint,
	"added_by_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clan_members_clan_id_player_id_pk" PRIMARY KEY("clan_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "clan_weekly_ranks" (
	"clan_id" integer NOT NULL,
	"week_start" date NOT NULL,
	"mode" varchar(8) NOT NULL,
	"player_id" integer NOT NULL,
	"position" smallint NOT NULL,
	"rating" integer NOT NULL,
	"highest_rating" integer NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clan_weekly_ranks_clan_id_week_start_mode_player_id_pk" PRIMARY KEY("clan_id","week_start","mode","player_id")
);
--> statement-breakpoint
CREATE TABLE "clans" (
	"id" serial PRIMARY KEY NOT NULL,
	"game_clan_id" integer NOT NULL,
	"slug" varchar(40) NOT NULL,
	"name" text NOT NULL,
	"full_name" text,
	"description" text,
	"game_member_count" integer DEFAULT 0 NOT NULL,
	"activity_days" smallint DEFAULT 90,
	"added_by_ip_hash" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"roster_synced_at" timestamp with time zone,
	"ratings_synced_at" timestamp with time zone,
	"missing_since" timestamp with time zone,
	"last_sync_error" text,
	CONSTRAINT "clans_game_clan_id_unique" UNIQUE("game_clan_id"),
	CONSTRAINT "clans_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "clan_members" ADD CONSTRAINT "clan_members_clan_id_clans_id_fk" FOREIGN KEY ("clan_id") REFERENCES "public"."clans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_members" ADD CONSTRAINT "clan_members_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_members" ADD CONSTRAINT "clan_members_added_by_user_id_users_id_fk" FOREIGN KEY ("added_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_weekly_ranks" ADD CONSTRAINT "clan_weekly_ranks_clan_id_clans_id_fk" FOREIGN KEY ("clan_id") REFERENCES "public"."clans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clan_weekly_ranks" ADD CONSTRAINT "clan_weekly_ranks_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clan_members_player_idx" ON "clan_members" USING btree ("player_id");