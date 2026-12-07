-- Reverts alter_social_signals_table_for_trusted_sources.sql (the
-- now-removed trustworthy media evidence collector). complaint_social_signals
-- itself predates that work and is left in place; only the two columns
-- added for it are dropped here.
ALTER TABLE complaint_social_signals
  DROP COLUMN IF EXISTS source_type,
  DROP COLUMN IF EXISTS source_domain;

DROP INDEX IF EXISTS idx_social_signals_source_domain;
