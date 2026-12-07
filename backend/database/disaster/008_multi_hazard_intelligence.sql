-- ============================================================================
-- Multi-Hazard Intelligence: Network Cut-Set Isolation (#2), Seismic ShakeMap
-- & Aftershock Collapse Risk (#3), Cascading Landslide / Pavement Washout (#5),
-- and Cross-Hazard Utility-Environment Cascades (#7).
-- ============================================================================
-- Run after 007_flood_intelligence_novelty.sql in the Supabase SQL editor.
-- Every JSONB column preserves the project's explicit-uncertainty contract:
-- { available: boolean, ..., basis / reason } -- missing signals are never
-- silently zeroed.
--
-- Feature #1 (Information Dark-Zone Detector) is computed dynamically from
-- disaster_alerts + flood_watch_points + observations + IODA/area exposure via
-- GET /api/disaster/intel/dark-zones (no extra table needed).

ALTER TABLE incidents
  ADD COLUMN IF NOT EXISTS network_isolation_intel JSONB,
  ADD COLUMN IF NOT EXISTS seismic_risk_intel JSONB,
  ADD COLUMN IF NOT EXISTS landslide_washout_intel JSONB,
  ADD COLUMN IF NOT EXISTS compound_cascades JSONB,
  ADD COLUMN IF NOT EXISTS multi_hazard_intel_computed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_incidents_multi_hazard_computed
  ON incidents(multi_hazard_intel_computed_at);
