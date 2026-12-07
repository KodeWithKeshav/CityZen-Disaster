-- ============================================================================
-- Flood Environmental Intelligence: retention/impact columns + watch points
-- ============================================================================
-- Backs services/disaster/floodEnvironment/* -- a Flood Retention Index
-- (real local slope from NASA SRTM via Open-Elevation/OpenTopography + live
-- soil-saturation and recent rainfall from NASA POWER) and a derived Flood
-- Impact Severity Tier, computed for flood-group incidents and for
-- admin-curated "watch points" (known-vulnerable localities tracked ahead
-- of an incoming storm/cyclone alert -- see services/disaster/alerts/
-- alertsPoller.js's extended tick and routes/disaster/floodIntelligence.js).
--
-- Every *_basis column follows this project's existing convention (see
-- 001_core_schema.sql's incidents table): never silently null/zero without
-- an explanation -- the basis JSON always states which inputs were used or
-- why a value is unavailable.

ALTER TABLE incidents
  ADD COLUMN IF NOT EXISTS retention_index NUMERIC(4,3) CHECK (retention_index BETWEEN 0 AND 1),
  ADD COLUMN IF NOT EXISTS retention_tier TEXT CHECK (retention_tier IN ('quick', 'moderate', 'slow', 'prolonged')),
  ADD COLUMN IF NOT EXISTS retention_basis JSONB,
  ADD COLUMN IF NOT EXISTS impact_severity_tier TEXT CHECK (impact_severity_tier IN ('low', 'moderate', 'severe', 'critical')),
  ADD COLUMN IF NOT EXISTS impact_severity_basis JSONB,
  ADD COLUMN IF NOT EXISTS environmental_intel_computed_at TIMESTAMPTZ;

-- ----------------------------------------------------------------------------
-- flood_watch_points -- admin-curated known-vulnerable localities, refreshed
-- on demand and automatically whenever a GDACS flood/cyclone alert lands
-- nearby (alertsPoller.js), so the admin map can show "what's most at risk"
-- ahead of a storm even where no citizen observation exists yet.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS flood_watch_points (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  latitude NUMERIC(10,7) NOT NULL,
  longitude NUMERIC(10,7) NOT NULL,
  notes TEXT,
  created_by UUID REFERENCES users(id),

  retention_index NUMERIC(4,3) CHECK (retention_index BETWEEN 0 AND 1),
  retention_tier TEXT CHECK (retention_tier IN ('quick', 'moderate', 'slow', 'prolonged')),
  retention_basis JSONB,
  last_computed_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_flood_watch_points_location ON flood_watch_points(latitude, longitude);
