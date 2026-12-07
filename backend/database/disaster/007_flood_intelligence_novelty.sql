-- ============================================================================
-- Flood intelligence novelty additions: compound-event risk, isolation-
-- duration compounding, and the retention-index validation loop.
-- ============================================================================
-- See services/disaster/floodEnvironment/compoundEventRisk.js, the
-- extended-isolation-risk rule in routes/disaster/observations.js, and
-- routes/disaster/incidents.js's resolve handler / routes/disaster/
-- floodIntelligence.js's GET /validation.

ALTER TABLE incidents
  ADD COLUMN IF NOT EXISTS compound_event_risk BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS compound_event_basis JSONB,
  ADD COLUMN IF NOT EXISTS extended_isolation_risk BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS extended_isolation_basis TEXT;

-- ----------------------------------------------------------------------------
-- retention_validation_log -- one row per resolved incident that had a
-- predicted retention tier, comparing the predicted tier's documented
-- expected drain-time band (floodRetentionConfig.EXPECTED_DRAIN_HOURS,
-- an engineering default) against the actually observed drain time
-- (resolved_at - first_observed_at). This is what would let a future pass
-- replace the engineering-default bands with fitted/calibrated ones.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS retention_validation_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  predicted_tier TEXT NOT NULL CHECK (predicted_tier IN ('quick', 'moderate', 'slow', 'prolonged')),
  predicted_index NUMERIC(4,3),
  actual_drain_hours NUMERIC(8,2) NOT NULL,
  within_expected_band BOOLEAN NOT NULL,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_retention_validation_log_incident ON retention_validation_log(incident_id);
CREATE INDEX IF NOT EXISTS idx_retention_validation_log_tier ON retention_validation_log(predicted_tier);
