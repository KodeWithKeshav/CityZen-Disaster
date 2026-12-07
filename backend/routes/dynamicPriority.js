const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');
const {
  recomputeAllOpenComplaints,
  recomputeAndPersistOne,
  RECOMPUTE_INTERVAL_MINUTES,
} = require('../services/dynamicPriority/recomputeJob');
const { guaranteedTopRankAfterDays } = require('../services/dynamicPriority/fairScheduler');
const { HAZARD_CLASSES, AGING_MODE } = require('../services/dynamicPriority/hazardClassConfig');

// Mounted admin-only (see server.js: authorizeUserType(['admin'])).

// @route   GET /api/dynamic-priority/status
// @desc    Scheduler interval + aging config, for an admin-facing "how does
//          this engine work" panel. guaranteedTopRankAfterDays is only an
//          actual guarantee when agingMode is 'unbounded_debt' -- under the
//          default 'bounded' mode (matches the paper), aging can only ever
//          close part of the gap to a perfect score (see fairScheduler.js's
//          module doc), so these numbers are informational only in that
//          mode, not a promise.
router.get('/status', (req, res) => {
  res.json({
    success: true,
    intervalMinutes: RECOMPUTE_INTERVAL_MINUTES,
    agingMode: AGING_MODE,
    starvationGuaranteed: AGING_MODE === 'unbounded_debt',
    guaranteedTopRankAfterDays: Object.fromEntries(
      Object.values(HAZARD_CLASSES).map((hazardClass) => [hazardClass, guaranteedTopRankAfterDays(hazardClass)])
    ),
  });
});

// @route   POST /api/dynamic-priority/recompute
// @desc    Manually trigger a full recompute tick (same function the cron
//          job calls) -- for testing/demoing without waiting for the
//          scheduler interval.
router.post('/recompute', async (req, res) => {
  try {
    const result = await recomputeAllOpenComplaints();
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('❌ Manual dynamic priority recompute failed:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   POST /api/dynamic-priority/recompute/:complaintId
// @desc    Recompute a single complaint immediately -- for testing a
//          specific repeat-photo/duplicate-vote scenario end-to-end.
router.post('/recompute/:complaintId', async (req, res) => {
  try {
    const { data: complaint, error } = await supabase
      .from('complaints')
      .select('id, category, status, created_at, updated_at, vote_count, location_latitude, location_longitude, priority_score, priority_breakdown, dynamic_state, dynamic_priority_computed_at')
      .eq('id', req.params.complaintId)
      .single();

    if (error || !complaint) {
      return res.status(404).json({ success: false, error: 'Complaint not found' });
    }

    const result = await recomputeAndPersistOne(complaint);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('❌ Manual single-complaint recompute failed:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   GET /api/dynamic-priority/history/:complaintId
// @desc    Band-change timeline for one complaint (priority_history table).
router.get('/history/:complaintId', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('priority_history')
      .select('*')
      .eq('complaint_id', req.params.complaintId)
      .order('changed_at', { ascending: false });

    if (error) {
      return res.status(500).json({ success: false, error: error.message });
    }
    res.json({ success: true, history: data || [] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
