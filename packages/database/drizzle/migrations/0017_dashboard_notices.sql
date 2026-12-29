CREATE TABLE "dashboard_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guild_id" text NOT NULL,
	"event_key" text NOT NULL,
	"section" text NOT NULL,
	"code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "dashboard_notice_reads" (
	"notice_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dashboard_notice_reads_notice_id_actor_id_pk" PRIMARY KEY("notice_id","actor_id")
);
--> statement-breakpoint
ALTER TABLE "dashboard_notices" ADD CONSTRAINT "dashboard_notices_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_notice_reads" ADD CONSTRAINT "dashboard_notice_reads_notice_id_dashboard_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."dashboard_notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dashboard_open_event" ON "dashboard_notices" USING btree ("guild_id","event_key") WHERE "dashboard_notices"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "dashboard_notice_history" ON "dashboard_notices" USING btree ("guild_id","created_at","id");--> statement-breakpoint
CREATE INDEX "dashboard_notice_expiry" ON "dashboard_notices" USING btree ("last_seen");