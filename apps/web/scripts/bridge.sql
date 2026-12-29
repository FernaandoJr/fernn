BEGIN;
DO $$ BEGIN
  IF current_database() <> 'fernn_dev' THEN RAISE EXCEPTION 'Wrong database'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS bridge;
CREATE TABLE IF NOT EXISTS bridge.requests (
 id uuid PRIMARY KEY, actor text NOT NULL, guild text NOT NULL, action jsonb NOT NULL,
 created timestamptz NOT NULL DEFAULT now(), claimed boolean NOT NULL DEFAULT false, response jsonb,
 CHECK (octet_length(action::text) <= 65536)
);
-- Upgrade existing installations in the same transaction.
ALTER TABLE bridge.requests DROP CONSTRAINT IF EXISTS requests_action_check,
 ADD CONSTRAINT requests_action_check CHECK (octet_length(action::text) <= 65536);
CREATE INDEX IF NOT EXISTS request_time ON bridge.requests(created);
CREATE TABLE IF NOT EXISTS bridge.heartbeat (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 seen timestamptz NOT NULL DEFAULT now(), guilds text[] NOT NULL
);
GRANT USAGE ON SCHEMA bridge TO fernn_dev_app,fernn_dev_web;
GRANT SELECT, DELETE, UPDATE (claimed,response) ON bridge.requests TO fernn_dev_app;
GRANT SELECT, INSERT, UPDATE ON bridge.heartbeat TO fernn_dev_app;
GRANT SELECT ON bridge.heartbeat TO fernn_dev_web;
GRANT INSERT(id,actor,guild,action), SELECT(id,response,actor,created) ON bridge.requests TO fernn_dev_web;
COMMIT;
