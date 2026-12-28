CREATE TABLE "audit_events" (
	"guild_id" text NOT NULL,
	"id" text NOT NULL,
	"category" text NOT NULL,
	"action" text NOT NULL,
	"actor_id" text,
	"target_id" text,
	"body" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "audit_events_guild_id_id_pk" PRIMARY KEY("guild_id","id")
);
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_guild_id_guilds_id_fk" FOREIGN KEY ("guild_id") REFERENCES "public"."guilds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_recent" ON "audit_events" USING btree ("guild_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_actor" ON "audit_events" USING btree ("guild_id","actor_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_target" ON "audit_events" USING btree ("guild_id","target_id","created_at");