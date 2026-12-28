CREATE TABLE "automod_strikes" (
	"id" text PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"target_id" text NOT NULL,
	"simulated" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "moderation_cases" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "automod_strikes" ADD CONSTRAINT "automod_strikes_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "strike_target" ON "automod_strikes" USING btree ("guild_id","target_id","simulated","created_at");--> statement-breakpoint
CREATE INDEX "strike_expiry" ON "automod_strikes" USING btree ("expires_at");