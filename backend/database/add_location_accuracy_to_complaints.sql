-- Persists each submission's own reported GPS accuracy (locationData.accuracy,
-- routes/complaints.js) as a real column instead of only inside the
-- priority_breakdown JSON, so duplicateComplaintService.js can read a past
-- complaint's accuracy back out directly for its accuracy-aware match radius
-- (computeEffectiveRadius).
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS location_accuracy_m NUMERIC(8,2);
