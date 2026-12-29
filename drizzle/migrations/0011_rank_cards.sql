CREATE TABLE "rank_cards" (
	"guild_id" text NOT NULL,
	"user_id" text NOT NULL,
	"revision" integer NOT NULL,
	"theme" text NOT NULL,
	"accent" text,
	"background" "bytea",
	CONSTRAINT "rank_cards_guild_id_user_id_pk" PRIMARY KEY("guild_id","user_id"),
	CONSTRAINT "rank_background_size" CHECK (octet_length("rank_cards"."background") between 1 and 1048576),
	CONSTRAINT "rank_accent_valid" CHECK ("rank_cards"."accent" ~ '^#[A-Fa-f0-9]{6}$')
);
--> statement-breakpoint
ALTER TABLE "rank_cards" ADD CONSTRAINT "rank_cards_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;