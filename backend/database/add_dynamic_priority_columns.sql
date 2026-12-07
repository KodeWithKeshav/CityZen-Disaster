-- Adds the per-complaint state the dynamic priority recompute job needs to
-- carry between ticks (services/dynamicPriority/recomputeJob.js). The
-- trend filter's level/slope/variance state has to persist somewhere
-- between cron runs -- it's cheaper and simpler to keep it on the
-- complaint row itself than a separate table, since there's exactly one
-- live filter state per open complaint.
--
-- Run this manually in the Supabase SQL editor for your project -- same
-- ad-hoc pattern as every other file in this database/ folder.

ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS dynamic_state JSONB,
  ADD COLUMN IF NOT EXISTS dynamic_priority_computed_at TIMESTAMPTZ;
