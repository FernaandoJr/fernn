CREATE TABLE "voice_rooms" (
	"channel_id" text PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"hub_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"access" jsonb NOT NULL,
	CONSTRAINT "room_is_not_hub" CHECK ("voice_rooms"."channel_id" <> "voice_rooms"."hub_id")
);
--> statement-breakpoint
ALTER TABLE "voice_rooms" ADD CONSTRAINT "voice_rooms_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "voice_rooms_guild" ON "voice_rooms" USING btree ("guild_id");