-- One row per *actual* severity reading of an open hazard -- the piece that
-- was missing for any time-aware priority: previously a second citizen
-- photo of an already-reported pothole only ever added an upvote
-- (services/voteService.js castUpvote, called from the duplicate branch in
-- routes/complaints.js) and the new photo's measurement was discarded.
--
-- Run this manually in the Supabase SQL editor for your project -- same
-- ad-hoc pattern as every other file in this database/ folder (complaints
-- was created directly in the Supabase dashboard, not via tracked
-- migrations).
--
-- Backing feature: services/dynamicPriority/trendFilter.js (the forecast
-- that consumes this history) + services/potholeGeometryService.js (which
-- now writes a row here every time it successfully estimates geometry,
-- whether that's the complaint's first photo or a later duplicate photo).

CREATE TABLE IF NOT EXISTS hazard_measurements (
  id BIGSERIAL PRIMARY KEY,
  complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  measured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Severity index in (0,1) -- see services/dynamicPriority/severityIndex.js
  -- for how each hazard class derives this (geometry bands for measurable
  -- growing hazards, elapsed-time functions for chronic/transient ones).
  severity_x NUMERIC(5,4) NOT NULL CHECK (severity_x >= 0 AND severity_x <= 1),

  -- Measurement trust/reliability (0-1) -- NOT a priority weight. Reuses
  -- services/potholeGeometryMath.js's geometry_confidence for geometry-
  -- derived readings; 1.0 for an officer inspection; see
  -- services/dynamicPriority/severityIndex.js for other sources.
  trust_rho NUMERIC(3,2) NOT NULL DEFAULT 1.00 CHECK (trust_rho >= 0 AND trust_rho <= 1),

  source TEXT NOT NULL DEFAULT 'initial_report'
    CHECK (source IN ('initial_report', 'duplicate_photo', 'officer_inspection')),

  -- What the severity_x above was actually derived from, for audit/debugging
  -- (e.g. {areaCm2, depthCm, geometryMethod} for a geometry reading).
  raw_payload JSONB,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hazard_measurements_complaint_id
  ON hazard_measurements(complaint_id);

CREATE INDEX IF NOT EXISTS idx_hazard_measurements_complaint_measured_at
  ON hazard_measurements(complaint_id, measured_at);
