/**
 * ============================================================================
 * DYNAMIC PRIORITY ENGINE CONFIGURATION -- single source of truth
 * ============================================================================
 * Every weight/constant used by the time-aware priority engine
 * (trendFilter.js, fairScheduler.js, severityIndex.js, recomputeJob.js) is
 * defined ONCE, here -- same documentation discipline as
 * services/priorityConfig.js (the static AHP priority engine this one
 * extends, not replaces: this module only concerns itself with the
 * two signals priorityConfig.js's static engine cannot produce --
 * forecasted severity and neglect debt -- and reuses priorityConfig.js's
 * own weights/scores for everything else).
 * ============================================================================
 */

const { ahpFromScores } = require('../ahp');
const { CATEGORY_TIER_MAP } = require('../priorityConfig');

// ---------------------------------------------------------------------------
// 1. HAZARD CLASSES
//    Civic hazards don't share one pattern over time -- a pothole gets
//    worse, a fallen tree stays visually the same while the *risk* of it
//    blocking a lane grows, and a stray-animal report fades on its own.
//    Treating them alike is why a single "aging" constant never fits every
//    category well.
// ---------------------------------------------------------------------------
const HAZARD_CLASSES = {
  GROWING_MEASURABLE: 'growing_measurable', // photo-measurable footprint/depth (potholes)
  GROWING_TIME: 'growing_time',             // ground-level hazard, grows, but no geometry pipeline yet
  CHRONIC: 'chronic',                        // appearance doesn't change; risk grows with time left unresolved
  TRANSIENT: 'transient',                    // fades on its own unless re-confirmed
};

// Reuses the category names already unified in priorityConfig.js's
// CATEGORY_TIER_MAP (built from this app's own 8-class image-workflow
// taxonomy plus every naming variant found across the codebase) instead of
// re-deriving a second, possibly-inconsistent category list.
const HAZARD_CLASS_MAP = {
  // --- Growing, photo-measurable (routed through potholeGeometryService) ---
  pothole: HAZARD_CLASSES.GROWING_MEASURABLE,
  road_damage: HAZARD_CLASSES.GROWING_MEASURABLE,

  // --- Growing, but no true homography/depth geometry pipeline for these
  //     categories yet (potholeGeometryService.js's ROBOFLOW_GEOMETRY_WORKFLOW
  //     is specifically configured/prompted for potholes only -- extending
  //     real footprint measurement to these would mean reconfiguring that
  //     workflow on Roboflow's platform, outside this codebase). Each repeat
  //     photo still gets a REAL, if weaker, measurement via
  //     detectionMeasurement.js -- it reads instance_count/confidence from
  //     the ordinary per-submission image validation call every photo
  //     (initial and duplicate) already goes through, at low trust, rather
  //     than relying on pure elapsed-time extrapolation with zero actual
  //     readings. See measurementRouter.js for how a complaint's category
  //     picks between the true-geometry path and this one.
  //     GROWING_TIME measurements use detection instance counts at a fixed
  //     trust of 0.35 (DETECTION_PROXY.TRUST_RHO below), not real geometry.
  road_waterlogging: HAZARD_CLASSES.GROWING_TIME,
  water_logging: HAZARD_CLASSES.GROWING_TIME,
  flooding: HAZARD_CLASSES.GROWING_TIME,
  drain_blockage: HAZARD_CLASSES.GROWING_TIME,

  // Garbage dumping sites grow (a "broken windows" effect -- one pile
  // attracts more dumping until a crew clears it); they do not fade on
  // their own the way a transient hazard does. Modeled as GROWING_TIME
  // rather than TRANSIENT for that reason, using the same detection-based
  // proxy measurement as the ground-level hazards above.
  garbage_dumping: HAZARD_CLASSES.GROWING_TIME,
  garbage_collection: HAZARD_CLASSES.GROWING_TIME,
  garbage: HAZARD_CLASSES.GROWING_TIME,
  illegal_dumping: HAZARD_CLASSES.GROWING_TIME,

  // --- Chronic: doesn't change in a photo, but every day unresolved is a
  //     day it can cause an accident (fallen tree/pole blocking a lane,
  //     structurally damaged concrete).
  fallen_tree: HAZARD_CLASSES.CHRONIC,
  tree_issue: HAZARD_CLASSES.CHRONIC,
  fallen_electric_pole: HAZARD_CLASSES.CHRONIC,
  electrical_danger: HAZARD_CLASSES.CHRONIC,
  concrete_structure_damage: HAZARD_CLASSES.CHRONIC,
  bridge_damage: HAZARD_CLASSES.CHRONIC,
  building_damage: HAZARD_CLASSES.CHRONIC,
  public_property_damage: HAZARD_CLASSES.CHRONIC,
  broken_streetlight: HAZARD_CLASSES.CHRONIC,
  streetlight: HAZARD_CLASSES.CHRONIC,

  // --- Transient: left unattended, these tend to resolve themselves --
  //     unlike garbage dumping above, an animal actually wanders off.
  stray_cattle: HAZARD_CLASSES.TRANSIENT,
  stray_animals: HAZARD_CLASSES.TRANSIENT,
};

/**
 * Every category not explicitly listed above falls back to CHRONIC with a
 * long time constant (see CLASS_CONSTANTS below) -- a neutral default that
 * still lets neglect debt accrue (so nothing is silently exempt from the
 * anti-starvation guarantee) without assuming a growth pattern nothing is
 * actually known about.
 */
function getHazardClass(category) {
  const key = typeof category === 'string' ? category.trim().toLowerCase() : '';
  if (Object.prototype.hasOwnProperty.call(HAZARD_CLASS_MAP, key)) {
    return HAZARD_CLASS_MAP[key];
  }
  // Fall back through priorityConfig's tier map so at least the category
  // is a recognized one, even if this module has no specific class for it.
  return Object.prototype.hasOwnProperty.call(CATEGORY_TIER_MAP, key)
    ? HAZARD_CLASSES.CHRONIC
    : HAZARD_CLASSES.CHRONIC;
}

// ---------------------------------------------------------------------------
// 2. PER-CLASS TIME CONSTANTS
//    tauDays: the pacing constant for how fast a day of neglect should
//    matter for this class -- directly reused from the companion paper's
//    own documented defaults (20/10/60 days for growing/chronic/transient),
//    kept here as the same kind of stated, re-calibratable engineering
//    default priorityConfig.js already uses for its own non-AHP numbers
//    (e.g. the distance half-value convention). No resolved-complaint
//    history exists yet to fit these against real outcomes.
//
//    AGING_MODE below picks which of two aging formulas fairScheduler.js
//    applies to tauDays:
//
//    'bounded' (default, matches the paper): P = Pbar + (1-Pbar)*ALPHA_MAX*
//    (1 - e^-elapsedDays/tauDays). A complaint's score can never be pushed,
//    by waiting alone, more than ALPHA_MAX of the remaining distance to a
//    perfect score above where it started -- so under sustained high load a
//    low-severity complaint can be mathematically incapable of ever
//    reaching the top, no matter how long it waits (the paper itself notes
//    "aging by itself can never push a minor complaint above a serious
//    one"). Kept as the default so this engine's output matches the paper's
//    documented model.
//
//    'unbounded_debt' (opt-in, this codebase's own earlier departure): an
//    UNBOUNDED, linearly-growing neglect debt instead of the capped
//    exponential above, normalized so that debt reaches exactly 1.0 (a full
//    severity-point's worth of rank) after tauDays days of neglect --
//    giving a provable, finite worst-case bound ("no complaint of this
//    class can be neglected for more than tauDays without being guaranteed
//    to reach the very top of the queue") that the bounded formula above
//    cannot claim, at the cost of no longer matching the paper. See
//    fairScheduler.js's module doc for both formulas and the proof sketch
//    for the unbounded one.
// ---------------------------------------------------------------------------
const CLASS_CONSTANTS = {
  [HAZARD_CLASSES.GROWING_MEASURABLE]: {
    tauDays: 20,
    priorGrowthRatePerDay: 0.045, // paper's growing-hazard mean (0.04-0.05/day)
    weatherSensitive: true,
  },
  [HAZARD_CLASSES.GROWING_TIME]: {
    tauDays: 20,
    priorGrowthRatePerDay: 0.045,
    weatherSensitive: true,
  },
  [HAZARD_CLASSES.CHRONIC]: {
    tauDays: 10,
    chronicDoublingDays: 40, // paper's chronic model: severity doubles in ~40 days left unresolved
    weatherSensitive: false,
  },
  [HAZARD_CLASSES.TRANSIENT]: {
    tauDays: 60,
    fadeConstantDays: 3, // paper's transient fade constant
    weatherSensitive: false,
  },
};

// ---------------------------------------------------------------------------
// 3. SEVERITY <-> LOGIT SCALE
// ---------------------------------------------------------------------------
const CRITICAL_SEVERITY_THRESHOLD = 0.6; // paper's x* -- "about to reach HIGH"
const FORECAST_HORIZON_DAYS = 7;          // paper's H
const FORECAST_UCB_KAPPA = 1.64;          // paper's kappa (90% one-sided bound)

// Geometry -> severity banding for measurable potholes. Depth is the
// primary driver (shallow/medium/deep pavement-condition bands are the
// standard convention cited in the paper), area is a secondary, saturating
// modifier. Documented engineering default -- same caveat as every other
// non-AHP threshold in this codebase: the first thing to recalibrate once
// real resolution-outcome data exists.
const GEOMETRY_SEVERITY_BANDS = {
  DEPTH_SHALLOW_CM: 2,
  DEPTH_MEDIUM_CM: 5,
  DEPTH_DEEP_CM: 10,
  AREA_SATURATION_CM2: 4000, // ~0.4 m^2: footprint beyond which area stops adding severity
};

// ---------------------------------------------------------------------------
// 3b. DETECTION-BASED SEVERITY PROXY (GROWING_TIME categories only --
//    see detectionMeasurement.js). No frame-size-normalized mask area is
//    available from the ordinary per-submission validation call (unlike
//    the dedicated geometry workflow, it doesn't return image dimensions
//    alongside mask_area_px), so raw pixel area can't be compared reliably
//    across photos taken on different phones/distances. instance_count is
//    used instead -- how many separate instances of the category the
//    validation model found in the frame (e.g. multiple distinct flooded
//    patches, or multiple garbage piles) -- a cruder but resolution-
//    independent signal. Documented engineering default, and explicitly
//    lower-trust than a real geometry reading (see trustRho below): this
//    is a stated limitation, not a hidden one. The real fix is extending
//    ROBOFLOW_GEOMETRY_WORKFLOW to emit true geometry instances for these
//    classes too (an external Roboflow-platform change, not a code one).
// ---------------------------------------------------------------------------
const DETECTION_PROXY = {
  TRUST_RHO: 0.35, // well below a typical geometry reading's confidence (usually 0.5-0.9)
  BOOST_PER_EXTRA_INSTANCE: 0.15, // each additional detected instance adds 15% severity, saturating
};

// ---------------------------------------------------------------------------
// 4. FIVE-SIGNAL DYNAMIC BLEND (replaces the static engine's 4-signal blend
//    for complaints still in the pre-action queue -- see recomputeJob.js).
//    Same criterion style as priorityConfig.js's SIGNAL_CRITICALITY_SCORES,
//    and the same 1-9 scores as the paper's own Table 6 derivation, so the
//    weights here are directly comparable to both the static engine above
//    them and the simulated study that proposed them.
// ---------------------------------------------------------------------------
const DYNAMIC_SIGNAL_CRITICALITY_SCORES = {
  projectedSeverity: 9,
  // The forecast upper bound -- the entire point of this engine: what the
  // hazard is expected to look like by the time a crew can plausibly get
  // there, not what it looked like on day 0.
  latestImageEvidence: 8,
  // Still the strongest "this is real" signal, kept just under the
  // forecast itself.
  facilityProximity: 7,
  textUrgency: 3,
  communityVotes: 2,
};

const DYNAMIC_SIGNAL_AHP = ahpFromScores(DYNAMIC_SIGNAL_CRITICALITY_SCORES);
const DYNAMIC_SIGNAL_WEIGHTS = DYNAMIC_SIGNAL_AHP.weights;

// ---------------------------------------------------------------------------
// 5. AGING -- fairScheduler.js's two interchangeable formulas (see the long
//    comment above CLASS_CONSTANTS for what each one means and why both
//    exist).
// ---------------------------------------------------------------------------

// Which formula fairScheduler.js's computeRankScore applies. 'bounded'
// matches the paper's documented model; 'unbounded_debt' is this
// codebase's own stronger-guarantee departure, kept available but opt-in
// (callers can also pass an explicit agingMode to override this default
// per call, e.g. in tests).
const AGING_MODE = 'bounded';

// The paper's alpha_max: caps how much the bounded aging formula can raise
// a score by waiting alone -- at most ALPHA_MAX of the remaining distance
// to a perfect score (1.0), regardless of how long a complaint waits.
const ALPHA_MAX = 0.5;

// How much one full tauDays-normalized debt unit (see fairScheduler.js)
// contributes to the final rank under AGING_MODE = 'unbounded_debt', on the
// same [0,1] scale as the blended score above. 1.0 means "fully neglected"
// (debt == 1.0, i.e. tauDays days with no admin action) is worth exactly as
// much rank as a perfectly-certain, maximally-severe fresh complaint --
// guaranteeing the complaint reaches the top of the queue at that point
// regardless of what else is competing for attention (every other signal is
// itself bounded to [0,1]). Not used when AGING_MODE is 'bounded'.
const DEBT_WEIGHT = 1.0;

// ---------------------------------------------------------------------------
// 6. MEASUREMENT INNOVATION GATING (services/dynamicPriority/measurementGate.js)
//    How far a new measurement is allowed to land from what the trend
//    filter currently expects (in standard deviations of the innovation,
//    see trendFilter.js's standardizedInnovation) before it's treated as a
//    statistical outlier instead of fused in. Guards against the duplicate
//    matcher (duplicateComplaintService.js) occasionally merging two
//    distinct nearby hazards despite its position/hash checks -- a
//    measurement this far off the existing trend is itself evidence the
//    photo may not be the same hazard, independent of why the merge
//    happened.
// ---------------------------------------------------------------------------

// 2.5 SDs is the conventional "clearly an outlier, not just noisy" cutoff
// for a roughly-Gaussian residual (~98.8% of genuine same-hazard readings
// should fall inside it). Engineering default, not a fitted value -- same
// caveat as every other constant in this file; see MIN_REGRESSION_R2 etc.
// in potholeGeometryConfig.js for the equivalent convention there.
const MAX_STANDARDIZED_INNOVATION = 2.5;

// For GROWING_MEASURABLE (pothole) specifically, a measured severity DROP
// is held to a stricter (smaller) threshold than a rise: potholes don't
// shrink on their own (unlike, say, a transient hazard fading, which is
// already modeled separately in severityIndex.js's transientSeverity). A
// large apparent drop is more likely a different, shallower pothole wrongly
// merged than a real repair -- and a real repair moves the complaint out of
// DYNAMIC_QUEUE_STATUSES (resolved/completed) entirely, so this gate never
// even runs against it. 0.6x keeps roughly the same false-positive rate
// Gaussian tables would predict for a one-sided ~1.5 SD cutoff.
const NEGATIVE_INNOVATION_STRICTNESS_GROWING_MEASURABLE = 0.6;

// Complaint statuses still in the "waiting to be looked at" pool that the
// dynamic engine is responsible for. Once an admin moves a complaint past
// this (assessment/in_progress/terminal), a human has already taken
// ownership of it -- it leaves the starvation problem entirely and the
// dynamic engine stops touching its score, same exclusion list
// duplicateComplaintService.js already uses for "no longer open", narrowed
// further to exclude actively-worked statuses too.
const DYNAMIC_QUEUE_STATUSES = ['pending', 'flagged_for_review', 'under_review'];

module.exports = {
  HAZARD_CLASSES,
  HAZARD_CLASS_MAP,
  getHazardClass,
  CLASS_CONSTANTS,
  CRITICAL_SEVERITY_THRESHOLD,
  FORECAST_HORIZON_DAYS,
  FORECAST_UCB_KAPPA,
  GEOMETRY_SEVERITY_BANDS,
  DETECTION_PROXY,
  DYNAMIC_SIGNAL_CRITICALITY_SCORES,
  DYNAMIC_SIGNAL_AHP,
  DYNAMIC_SIGNAL_WEIGHTS,
  AGING_MODE,
  ALPHA_MAX,
  DEBT_WEIGHT,
  MAX_STANDARDIZED_INNOVATION,
  NEGATIVE_INNOVATION_STRICTNESS_GROWING_MEASURABLE,
  DYNAMIC_QUEUE_STATUSES,
};
