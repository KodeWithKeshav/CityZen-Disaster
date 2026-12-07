import {
  LuConstruction,
  LuTreePine,
  LuTrash2,
  LuZap,
  LuBrickWall,
  LuDroplets,
} from 'react-icons/lu'
import { GiCow } from 'react-icons/gi'

// Same 7 classes the backend's SAM3 workflow detects (CIVIC_ISSUE_LABELS).
export const CATEGORIES = [
  { key: 'pothole', Icon: LuConstruction, tint: '#ff9f0a' },
  { key: 'fallen_tree', Icon: LuTreePine, tint: '#30d158' },
  { key: 'garbage_dumping', Icon: LuTrash2, tint: '#a2845e' },
  { key: 'stray_cattle', Icon: GiCow, tint: '#bf5af2' },
  { key: 'fallen_electric_pole', Icon: LuZap, tint: '#ffd60a' },
  { key: 'concrete_structure_damage', Icon: LuBrickWall, tint: '#8e8e93' },
  { key: 'road_waterlogging', Icon: LuDroplets, tint: '#0a84ff' },
]

export const CATEGORY_KEYS = CATEGORIES.map(c => c.key)
export const categoryMeta = key => CATEGORIES.find(c => c.key === key) || null

export const DESCRIPTION_MIN = 10
export const ANALYSIS_MIN = 15
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_RECORDING_SECONDS = 90

// Apple-like spring used across the flow.
export const spring = { type: 'spring', stiffness: 380, damping: 32, mass: 0.9 }
export const softSpring = { type: 'spring', stiffness: 220, damping: 26 }
