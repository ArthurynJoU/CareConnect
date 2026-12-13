-- Adds the sessions table to an existing CareConnect database (no need to recreate it).
-- Same lines as section 18 in careconnect_schema.sql. Safe to run twice.
-- Run in backend/:  docker exec -i careconnect-db psql -U careconnect -d careconnect < add_sessions.sql
CREATE TABLE IF NOT EXISTS sessions (
                          token_hash TEXT        PRIMARY KEY,
                          user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                          expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions (user_id);
