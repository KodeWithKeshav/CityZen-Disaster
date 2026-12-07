/**
 * ============================================================================
 * DISASTER PRIORITY ENGINE CONFIGURATION -- single source of truth
 * ============================================================================
 * Redesign of the civic app's services/priorityConfig.js for the
 * post-disaster-damage-intelligence use case (research proposal, section 7,
 * "Proposed Response-Prioritisation Model"). Six dimensions replace the
 * civic app's 4-signal blend (image evidence / infrastructure / emotion /
 * votes).
 *
 * Deliberately does NOT rely on services/dynamicPriority/* (the Kalman
 * trend-filter forecasting engine) -- that subsystem is disconnected from
 * this redesign for now (see the plan). "Time and change" below is a
 * literal, descriptive recency/trend signal computed in priorityEngine.js,
 * never an extrapolated forecast.
 *
 * Reuses services/ahp.js's Saaty computation unchanged -- only the
 * criticality judgments below are new.
 * ============================================================================
 */

const { ahpFromScores } = require('../ahp');

// ---------------------------------------------------------------------------
// TOP-LEVEL DIMENSION WEIGHTS
// Criterion: "How much should this dimension move an incident's response
// priority, given it is confirmed available for this incident?" (A
// dimension unavailable for a given incident is excluded and the remaining
// weights renormalized in priorityEngine.js -- so these are relative
// judgments among whichever dimensions DO apply, not independent absolute
// weights, same convention as the civic engine's TOP_LEVEL_WEIGHTS.)
// ---------------------------------------------------------------------------
const DIMENSION_CRITICALITY_SCORES = {
  severity: 9,
  // Directly answers "how bad is the damage" -- the proposal's own first
  // listed dimension and the most load-bearing single signal.
  accessibilityIsolation: 8,
  // A damaged route that cuts a settlement off from emergency care can
  // matter more than a larger but non-isolating hazard (the proposal's own
  // illustrative scenario, section 7) -- scored just under severity.
  evidenceConfidence: 7,
  // Determines how much the other dimensions can be trusted at all; a
  // high-severity reading from one uncorroborated, low-quality photo should
  // not outrank a corroborated, lower-severity one.
  criticalInfrastructure: 6,
  // Proximity to hospitals/fire stations/schools -- objective and
  // geodata-verifiable (reuses LocationPriorityService), tied to
  // consequence-of-delay.
  populationImpact: 5,
  // Important in principle, but in this first research version it is
  // usually only a coarse area-density proxy (see populationImpact.js)
  // rather than a ground-truth count, so it sits below the more directly
  // measured dimensions until real demographic data is wired in.
  timeAndChange: 3,
  // Recency and an observed worsening/improving trend matter, but on their
  // own say nothing about how severe or urgent an incident actually is --
  // lowest weight, same relative role "communityVotes" played in the civic
  // engine.
};

const DIMENSION_AHP = ahpFromScores(DIMENSION_CRITICALITY_SCORES);
const DIMENSION_WEIGHTS = DIMENSION_AHP.weights;

// ---------------------------------------------------------------------------
// PRIORITY LEVEL THRESHOLDS -- same equal-interval convention as the civic
// engine (an explicit interim convention; replace with quantile/Jenks
// natural-breaks thresholds once real outcome data exists -- see proposal
// section 10, Evaluation and Validation Plan).
// ---------------------------------------------------------------------------
const PRIORITY_LEVELS = [
  { level: 'CRITICAL', min: 0.8 },
  { level: 'HIGH', min: 0.6 },
  { level: 'MEDIUM', min: 0.4 },
  { level: 'LOW', min: 0.2 },
  { level: 'MINIMAL', min: 0 },
];

function getPriorityLevel(score) {
  const num = Number(score);
  if (!Number.isFinite(num)) return 'MINIMAL';
  for (const { level, min } of PRIORITY_LEVELS) {
    if (num >= min) return level;
  }
  return 'MINIMAL';
}

// ---------------------------------------------------------------------------
// HAZARD-TYPE BASELINE SEVERITY TIERS
// Per-hazard-type baseline severity used only when no direct measurement
// exists yet (services/disaster/priorityEngine.js's severity dimension) --
// analogous to the civic engine's CATEGORY_TIER_MAP/getFallbackPriorityScore,
// scoped to the flood-first hazard_types seeded in
// database/disaster/002_seed_data.sql.
//
// Criterion: "If this damage type goes unassessed, how much immediate risk
// to life or essential access does it represent?"
// ---------------------------------------------------------------------------
const HAZARD_SEVERITY_TIER_SCORES = {
  lifeSafetyCritical: 9, // structural collapse, major bridge/road severance
  highImpact: 7,         // flooded road, blocked access, downed live line
  moderateImpact: 4,     // fallen tree, waterlogged area
  lowImpact: 2,          // damaged public facility (non-critical service)
};

const HAZARD_TIER_MAP = {
  building_damage: 'lifeSafetyCritical',
  bridge_damage: 'lifeSafetyCritical',
  flooded_road: 'highImpact',
  blocked_road_debris: 'highImpact',
  fallen_electric_pole: 'highImpact',
  waterlogged_area: 'moderateImpact',
  fallen_tree: 'moderateImpact',
  pothole: 'moderateImpact',
  public_facility_damage: 'lowImpact',
};

function tierMultiplier(tierScore) {
  return 1.0 + (tierScore / 9) * 0.9; // same [1.10, 1.90] span as the civic engine
}

function getHazardTier(hazardTypeCode) {
  return HAZARD_TIER_MAP[hazardTypeCode] || 'moderateImpact';
}

function getBaselineSeverity(hazardTypeCode) {
  const tierScore = HAZARD_SEVERITY_TIER_SCORES[getHazardTier(hazardTypeCode)];
  return 0.2 + (tierScore / 9) * 0.7; // range [0.278, 0.9], same formula as the civic fallback
}

// ---------------------------------------------------------------------------
// TEXT-AUTHENTICITY BLEND -- services/disaster/textAuthenticity.js and
// services/disaster/modelAuthenticity.js's disaster-specific forks of the
// civic app's TextAuthenticityService.js / ModelAuthenticityService.js.
//
// These three criticality judgments are domain-neutral (they describe how
// trustworthy a category-match signal is vs. a text-quality signal, and how
// much to trust a multilingual model vs. a keyword list -- not anything
// about civic complaints specifically), so they are ported unchanged from
// the civic engine's services/priorityConfig.js rather than re-derived.
// ---------------------------------------------------------------------------
const AUTHENTICITY_CRITICALITY_SCORES = {
  categoryMatch: 7,
  textQuality: 4,
};
const AUTHENTICITY_AHP = ahpFromScores(AUTHENTICITY_CRITICALITY_SCORES);
const AUTHENTICITY_WEIGHTS = AUTHENTICITY_AHP.weights;

const MODEL_VS_RULE_CRITICALITY_SCORES = {
  model: 7,
  rule: 3,
};
const MODEL_VS_RULE_AHP = ahpFromScores(MODEL_VS_RULE_CRITICALITY_SCORES);
const MODEL_VS_RULE_WEIGHTS = MODEL_VS_RULE_AHP.weights;

const AUTHENTICITY_THRESHOLDS = {
  hardBlock: 0.25,
  flag: 0.45,
};

// Human-readable labels keyed by hazard_types.code (database/disaster/
// 002_seed_data.sql) -- the key space observations.hazard_type_code actually
// uses. Deliberately separate from evidenceVerification.js's
// DISASTER_DAMAGE_LABELS, which is keyed by the Roboflow workflow's own
// (finer-grained, pre-mapping) detection class names instead -- e.g.
// 'damaged_bridge'/'damaged_public_facility' there vs 'bridge_damage'/
// 'public_facility_damage' here. Defined here (not in textAuthenticity.js or
// modelAuthenticity.js) so both can import it without a circular require,
// same reason the civic ModelAuthenticityService.js sources its labels from
// imageAnalysisService.js rather than TextAuthenticityService.js directly.
const HAZARD_TYPE_LABELS = {
  flooded_road: 'Flooded Road',
  waterlogged_area: 'Waterlogged Area',
  building_damage: 'Building / Structural Damage',
  bridge_damage: 'Bridge / Access Route Damage',
  blocked_road_debris: 'Blocked Road (Debris / Fallen Tree)',
  fallen_tree: 'Fallen Tree',
  fallen_electric_pole: 'Fallen Electric Pole / Line',
  public_facility_damage: 'Damaged Public Facility',
  pothole: 'Pothole',
  others: 'Other',
};

module.exports = {
  DIMENSION_CRITICALITY_SCORES,
  DIMENSION_AHP,
  DIMENSION_WEIGHTS,

  PRIORITY_LEVELS,
  getPriorityLevel,

  HAZARD_SEVERITY_TIER_SCORES,
  HAZARD_TIER_MAP,
  tierMultiplier,
  getHazardTier,
  getBaselineSeverity,

  AUTHENTICITY_CRITICALITY_SCORES,
  AUTHENTICITY_WEIGHTS,
  MODEL_VS_RULE_CRITICALITY_SCORES,
  MODEL_VS_RULE_WEIGHTS,
  AUTHENTICITY_THRESHOLDS,
  HAZARD_TYPE_LABELS,
};
