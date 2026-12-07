-- Stores each pothole complaint's geometry-projected world position
-- (phone GPS + rotated ground offset, services/geoProjection.js), separate
-- from its raw location_latitude/location_longitude (the submitting
-- phone's own GPS fix). Nullable: only populated once a geometry
-- measurement with a usable ground offset AND a device compass heading has
-- been recorded; falls back to the phone GPS columns otherwise (see
-- duplicateComplaintService.js).
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS pothole_estimated_latitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS pothole_estimated_longitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS pothole_position_uncertainty_m NUMERIC(6,2);
