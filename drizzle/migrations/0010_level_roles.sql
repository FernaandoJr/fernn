CREATE TABLE "xp_members" (
	"guild_id" text NOT NULL,
	"user_id" text NOT NULL,
	"total" bigint DEFAULT 0 NOT NULL,
	"day" integer DEFAULT 0 NOT NULL,
	"earned" integer DEFAULT 0 NOT NULL,
	"last_chat" timestamp with time zone,
	"last_voice" timestamp with time zone,
	"grants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sync_at" timestamp with time zone,
	CONSTRAINT "xp_members_guild_id_user_id_pk" PRIMARY KEY("guild_id","user_id"),
	CONSTRAINT "xp_nonnegative" CHECK ("xp_members"."total" >= 0 and "xp_members"."earned" >= 0)
);
--> statement-breakpoint
CREATE TABLE "xp_roles" (
	"guild_id" text NOT NULL,
	"level" integer NOT NULL,
	"role_id" text NOT NULL,
	"name" text NOT NULL,
	"color" integer NOT NULL,
	CONSTRAINT "xp_roles_guild_id_level_pk" PRIMARY KEY("guild_id","level"),
	CONSTRAINT "xp_roles_role_id_unique" UNIQUE("role_id")
);
--> statement-breakpoint
ALTER TABLE "xp_members" ADD CONSTRAINT "xp_members_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "xp_roles" ADD CONSTRAINT "xp_roles_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "xp_rank" ON "xp_members" USING btree ("guild_id","total");--> statement-breakpoint
CREATE INDEX "xp_sync" ON "xp_members" USING btree ("sync_at");