-- ============================================================================
-- Fix disaster_alerts dedupe key: partial index -> real UNIQUE constraint.
-- ============================================================================
-- 001_core_schema.sql originally created a *partial* unique index
-- (`... WHERE external_id IS NOT NULL`). Postgres cannot match
-- `ON CONFLICT (source, external_id)` (what alertsPoller.js's upsert() uses)
-- against a partial index unless the same WHERE predicate is repeated in the
-- ON CONFLICT clause -- which supabase-js's .upsert() does not do. Symptom:
-- every alerts-poll tick failed with "there is no unique or exclusion
-- constraint matching the ON CONFLICT specification".
--
-- A plain UNIQUE constraint fixes this with no behaviour change: Postgres
-- already treats NULL as distinct from NULL for uniqueness, so rows with no
-- external_id were never deduped against each other under the old partial
-- index either.

DROP INDEX IF EXISTS idx_disaster_alerts_source_external_id;
ALTER TABLE disaster_alerts ADD CONSTRAINT disaster_alerts_source_external_id_key UNIQUE (source, external_id);
