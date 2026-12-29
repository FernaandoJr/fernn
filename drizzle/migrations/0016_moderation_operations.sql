ALTER TABLE "moderation_cases" ADD COLUMN "operation_id" uuid;--> statement-breakpoint
ALTER TABLE "moderation_cases" ADD COLUMN "requested_minutes" integer;--> statement-breakpoint
ALTER TABLE "moderation_cases" ADD COLUMN "notification_failed" boolean;--> statement-breakpoint
CREATE UNIQUE INDEX "moderation_web_operation" ON "moderation_cases" USING btree ("guild_id","moderator_id","operation_id");