-- Contract only after the migration tool has read back every private object.
LOCK TABLE guild_settings, rank_cards, icon_files IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM guild_settings WHERE welcome_banner IS NOT NULL OR farewell_banner IS NOT NULL
  OR (automation->'welcome'->>'image' LIKE 'attachment://%' AND welcome_asset_id IS NULL)
  OR (automation->'farewell'->>'image' LIKE 'attachment://%' AND farewell_asset_id IS NULL))
 OR EXISTS (SELECT 1 FROM rank_cards WHERE background IS NOT NULL)
 OR EXISTS (SELECT 1 FROM icon_files WHERE bytes IS NOT NULL OR asset_id IS NULL)
 THEN RAISE EXCEPTION 'Run the verified Fernn media transfer before retiring legacy images';
 END IF;
END $$;--> statement-breakpoint
ALTER TABLE "icon_files" DROP CONSTRAINT "icon_size";--> statement-breakpoint
ALTER TABLE "rank_cards" DROP CONSTRAINT "rank_background_size";--> statement-breakpoint
ALTER TABLE "icon_files" ALTER COLUMN "asset_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "guild_settings" DROP COLUMN "welcome_banner";--> statement-breakpoint
ALTER TABLE "guild_settings" DROP COLUMN "farewell_banner";--> statement-breakpoint
ALTER TABLE "icon_files" DROP COLUMN "bytes";--> statement-breakpoint
ALTER TABLE "rank_cards" DROP COLUMN "background";