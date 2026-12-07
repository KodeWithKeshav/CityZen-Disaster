-- ============================================================================
-- Seed data for the disaster-intelligence schema (001_core_schema.sql).
-- Run after 001 in the Supabase SQL editor of the new project.
-- ============================================================================

-- Flood-first: the active=true hazard types below are the only ones exposed
-- in the citizen app/admin dashboard today, per the research proposal's
-- recommendation to start with a manageable, defensible hazard scope
-- (section 11). The inactive rows for earthquake/cyclone/fire are seeded
-- now so expanding hazard coverage later is a data change
-- (`UPDATE hazard_types SET active = true ...`), not a schema migration.
INSERT INTO hazard_types (code, label, group_name, active, severity_model, supports_isolation_index) VALUES
  ('flooded_road',           'Flooded Road',                      'flood',      true,  'geometry',       true),
  ('waterlogged_area',       'Waterlogged Area',                  'flood',      true,  'classification', false),
  ('building_damage',        'Building / Structural Damage',      'flood',      true,  'classification', false),
  ('bridge_damage',          'Bridge / Access Route Damage',      'flood',      true,  'classification', true),
  ('blocked_road_debris',    'Blocked Road (Debris / Fallen Tree)', 'flood',    true,  'classification', true),
  ('fallen_tree',            'Fallen Tree',                       'flood',      true,  'classification', false),
  ('fallen_electric_pole',   'Fallen Electric Pole / Line',       'flood',      true,  'classification', false),
  ('public_facility_damage', 'Damaged Public Facility',           'flood',      true,  'classification', false),
  ('pothole',                'Pothole',                           'flood',      true,  'geometry',       false),

  -- Multi-hazard-ready, inactive until a later research phase validates
  -- them against real labelled data for that hazard (proposal section 13,
  -- "Model generalisation" risk).
  ('earthquake_structural_collapse', 'Structural Collapse (Earthquake)', 'earthquake', false, 'classification', false),
  ('cyclone_wind_damage',             'Wind / Storm Damage',              'cyclone',    false, 'classification', false),
  ('fire_damage',                     'Fire Damage',                      'fire',       false, 'classification', false)
ON CONFLICT (code) DO NOTHING;

INSERT INTO response_agencies (name, agency_type, status) VALUES
  ('Fire & Rescue Services', 'fire', 'active'),
  ('Emergency Medical Services', 'medical', 'active'),
  ('Public Works Department', 'public_works', 'active'),
  ('National Disaster Response Force (NDRF)', 'ndrf', 'active'),
  ('Police / Traffic Control', 'police', 'active'),
  ('Electricity Board', 'utility', 'active')
ON CONFLICT DO NOTHING;

-- Default hazard-type -> agency routing (same seeded-routing pattern as the
-- civic app's category_department_map).
INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'flooded_road', id FROM response_agencies WHERE agency_type = 'public_works' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;

INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'waterlogged_area', id FROM response_agencies WHERE agency_type = 'public_works' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;

INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'building_damage', id FROM response_agencies WHERE agency_type = 'ndrf' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;

INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'bridge_damage', id FROM response_agencies WHERE agency_type = 'public_works' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;

INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'blocked_road_debris', id FROM response_agencies WHERE agency_type = 'public_works' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;

INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'fallen_tree', id FROM response_agencies WHERE agency_type = 'public_works' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;

INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'fallen_electric_pole', id FROM response_agencies WHERE agency_type = 'utility' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;

INSERT INTO hazard_type_agency_map (hazard_type_code, agency_id)
SELECT 'public_facility_damage', id FROM response_agencies WHERE agency_type = 'public_works' LIMIT 1
ON CONFLICT (hazard_type_code) DO NOTHING;
