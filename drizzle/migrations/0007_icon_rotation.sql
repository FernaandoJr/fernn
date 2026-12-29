CREATE TABLE "icon_files" (
	"guild_id" text NOT NULL,
	"id" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	CONSTRAINT "icon_files_guild_id_id_pk" PRIMARY KEY("guild_id","id"),
	CONSTRAINT "icon_size" CHECK (octet_length("icon_files"."bytes") between 1 and 5242880)
);
--> statement-breakpoint
CREATE TABLE "icon_rotations" (
	"guild_id" text PRIMARY KEY NOT NULL,
	"revision" integer NOT NULL,
	"state" jsonb NOT NULL,
	"due_at" timestamp with time zone,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "icon_files" ADD CONSTRAINT "icon_files_guild_id_icon_rotations_guild_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."icon_rotations"("guild_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "icon_rotations" ADD CONSTRAINT "icon_rotations_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "icon_due" ON "icon_rotations" USING btree ("due_at");