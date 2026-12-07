-- ============================================================================
-- Add 'pothole' as a disaster-relevant hazard type.
-- ============================================================================
-- Potholes are directly caused/worsened by disaster-scale rain and flooding
-- (water infiltration and washouts under pavement), so they belong in the
-- flood-first active set, not left as a civic-only leftover.
--
-- severity_model = 'geometry': this is the first hazard type to actually use
-- the geometry pipeline 001_core_schema.sql's module doc anticipated --
-- see services/disaster/potholeGeometry.js, which reuses the already-built,
-- already-tested homography/depth math in services/potholeGeometryMath.js
-- (read-only call to the existing, untouched "CityZen Pothole Geometry"
-- Roboflow workflow) instead of the civic app's complaints-table wiring.
--
-- supports_isolation_index = false: a pothole degrades a route, it doesn't
-- plausibly sever it the way blocked_road_debris/bridge_damage/flooded_road
-- can -- consistent with the other non-isolation hazard types already seeded.

INSERT INTO hazard_types (code, label, group_name, active, severity_model, supports_isolation_index) VALUES
  ('pothole', 'Pothole', 'flood', true, 'geometry', false)
ON CONFLICT (code) DO NOTHING;

INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'pothole', id FROM response_agencies WHERE agency_type = 'public_works' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;
