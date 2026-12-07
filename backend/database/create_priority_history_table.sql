-- Audit trail of priority-band changes made by the dynamic priority
-- recompute job (services/dynamicPriority/recomputeJob.js). Previously
-- nothing like this existed anywhere in the codebase (no status_history /
-- audit_log table) -- a complaint's priority_score could only ever be seen
-- at its current value, with no record of how or why it moved.
--
-- Run this manually in the Supabase SQL editor for your project -- same
-- ad-hoc pattern as every other file in this database/ folder.

CREATE TABLE IF NOT EXISTS priority_history (
  id BIGSERIAL PRIMARY KEY,
  complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  old_score NUMERIC(5,4),
  new_score NUMERIC(5,4) NOT NULL,
  old_band TEXT,
  new_band TEXT NOT NULL,

  -- Short machine-readable reason + the full dynamic breakdown at the time
  -- of this change, so an admin-facing timeline can explain *why* a
  -- complaint moved (new measurement vs. neglect debt vs. media evidence)
  -- without re-deriving it from raw numbers.
  reason TEXT,
  dynamic_breakdown JSONB
);

CREATE INDEX IF NOT EXISTS idx_priority_history_complaint_id
  ON priority_history(complaint_id, changed_at DESC);
