CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" text NOT NULL,
	"scope" text NOT NULL,
	"object_id" text NOT NULL,
	"sha256" text NOT NULL,
	"mime" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"frames" integer NOT NULL,
	"state" text DEFAULT 'ready' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_assets_object_id_unique" UNIQUE("object_id"),
	CONSTRAINT "media_size" CHECK ("media_assets"."size_bytes" BETWEEN 512 AND 5242880 AND ("media_assets"."scope" NOT LIKE 'rank:%' OR "media_assets"."size_bytes"<=1048576)),
	CONSTRAINT "media_state" CHECK ("media_assets"."state" IN ('ready','deleting'))
);
--> statement-breakpoint
CREATE TABLE "media_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" text NOT NULL,
	"actor" text NOT NULL,
	"purpose" text NOT NULL,
	"revision" integer NOT NULL,
	"status" text DEFAULT 'issued' NOT NULL,
	"asset_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "icon_files" ALTER COLUMN "bytes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "guild_settings" ADD COLUMN "welcome_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "guild_settings" ADD COLUMN "farewell_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "icon_files" ADD COLUMN "asset_id" uuid;--> statement-breakpoint
ALTER TABLE "rank_cards" ADD COLUMN "background_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "media_uploads" ADD CONSTRAINT "media_uploads_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_uploads" ADD CONSTRAINT "media_uploads_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "media_content" ON "media_assets" USING btree ("guild_id","scope","sha256");--> statement-breakpoint
CREATE INDEX "media_upload_expiry" ON "media_uploads" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "media_upload_owner" ON "media_uploads" USING btree ("actor","created_at");--> statement-breakpoint
ALTER TABLE "guild_settings" ADD CONSTRAINT "guild_settings_welcome_asset_id_media_assets_id_fk" FOREIGN KEY ("welcome_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guild_settings" ADD CONSTRAINT "guild_settings_farewell_asset_id_media_assets_id_fk" FOREIGN KEY ("farewell_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "icon_files" ADD CONSTRAINT "icon_files_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rank_cards" ADD CONSTRAINT "rank_cards_background_asset_id_media_assets_id_fk" FOREIGN KEY ("background_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE no action ON UPDATE no action;