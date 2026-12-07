/**
 * Single write path into the hazard_measurements table, shared by every
 * measurement source (true geometry via potholeGeometryService.js, and the
 * weaker detection-based proxy via detectionMeasurement.js) -- so there is
 * exactly one place that knows the table's shape.
 */

const { supabase } = require('../../config/supabase');

async function recordHazardMeasurement({ complaintId, severityX, trustRho, source, rawPayload, cropPhash = null }) {
  const { error } = await supabase.from('hazard_measurements').insert([{
    complaint_id: complaintId,
    severity_x: severityX,
    trust_rho: trustRho,
    source,
    raw_payload: rawPayload,
    // Whole-photo perceptual hash (services/perceptualHash.js), used by
    // duplicateComplaintService.js's visual-similarity check. Null when the
    // source photo couldn't be hashed (undecodable, or a category/path that
    // didn't compute one) -- callers skip the hash gate for this
    // measurement entirely rather than treating a missing hash as a
    // mismatch. Like every other column here, this insert fails (logged,
    // non-fatal -- see below) until database/
    // add_crop_phash_to_hazard_measurements.sql has been run.
    crop_phash: cropPhash,
  }]);
  if (error) {
    // Table likely doesn't exist yet -- see
    // database/create_hazard_measurements_table.sql. Non-fatal: whatever
    // the caller already persisted on the complaint row itself stands on
    // its own.
    console.error(`❌ hazard_measurements insert failed for complaint ${complaintId}:`, error.message);
  }
}

module.exports = { recordHazardMeasurement };
