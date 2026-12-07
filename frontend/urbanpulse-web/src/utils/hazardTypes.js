// Mirrors backend/database/disaster/002_seed_data.sql -- active, flood-first
// hazard types a citizen can report today. The 3 inactive future hazard
// types (earthquake/cyclone/fire) exist in the schema but aren't offered
// here yet -- see backend/services/disaster/priorityConfig.js HAZARD_TIER_MAP.
import {
  HiOutlineClipboardCheck,
} from 'react-icons/hi'
import {
  LuWaves,
  LuDroplets,
  LuBuilding2,
  LuTrafficCone,
  LuTreePine,
  LuZap,
  LuSchool,
  LuConstruction,
} from 'react-icons/lu'

export const HAZARD_TYPES = [
  { code: 'flooded_road', label: 'Flooded Road', Icon: LuWaves, tier: 'severe' },
  { code: 'waterlogged_area', label: 'Waterlogged Area', Icon: LuDroplets, tier: 'moderate' },
  { code: 'building_damage', label: 'Building / Structural Damage', Icon: LuBuilding2, tier: 'severe' },
  { code: 'bridge_damage', label: 'Bridge / Access Route Damage', Icon: LuTrafficCone, tier: 'severe' },
  { code: 'blocked_road_debris', label: 'Blocked Road (Debris)', Icon: LuTrafficCone, tier: 'moderate' },
  { code: 'fallen_tree', label: 'Fallen Tree', Icon: LuTreePine, tier: 'moderate' },
  { code: 'fallen_electric_pole', label: 'Fallen Electric Pole / Line', Icon: LuZap, tier: 'severe' },
  { code: 'public_facility_damage', label: 'Damaged Public Facility', Icon: LuSchool, tier: 'moderate' },
  { code: 'pothole', label: 'Pothole', Icon: LuConstruction, tier: 'moderate' },
]

export const HAZARD_CODE_SET = new Set(HAZARD_TYPES.map((h) => h.code))

export function getHazardMeta(code) {
  return HAZARD_TYPES.find((h) => h.code === code) || { code, label: (code || 'unknown').replace(/_/g, ' '), Icon: HiOutlineClipboardCheck, tier: 'moderate' }
}

export function getHazardLabel(code) {
  return getHazardMeta(code).label
}
