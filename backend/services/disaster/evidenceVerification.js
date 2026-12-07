/**
 * New Roboflow SAM3 integration for disaster damage evidence -- a SEPARATE
 * workflow from the civic app's "CityZen SAM3 2" workflow
 * (services/imageAnalysisService.js, env ROBOFLOW_WORKFLOW /
 * ROBOFLOW_GEOMETRY_WORKFLOW). Per the redesign's explicit instruction, the
 * existing civic workflow(s) are left completely untouched and unused here
 * -- this file points at a NEW workflow slug (env ROBOFLOW_DISASTER_
 * WORKFLOW) with a new, disaster-specific class set, which must be created
 * as its own asset in the Roboflow dashboard (see
 * backend/.env.disaster.example for the exact class list this expects).
 *
 * Reuses the retry/timeout/error-handling SHAPE of
 * imageAnalysisService.js's runWorkflow() (not its code -- an independent
 * implementation so nothing here can be affected by changes to the civic
 * workflow's code path).
 */

const axios = require('axios');
const sharp = require('sharp');

const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 2; // total attempts = 3
const RETRY_BASE_DELAY_MS = 500;

// Disaster damage classes -- the Roboflow workflow's own context-filter
// step should normalize detections to exactly this set (mirrors the civic
// app's CIVIC_ISSUE_LABELS convention).
const DISASTER_DAMAGE_LABELS = {
  flooded_road: 'Flooded Road',
  waterlogged_area: 'Waterlogged Area',
  collapsed_building: 'Collapsed Building',
  structural_damage: 'Structural Damage',
  damaged_bridge: 'Damaged Bridge',
  blocked_road_debris: 'Blocked Road (Debris)',
  fallen_tree: 'Fallen Tree',
  fallen_electric_pole: 'Fallen Electric Pole / Line',
  damaged_public_facility: 'Damaged Public Facility',
  pothole: 'Pothole',
};

// Roboflow detection class -> hazard_types.code. Several workflow classes
// (collapsed_building, structural_damage) both map to the schema's single
// `building_damage` hazard type -- the workflow is intentionally
// finer-grained than the citizen-facing category list; the raw detection
// class still appears in explanation text (see buildExplanationText below).
const DETECTION_CLASS_TO_HAZARD_TYPE = {
  flooded_road: 'flooded_road',
  waterlogged_area: 'waterlogged_area',
  collapsed_building: 'building_damage',
  structural_damage: 'building_damage',
  damaged_bridge: 'bridge_damage',
  blocked_road_debris: 'blocked_road_debris',
  fallen_tree: 'fallen_tree',
  fallen_electric_pole: 'fallen_electric_pole',
  damaged_public_facility: 'public_facility_damage',
  pothole: 'pothole',
};

function getRoboflowConfig() {
  return {
    apiUrl: (process.env.ROBOFLOW_API_URL || 'https://serverless.roboflow.com').replace(/\/+$/, ''),
    workspace: process.env.ROBOFLOW_WORKSPACE,
    workflow: process.env.ROBOFLOW_DISASTER_WORKFLOW,
    apiKey: process.env.ROBOFLOW_API_KEY,
  };
}

class DisasterWorkflowError extends Error {
  constructor(message, { status, cause } = {}) {
    super(message);
    this.name = 'DisasterWorkflowError';
    this.status = status;
    if (cause) this.cause = cause;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runDisasterWorkflow(image, parameters) {
  const { apiUrl, workspace, workflow, apiKey } = getRoboflowConfig();
  if (!apiKey || !workspace || !workflow) {
    throw new DisasterWorkflowError(
      'Roboflow is not configured for the disaster-damage workflow (missing ROBOFLOW_API_KEY / ROBOFLOW_WORKSPACE / ROBOFLOW_DISASTER_WORKFLOW env var)'
    );
  }
  if (!image || !image.value || (image.type !== 'url' && image.type !== 'base64')) {
    throw new DisasterWorkflowError('image must be { type: "url"|"base64", value: string }');
  }
  if (image.type === 'url' && !/^https:\/\//i.test(image.value)) {
    throw new DisasterWorkflowError('Image URL inputs to Roboflow must be https');
  }

  const endpoint = `${apiUrl}/${workspace}/workflows/${workflow}`;
  // use_cache: false -- Roboflow's serverless endpoint otherwise caches a
  // result per image, keyed in a way that survives republishing a newer
  // workflow version (confirmed empirically: a stale pre-fix result kept
  // coming back for the same test image after two live republishes). Evidence
  // verification must always reflect the currently published model, including
  // on the duplicate-photo re-validation path, which can re-submit the same
  // image URL deliberately.
  const body = { inputs: { image }, use_cache: false, ...(parameters ? { parameters } : {}) };

  let lastError;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await axios.post(endpoint, body, {
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        timeout: REQUEST_TIMEOUT_MS,
      });
      const outputs = response.data?.outputs;
      if (!Array.isArray(outputs) || !outputs[0]) {
        throw new DisasterWorkflowError('Roboflow disaster workflow returned no outputs', { status: response.status });
      }
      return outputs[0];
    } catch (error) {
      lastError = error;
      if (error instanceof DisasterWorkflowError) break; // not retryable
      const status = error.response?.status;
      const retryable = !status || status >= 500;
      if (!retryable || attempt === MAX_RETRIES) break;
      await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
    }
  }

  if (lastError instanceof DisasterWorkflowError) throw lastError;
  throw new DisasterWorkflowError(
    lastError?.response?.data?.message || lastError?.message || 'Roboflow disaster workflow request failed',
    { status: lastError?.response?.status, cause: lastError }
  );
}

/**
 * Validate a submitted observation photo against the disaster workflow and
 * decide whether it supports the citizen's declared hazard type -- verifies
 * the RELATIONSHIP between claimed category and visible evidence (proposal
 * section 6.1), not a bare pass/fail on the model's own confidence.
 */
async function validateObservationEvidence(imageUrl, expectedHazardTypeCode) {
  try {
    const result = await runDisasterWorkflow({ type: 'url', value: imageUrl });
    const detections = Array.isArray(result.detections) ? result.detections : [];

    if (detections.length === 0) {
      return {
        success: true,
        confidence: 0,
        allowUpload: false,
        categoryMatch: false,
        reason: 'No recognized disaster damage detected in the image.',
        detections: [],
        primaryClass: null,
      };
    }

    const primary = detections.reduce((best, d) => ((d.confidence ?? 0) > (best.confidence ?? 0) ? d : best));
    const primaryHazardType = DETECTION_CLASS_TO_HAZARD_TYPE[primary.class] || null;
    const label = DISASTER_DAMAGE_LABELS[primary.class] || primary.class;

    if (expectedHazardTypeCode) {
      const matching = detections.find((d) => DETECTION_CLASS_TO_HAZARD_TYPE[d.class] === expectedHazardTypeCode);
      if (!matching) {
        return {
          success: true,
          confidence: primary.confidence ?? 0,
          allowUpload: false,
          categoryMatch: false,
          reason: `This photo looks like "${label}", but "${expectedHazardTypeCode}" was selected. Choose a photo that shows the selected damage type, or change the selected type.`,
          detections,
          primaryClass: primary.class,
        };
      }
      return {
        success: true,
        confidence: matching.confidence ?? 0,
        allowUpload: true,
        categoryMatch: true,
        reason: `Detected: ${DISASTER_DAMAGE_LABELS[matching.class] || matching.class}`,
        detections,
        primaryClass: matching.class,
      };
    }

    return {
      success: true,
      confidence: primary.confidence ?? 0,
      allowUpload: true,
      categoryMatch: null,
      reason: `Detected: ${label}`,
      detections,
      primaryClass: primary.class,
      inferredHazardType: primaryHazardType,
    };
  } catch (error) {
    console.error('Disaster evidence verification error:', error.message);
    return {
      success: false,
      confidence: 0,
      allowUpload: false,
      categoryMatch: null,
      reason: error.message || 'Evidence verification failed',
      detections: [],
      primaryClass: null,
    };
  }
}

/**
 * Re-run the workflow against an already-hosted image and return an
 * annotated overlay + explanation -- same "Explain AI" pattern as the civic
 * app's imageAnalysisService.explainImageUrl(), reimplemented independently
 * against the new workflow/classes.
 */
async function explainObservationEvidence(imageUrl, expectedHazardTypeCode = null) {
  const result = await runDisasterWorkflow({ type: 'url', value: imageUrl });
  const detections = Array.isArray(result.detections) ? result.detections : [];
  const outputImage = result.output_image;

  let annotatedImageBase64 = null;
  if (outputImage && outputImage.type === 'base64' && outputImage.value) {
    annotatedImageBase64 = outputImage.value;
  } else {
    // Fall back to drawing our own polygon overlay from mask points if the
    // workflow didn't return a pre-rendered image (same compositing
    // technique as the civic app's renderPotholeMaskOverlay, generalized to
    // any detection class with polygon points).
    try {
      const imgRes = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 15000 });
      const buffer = await renderDisasterMaskOverlay(Buffer.from(imgRes.data), detections);
      annotatedImageBase64 = buffer.toString('base64');
    } catch (overlayError) {
      console.warn('Disaster evidence overlay rendering failed (returning unannotated explanation only):', overlayError.message);
    }
  }

  return {
    success: true,
    annotatedImageBase64,
    detections,
    explanationText: buildExplanationText(detections, expectedHazardTypeCode),
  };
}

async function renderDisasterMaskOverlay(imageBuffer, detections) {
  const metadata = await sharp(imageBuffer).metadata();
  const width = metadata.width;
  const height = metadata.height;
  if (!width || !height) throw new DisasterWorkflowError('Unable to determine image dimensions for mask overlay');

  let svgPaths = '';
  for (const det of detections) {
    const rawPoints = det?.mask_points_px || det?.rim_points_px;
    if (!Array.isArray(rawPoints)) continue;
    const points = rawPoints.filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (points.length < 3) continue;
    const pointsStr = points.map((p) => `${p[0]},${p[1]}`).join(' ');
    svgPaths += `<polygon points="${pointsStr}" fill="rgba(220, 38, 38, 0.40)" stroke="#dc2626" stroke-width="4" stroke-linejoin="round" />`;

    const label = DISASTER_DAMAGE_LABELS[det.class] || det.class;
    const confText = `${label} ${Math.round((det.confidence || 0) * 100)}%`;
    const textWidth = confText.length * 9 + 16;
    const [minX, minY] = points[0];
    const tagX = Math.max(10, Math.min(Math.max(10, width - textWidth - 10), minX));
    const tagY = Math.max(25, Math.min(height - 10, minY - 10));
    svgPaths += `
            <rect x="${tagX}" y="${tagY - 18}" width="${textWidth}" height="24" rx="4" fill="#dc2626" />
            <text x="${tagX + 8}" y="${tagY - 1}" font-family="sans-serif" font-size="14" font-weight="bold" fill="#ffffff">${confText}</text>
        `;
  }

  const svgOverlay = `
        <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
            ${svgPaths}
        </svg>
    `;

  return sharp(imageBuffer)
    .composite([{ input: Buffer.from(svgOverlay), top: 0, left: 0 }])
    .jpeg({ quality: 90 })
    .toBuffer();
}

function buildExplanationText(detections, expectedHazardTypeCode) {
  if (!detections.length) {
    return 'The SAM3 disaster-damage workflow did not detect any recognized damage class in this image.';
  }
  const seen = new Set();
  const unique = detections.filter((d) => (seen.has(d.class) ? false : seen.add(d.class)));
  const summary = unique
    .map((d) => {
      const label = DISASTER_DAMAGE_LABELS[d.class] || d.class;
      const count = d.instance_count || 1;
      const conf = d.confidence != null ? ` (${Math.round(d.confidence * 100)}%)` : '';
      return `${count} × ${label}${conf}`;
    })
    .join(', ');

  let header = '';
  if (expectedHazardTypeCode) {
    const matched = unique.find((d) => DETECTION_CLASS_TO_HAZARD_TYPE[d.class] === expectedHazardTypeCode);
    if (matched) header = 'Selected damage type confirmed by the model. ';
  }
  return `${header}SAM3 segmentation detected: ${summary}.`;
}

module.exports = {
  runDisasterWorkflow,
  validateObservationEvidence,
  explainObservationEvidence,
  DisasterWorkflowError,
  DISASTER_DAMAGE_LABELS,
  DETECTION_CLASS_TO_HAZARD_TYPE,
};
