CREATE TABLE "raid_incidents" (
	"guild_id" text PRIMARY KEY NOT NULL,
	"id" text NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"retry_at" timestamp with time zone,
	"locks" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "raid_incidents" ADD CONSTRAINT "raid_incidents_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "raid_expiry" ON "raid_incidents" USING btree ("until");