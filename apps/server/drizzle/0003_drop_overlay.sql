ALTER TABLE "streamers" DROP CONSTRAINT "streamers_overlay_token_unique";--> statement-breakpoint
ALTER TABLE "settings" DROP COLUMN "overlay_layout";--> statement-breakpoint
ALTER TABLE "streamers" DROP COLUMN "overlay_token";--> statement-breakpoint
DROP TYPE "public"."overlay_layout";