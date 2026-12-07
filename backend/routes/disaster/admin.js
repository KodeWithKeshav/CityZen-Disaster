/**
 * Disaster admin API: hazard-type lookup, response-agency management, and
 * the "Situation Room" dashboard's summary statistics. Mounted admin-only
 * (see server.js).
 */

const express = require('express');
const router = express.Router();

function getSupabase(req) {
  return req.app.get('supabase');
}

/**
 * GET /hazard-types - the full lookup table (active + inactive), so the
 * admin UI can show the multi-hazard-ready scope even while only
 * flood-related types are active for citizen submission.
 */
router.get('/hazard-types', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { data, error } = await supabase.from('hazard_types').select('*').order('group_name');
    if (error) throw error;
    res.json({ success: true, hazardTypes: data });
  } catch (error) {
    console.error('❌ GET /admin/hazard-types error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load hazard types', error: error.message });
  }
});

/**
 * GET /agencies - response agencies + their responders.
 */
router.get('/agencies', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { data: agencies, error } = await supabase.from('response_agencies').select('*').order('name');
    if (error) throw error;
    const { data: responders, error: respErr } = await supabase.from('responders').select('*');
    if (respErr) throw respErr;

    const byAgency = {};
    for (const r of responders || []) {
      (byAgency[r.agency_id] ||= []).push(r);
    }
    res.json({ success: true, agencies: (agencies || []).map((a) => ({ ...a, responders: byAgency[a.id] || [] })) });
  } catch (error) {
    console.error('❌ GET /admin/agencies error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load response agencies', error: error.message });
  }
});

router.post('/agencies', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { name, agencyType, contactPhone, contactEmail } = req.body || {};
    if (!name || !agencyType) return res.status(400).json({ success: false, message: 'name and agencyType are required' });
    const { data, error } = await supabase
      .from('response_agencies')
      .insert({ name, agency_type: agencyType, contact_phone: contactPhone || null, contact_email: contactEmail || null })
      .select()
      .single();
    if (error) throw error;
    res.status(201).json({ success: true, agency: data });
  } catch (error) {
    console.error('❌ POST /admin/agencies error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to create response agency', error: error.message });
  }
});

router.post('/responders', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { fullName, agencyId, designation, phone, email } = req.body || {};
    if (!fullName) return res.status(400).json({ success: false, message: 'fullName is required' });
    const { data, error } = await supabase
      .from('responders')
      .insert({ full_name: fullName, agency_id: agencyId || null, designation: designation || null, phone: phone || null, email: email || null })
      .select()
      .single();
    if (error) throw error;
    res.status(201).json({ success: true, responder: data });
  } catch (error) {
    console.error('❌ POST /admin/responders error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to create responder', error: error.message });
  }
});

/**
 * GET /stats - Situation Room summary: incident counts by status/priority
 * tier/hazard type, plus a reviewer workload count (observations awaiting
 * human_reviewed), for the dashboard's top-level cards.
 */
router.get('/stats', async (req, res) => {
  try {
    const supabase = getSupabase(req);
    const { data: incidents, error } = await supabase.from('incidents').select('status, priority_tier, hazard_type_code');
    if (error) throw error;

    const byStatus = {};
    const byPriorityTier = {};
    const byHazardType = {};
    for (const row of incidents || []) {
      byStatus[row.status] = (byStatus[row.status] || 0) + 1;
      if (row.priority_tier) byPriorityTier[row.priority_tier] = (byPriorityTier[row.priority_tier] || 0) + 1;
      byHazardType[row.hazard_type_code] = (byHazardType[row.hazard_type_code] || 0) + 1;
    }

    const { count: pendingReviewCount, error: reviewErr } = await supabase
      .from('observations')
      .select('id', { count: 'exact', head: true })
      .neq('evidence_state', 'human_reviewed');
    if (reviewErr) throw reviewErr;

    res.json({
      success: true,
      totalIncidents: (incidents || []).length,
      byStatus,
      byPriorityTier,
      byHazardType,
      pendingHumanReviewCount: pendingReviewCount || 0,
    });
  } catch (error) {
    console.error('❌ GET /admin/stats error:', error.message);
    res.status(500).json({ success: false, message: 'Failed to load dashboard statistics', error: error.message });
  }
});

module.exports = router;
