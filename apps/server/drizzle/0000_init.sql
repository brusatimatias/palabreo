CREATE TYPE "public"."overlay_layout" AS ENUM('full', 'compact');--> statement-breakpoint
CREATE TYPE "public"."platform" AS ENUM('twitch', 'kick', 'dev');--> statement-breakpoint
CREATE TABLE "boards" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "boards_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"seed" text NOT NULL,
	"display_letters" text NOT NULL,
	"length" smallint NOT NULL,
	"answers" jsonb NOT NULL,
	"difficulty" smallint NOT NULL,
	CONSTRAINT "boards_seed_unique" UNIQUE("seed"),
	CONSTRAINT "boards_length_range" CHECK ("boards"."length" between 6 and 9)
);
--> statement-breakpoint
CREATE TABLE "game_sessions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "game_sessions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"streamer_id" uuid NOT NULL,
	"region" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"max_level" smallint DEFAULT 1 NOT NULL,
	"total_words" integer DEFAULT 0 NOT NULL,
	"players_count" integer DEFAULT 0 NOT NULL,
	"snapshot" jsonb
);
--> statement-breakpoint
CREATE TABLE "played_boards" (
	"streamer_id" uuid NOT NULL,
	"board_id" integer NOT NULL,
	"played_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "played_boards_streamer_id_board_id_pk" PRIMARY KEY("streamer_id","board_id")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"streamer_id" uuid PRIMARY KEY NOT NULL,
	"round_seconds" smallint DEFAULT 120 NOT NULL,
	"goal_percent" smallint DEFAULT 60 NOT NULL,
	"lock_seconds" smallint DEFAULT 15 NOT NULL,
	"dictionary_region" text DEFAULT 'general' NOT NULL,
	"overlay_layout" "overlay_layout" DEFAULT 'full' NOT NULL,
	"sound_enabled" boolean DEFAULT true NOT NULL,
	CONSTRAINT "settings_round_seconds_range" CHECK ("settings"."round_seconds" between 60 and 300),
	CONSTRAINT "settings_goal_percent_range" CHECK ("settings"."goal_percent" between 30 and 100),
	CONSTRAINT "settings_lock_seconds_range" CHECK ("settings"."lock_seconds" between 0 and 60)
);
--> statement-breakpoint
CREATE TABLE "streamers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"platform" "platform" NOT NULL,
	"platform_user_id" text NOT NULL,
	"login" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"access_token" text,
	"refresh_token" text,
	"token_expires_at" timestamp with time zone,
	"overlay_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "streamers_overlay_token_unique" UNIQUE("overlay_token"),
	CONSTRAINT "streamers_platform_user_unique" UNIQUE("platform","platform_user_id")
);
--> statement-breakpoint
CREATE TABLE "words" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "words_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"normalized" text NOT NULL,
	"display" text NOT NULL,
	"regions" integer NOT NULL,
	"frequency" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "words_normalized_unique" UNIQUE("normalized")
);
--> statement-breakpoint
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_streamer_id_streamers_id_fk" FOREIGN KEY ("streamer_id") REFERENCES "public"."streamers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "played_boards" ADD CONSTRAINT "played_boards_streamer_id_streamers_id_fk" FOREIGN KEY ("streamer_id") REFERENCES "public"."streamers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "played_boards" ADD CONSTRAINT "played_boards_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_streamer_id_streamers_id_fk" FOREIGN KEY ("streamer_id") REFERENCES "public"."streamers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "boards_length_index" ON "boards" USING btree ("length");--> statement-breakpoint
CREATE INDEX "game_sessions_streamer_id_started_at_index" ON "game_sessions" USING btree ("streamer_id","started_at");--> statement-breakpoint
CREATE INDEX "played_boards_streamer_id_played_at_index" ON "played_boards" USING btree ("streamer_id","played_at");