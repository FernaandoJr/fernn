CREATE TYPE "public"."moderation_action" AS ENUM('ban', 'unban', 'kick', 'timeout', 'untimeout', 'nickname', 'warn', 'clearwarnings', 'clear', 'lock', 'unlock', 'slowmode');--> statement-breakpoint
CREATE TYPE "public"."case_status" AS ENUM('pending', 'done', 'failed', 'unknown');--> statement-breakpoint
CREATE TABLE "moderation_cases" (
	"id" text PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"moderator_id" text NOT NULL,
	"target_id" text NOT NULL,
	"action" "moderation_action" NOT NULL,
	"reason" text NOT NULL,
	"seconds" integer,
	"detail" text,
	"reversed_by" text,
	"status" "case_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_ids_valid" CHECK ("moderation_cases"."id" ~ '^[1-9][0-9]{16,19}$' and "moderation_cases"."moderator_id" ~ '^[1-9][0-9]{16,19}$' and "moderation_cases"."target_id" ~ '^[1-9][0-9]{16,19}$')
);
--> statement-breakpoint
ALTER TABLE "guild_settings" ADD COLUMN "log_channel_id" text;--> statement-breakpoint
ALTER TABLE "moderation_cases" ADD CONSTRAINT "moderation_cases_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "moderation_history" ON "moderation_cases" USING btree ("guild_id","created_at");--> statement-breakpoint
CREATE INDEX "moderation_target" ON "moderation_cases" USING btree ("guild_id","target_id","action");--> statement-breakpoint
CREATE UNIQUE INDEX "moderation_active_lock" ON "moderation_cases" USING btree ("guild_id","target_id") WHERE "action"='lock' and "status"='done' and "reversed_by" is null;