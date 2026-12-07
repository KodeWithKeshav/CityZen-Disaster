-- ============================================================================
-- Post-Disaster Damage Intelligence -- core schema
-- ============================================================================
-- Run this against a FRESH Supabase/Postgres project. The existing CityZen
-- civic-complaint database (and its `complaints` table) is untouched by this
-- redesign -- the user is standing up a brand-new Supabase project for the
-- disaster-intelligence use case, and this file is its tracked migration
-- from day one (unlike the legacy `complaints` table, which was created
-- directly in the Supabase dashboard -- see backend/database/*.sql).
--
-- Domain model: a citizen-submitted `observation` is evidence ABOUT a
-- real-world `incident`. Multiple observations can describe the same
-- incident (see services/disaster/incidentConsolidation.js) -- the two are
-- never conflated: an incident's confidence grows as independent
-- observations corroborate it, but each original observation and its own
-- evidence is retained untouched, never discarded or merely re-counted
-- (research proposal, section 4: "Important distinction").
--
-- Flood-first, multi-hazard-ready: hazard_types below seeds the
-- flood-related categories as `active = true` and earthquake/cyclone/fire
-- categories as `active = false` (see 002_seed_data.sql), so later hazard
-- expansion is a data change, not a schema change.
--
-- Run 001 then 002 in order in the Supabase SQL editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto"; -- gen_random_uuid()

-- ----------------------------------------------------------------------------
-- hazard_types
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hazard_types (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  group_name TEXT NOT NULL CHECK (group_name IN ('flood', 'earthquake', 'cyclone', 'fire')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  -- 'geometry': a measurable footprint/depth can be estimated from a photo
  -- (e.g. a flooded road's waterline against a known reference) -- see
  -- services/potholeGeometryMath.js for the homography/depth technique this
  -- would generalize from. 'classification': severity comes from the AI
  -- classification tier only, no geometry pipeline built yet.
  severity_model TEXT NOT NULL DEFAULT 'classification' CHECK (severity_model IN ('geometry', 'classification')),
  -- Whether services/disaster/accessibilityIndex.js's Access-Loss Index
  -- applies to this hazard type (only hazards that can plausibly sever a
  -- route -- see that file's module doc).
  supports_isolation_index BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- users (citizen / admin / responder)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT,
  full_name TEXT,
  -- 'responder': a field officer whose review can move an observation to
  -- the human_reviewed evidence state (see observations.evidence_state).
  user_type TEXT NOT NULL DEFAULT 'citizen' CHECK (user_type IN ('citizen', 'admin', 'responder')),
  language TEXT DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- response_agencies / responders / hazard_type_agency_map
-- Generalizes the civic app's municipal-workforce tables (departments /
-- officers / category_department_map) from ULB departments to disaster
-- response agencies.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS response_agencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  agency_type TEXT NOT NULL CHECK (agency_type IN ('fire', 'medical', 'public_works', 'ndrf', 'police', 'ngo', 'utility')),
  contact_phone TEXT,
  contact_email TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS responders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  agency_id UUID REFERENCES response_agencies(id),
  designation TEXT,
  phone TEXT,
  email TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hazard_type_agency_map (
  hazard_type_code TEXT PRIMARY KEY REFERENCES hazard_types(code),
  agency_id UUID NOT NULL REFERENCES response_agencies(id)
);

-- ----------------------------------------------------------------------------
-- incidents (consolidated real-world damage event -- created on first
-- observation, see services/disaster/incidentConsolidation.js)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hazard_type_code TEXT NOT NULL REFERENCES hazard_types(code),

  centroid_latitude NUMERIC(10,7) NOT NULL,
  centroid_longitude NUMERIC(10,7) NOT NULL,

  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'assessed', 'responding', 'resolved')),

  -- Priority engine outputs -- see services/disaster/priorityEngine.js.
  -- Every *_basis column is a short human-readable string explaining where
  -- the value came from, or explicitly why it's null/unavailable -- never
  -- silently defaulted (proposal section 7: "the system should expose that
  -- uncertainty instead of silently treating missing information as zero
  -- risk").
  severity_score NUMERIC(4,3) CHECK (severity_score BETWEEN 0 AND 1),
  severity_label TEXT,
  severity_basis TEXT,

  evidence_confidence NUMERIC(4,3) CHECK (evidence_confidence BETWEEN 0 AND 1),
  evidence_confidence_basis TEXT,

  population_impact_estimate INT,
  population_impact_basis TEXT,
  -- true once an authorised reviewer has entered population_impact_estimate
  -- by hand (see services/disaster/populationImpact.js) -- distinguishes a
  -- real figure from the coarse area-density proxy.
  population_impact_manual_override BOOLEAN NOT NULL DEFAULT FALSE,

  critical_infrastructure JSONB,

  accessibility_isolation_score NUMERIC(4,3) CHECK (accessibility_isolation_score BETWEEN 0 AND 1),
  accessibility_basis TEXT,

  priority_score NUMERIC(4,3) CHECK (priority_score BETWEEN 0 AND 1),
  priority_tier TEXT CHECK (priority_tier IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'MINIMAL')),
  priority_breakdown JSONB,

  first_observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  observation_count INT NOT NULL DEFAULT 0,

  assigned_agency_id UUID REFERENCES response_agencies(id),
  response_status TEXT,
  resolution_notes TEXT,
  resolved_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_incidents_hazard_type ON incidents(hazard_type_code);
CREATE INDEX IF NOT EXISTS idx_incidents_priority_tier ON incidents(priority_tier);
CREATE INDEX IF NOT EXISTS idx_incidents_centroid ON incidents(centroid_latitude, centroid_longitude);
CREATE INDEX IF NOT EXISTS idx_incidents_last_observed_at ON incidents(last_observed_at);

-- ----------------------------------------------------------------------------
-- observations (one submitted report -- was the civic app's `complaints`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID REFERENCES users(id),

  hazard_type_code TEXT NOT NULL REFERENCES hazard_types(code),
  title TEXT,
  description TEXT,
  language TEXT DEFAULT 'en',

  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'merged', 'rejected')),

  -- Evidence provenance state machine -- see services/disaster/
  -- evidenceVerification.js and the proposal's explicit instruction (p.11):
  -- "The system should clearly label outputs as reported, AI-assessed,
  -- corroborated or human-reviewed. These states must not be conflated."
  -- reported: just submitted, nothing has verified it yet.
  -- ai_assessed: the SAM3 disaster workflow has run against its evidence.
  -- corroborated: an independent observation or external_corroboration row
  --   now supports the same incident.
  -- human_reviewed: an authorised responder has actually looked at it.
  evidence_state TEXT NOT NULL DEFAULT 'reported'
    CHECK (evidence_state IN ('reported', 'ai_assessed', 'corroborated', 'human_reviewed')),

  image_urls TEXT[],
  audio_url TEXT,

  location_latitude NUMERIC(10,7),
  location_longitude NUMERIC(10,7),
  location_accuracy_m NUMERIC(8,2),
  location_address TEXT,
  location_privacy_level TEXT NOT NULL DEFAULT 'exact' CHECK (location_privacy_level IN ('exact', 'street', 'area')),

  -- Camera-pose metadata, reused from the existing pothole-geometry capture
  -- flow (frontend DeviceTiltService) for any hazard type whose
  -- severity_model is 'geometry'.
  device_tilt_deg NUMERIC(5,2),
  device_heading_deg NUMERIC(5,2),

  verification_result JSONB,
  text_authenticity_score NUMERIC(3,2),
  integrity_flags JSONB,

  incident_id UUID REFERENCES incidents(id),

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_observations_incident_id ON observations(incident_id);
CREATE INDEX IF NOT EXISTS idx_observations_hazard_type ON observations(hazard_type_code);
CREATE INDEX IF NOT EXISTS idx_observations_location ON observations(location_latitude, location_longitude);
CREATE INDEX IF NOT EXISTS idx_observations_reporter ON observations(reporter_id);

-- ----------------------------------------------------------------------------
-- incident_evidence_log
-- Generalizes the civic app's hazard_measurements: one row per new evidence
-- event feeding an incident's severity/recency -- see
-- services/disaster/priorityEngine.js's severity and time_and_change
-- dimensions.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS incident_evidence_log (
  id BIGSERIAL PRIMARY KEY,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  observation_id UUID REFERENCES observations(id),
  measured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  severity_x NUMERIC(5,4) CHECK (severity_x BETWEEN 0 AND 1),
  trust_weight NUMERIC(3,2) NOT NULL DEFAULT 1.00 CHECK (trust_weight BETWEEN 0 AND 1),
  source TEXT NOT NULL CHECK (source IN ('citizen_report', 'duplicate_photo', 'officer_inspection', 'external_corroboration')),
  raw_payload JSONB,
  crop_phash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incident_evidence_log_incident_id ON incident_evidence_log(incident_id);
CREATE INDEX IF NOT EXISTS idx_incident_evidence_log_incident_measured_at ON incident_evidence_log(incident_id, measured_at);

-- ----------------------------------------------------------------------------
-- priority_history (audit trail of priority band changes -- same pattern as
-- the civic app's priority_history table)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS priority_history (
  id BIGSERIAL PRIMARY KEY,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  old_score NUMERIC(4,3),
  new_score NUMERIC(4,3) NOT NULL,
  old_tier TEXT,
  new_tier TEXT NOT NULL,
  reason TEXT,
  breakdown JSONB
);

CREATE INDEX IF NOT EXISTS idx_priority_history_incident_changed_at ON priority_history(incident_id, changed_at DESC);

-- ----------------------------------------------------------------------------
-- external_corroboration
-- Generalizes the civic app's complaint_social_signals (X/Twitter-only)
-- into a source-agnostic corroboration ledger: social posts, official
-- bulletins, or a matched disaster_alerts row.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS external_corroboration (
  id BIGSERIAL PRIMARY KEY,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  external_ref TEXT,
  excerpt TEXT,
  url TEXT,
  match_score NUMERIC(4,3) CHECK (match_score BETWEEN 0 AND 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_external_corroboration_incident_id ON external_corroboration(incident_id);

-- ----------------------------------------------------------------------------
-- disaster_alerts (real-time feed -- see services/disaster/alerts/*)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS disaster_alerts (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('open-meteo', 'usgs', 'gdacs')),
  alert_type TEXT NOT NULL,
  severity TEXT,
  title TEXT NOT NULL,
  description TEXT,
  latitude NUMERIC(10,7),
  longitude NUMERIC(10,7),
  radius_km NUMERIC(8,2),
  event_time TIMESTAMPTZ,
  raw_payload JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  -- Dedupe key so a poller re-run doesn't insert the same upstream event
  -- twice (USGS feature id, GDACS eventid/episodeid, or a derived
  -- date+location key for weather alerts -- see each alerts/*.js adapter).
  external_id TEXT
);

-- A plain UNIQUE constraint, not a partial index: Postgres already treats
-- NULL as distinct from NULL for uniqueness purposes, so rows with no
-- external_id are never deduped against each other either way -- and a
-- plain constraint (unlike a partial index) is what `ON CONFLICT
-- (source, external_id)` in alertsPoller.js's upsert() can actually target.
ALTER TABLE disaster_alerts ADD CONSTRAINT disaster_alerts_source_external_id_key UNIQUE (source, external_id);
CREATE INDEX IF NOT EXISTS idx_disaster_alerts_event_time ON disaster_alerts(event_time DESC);
CREATE INDEX IF NOT EXISTS idx_disaster_alerts_location ON disaster_alerts(latitude, longitude);

-- ----------------------------------------------------------------------------
-- observation_confirmations ("I can confirm this" -- renamed vote table)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS observation_confirmations (
  id BIGSERIAL PRIMARY KEY,
  observation_id UUID NOT NULL REFERENCES observations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id),
  device_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_observation_confirmations_user
  ON observation_confirmations(observation_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_observation_confirmations_device
  ON observation_confirmations(observation_id, device_id) WHERE device_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- incident_feedback (renamed complaint_feedback)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS incident_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  rating INT CHECK (rating BETWEEN 1 AND 5),
  feedback_text TEXT,
  improvement_suggestions TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
