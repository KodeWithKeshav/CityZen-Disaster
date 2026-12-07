-- ============================================================================
-- Disable Row Level Security on the disaster-intelligence schema.
-- ============================================================================
-- Supabase now auto-enables RLS (with zero policies) on every table created
-- via the SQL editor, which silently returns 0 rows to the anon/publishable
-- key instead of erroring. This app enforces authorization at the Express/JWT
-- layer (see backend/middleware/auth.js), not via Postgres RLS -- the backend
-- is the only thing holding this project's key, and it is never shipped to a
-- browser or mobile client. Run this after 001_core_schema.sql and
-- 002_seed_data.sql if your anon key sees empty tables that the Supabase
-- Table Editor shows as populated.

ALTER TABLE hazard_types              DISABLE ROW LEVEL SECURITY;
ALTER TABLE users                      DISABLE ROW LEVEL SECURITY;
ALTER TABLE response_agencies          DISABLE ROW LEVEL SECURITY;
ALTER TABLE responders                 DISABLE ROW LEVEL SECURITY;
ALTER TABLE hazard_type_agency_map     DISABLE ROW LEVEL SECURITY;
ALTER TABLE incidents                  DISABLE ROW LEVEL SECURITY;
ALTER TABLE observations               DISABLE ROW LEVEL SECURITY;
ALTER TABLE incident_evidence_log      DISABLE ROW LEVEL SECURITY;
ALTER TABLE priority_history           DISABLE ROW LEVEL SECURITY;
ALTER TABLE external_corroboration     DISABLE ROW LEVEL SECURITY;
ALTER TABLE disaster_alerts            DISABLE ROW LEVEL SECURITY;
ALTER TABLE observation_confirmations  DISABLE ROW LEVEL SECURITY;
ALTER TABLE incident_feedback          DISABLE ROW LEVEL SECURITY;
