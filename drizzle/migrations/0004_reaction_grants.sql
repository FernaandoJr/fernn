CREATE TABLE "reaction_grants" (
	"guild_id" text NOT NULL,
	"message_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role_id" text NOT NULL,
	CONSTRAINT "reaction_grants_guild_id_message_id_user_id_role_id_pk" PRIMARY KEY("guild_id","message_id","user_id","role_id")
);
--> statement-breakpoint
ALTER TABLE "reaction_grants" ADD CONSTRAINT "reaction_grants_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;