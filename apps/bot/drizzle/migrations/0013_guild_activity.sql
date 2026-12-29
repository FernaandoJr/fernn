CREATE TABLE "guild_activity" (
	"guild_id" text NOT NULL,
	"day" integer NOT NULL,
	"messages" integer DEFAULT 0 NOT NULL,
	"joins" integer DEFAULT 0 NOT NULL,
	"leaves" integer DEFAULT 0 NOT NULL,
	"voice_entries" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "guild_activity_guild_id_day_pk" PRIMARY KEY("guild_id","day")
);
--> statement-breakpoint
ALTER TABLE "guild_activity" ADD CONSTRAINT "guild_activity_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;