CREATE TABLE "xp_daily" (
	"guild_id" text NOT NULL,
	"user_id" text NOT NULL,
	"day" integer NOT NULL,
	"chat" integer NOT NULL,
	"voice" integer NOT NULL,
	"adjustment" bigint NOT NULL,
	"total" bigint NOT NULL,
	CONSTRAINT "xp_daily_guild_id_user_id_day_pk" PRIMARY KEY("guild_id","user_id","day")
);
--> statement-breakpoint
ALTER TABLE "xp_daily" ADD CONSTRAINT "xp_daily_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;