// Mirrors backend/database/disaster/002_seed_data.sql -- active, flood-first
// hazard types a citizen can report today (see frontend/urbanpulse-web's
// identical src/utils/hazardTypes.js for the web equivalent).
export const HAZARD_TYPES = [
  { code: 'flooded_road', label: 'Flooded Road', icon: 'water' },
  { code: 'waterlogged_area', label: 'Waterlogged Area', icon: 'rainy' },
  { code: 'building_damage', label: 'Building / Structural Damage', icon: 'business' },
  { code: 'bridge_damage', label: 'Bridge / Access Route Damage', icon: 'git-network' },
  { code: 'blocked_road_debris', label: 'Blocked Road (Debris)', icon: 'alert-circle' },
  { code: 'fallen_tree', label: 'Fallen Tree', icon: 'leaf' },
  { code: 'fallen_electric_pole', label: 'Fallen Electric Pole / Line', icon: 'flash' },
  { code: 'public_facility_damage', label: 'Damaged Public Facility', icon: 'school' },
  { code: 'pothole', label: 'Pothole', icon: 'construct' },
];

export function getHazardMeta(code) {
  return HAZARD_TYPES.find((h) => h.code === code) || { code, label: (code || 'unknown').replace(/_/g, ' '), icon: 'help-circle' };
}

export function getHazardLabel(code) {
  return getHazardMeta(code).label;
}
