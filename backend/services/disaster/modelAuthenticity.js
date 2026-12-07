/**
 * ModelAuthenticityService (disaster fork)
 *
 * Disaster-domain fork of the civic app's services/ModelAuthenticityService.js
 * -- same provider logic (Groq primary, HF zero-shot fallback), same
 * rank-aware scoring, same never-throws/timeout discipline, but reframed
 * around the 10 disaster damage categories instead of the 7 civic ones, so
 * the LLM/zero-shot prompt and candidate labels actually match what this app
 * reports. The civic file is left untouched -- still used by the old,
 * unmounted routes/complaints.js.
 *
 * Multilingual, model-based half of the observation-authenticity check.
 * Never throws: on any failure (missing key, timeout, HF cold-start 503,
 * network error) this resolves to `{ available: false }` so callers
 * (textAuthenticity.js's analyzeTextAuthenticityBlended) fall back to the
 * rule-based score alone.
 */

const axios = require('axios');
// Keyed by hazard_types.code -- see priorityConfig.js's HAZARD_TYPE_LABELS
// module doc for why this isn't evidenceVerification.js's DISASTER_DAMAGE_LABELS.
const { HAZARD_TYPE_LABELS: CATEGORY_LABELS } = require('./priorityConfig');

const HF_MODEL = process.env.HF_AUTHENTICITY_MODEL || 'MoritzLaurer/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7';
const HF_API_URL = `https://router.huggingface.co/hf-inference/models/${HF_MODEL}`;
const CALL_TIMEOUT_MS = 7000;
const OUTER_TIMEOUT_MS = 8000;

const GENUINENESS_LABELS = [
  'a genuine post-disaster damage report',
  'spam or irrelevant text',
  'gibberish or nonsensical text',
];

function getHfApiKey() {
  return (
    process.env.HUGGING_FACE_API_KEY ||
    process.env.HUGGINGFACE_API_TOKEN ||
    process.env.HF_TOKEN ||
    ''
  ).trim();
}

async function callZeroShot(text, candidateLabels) {
  const apiKey = getHfApiKey();
  const response = await axios.post(
    HF_API_URL,
    { inputs: text, parameters: { candidate_labels: candidateLabels, multi_label: false } },
    {
      headers: { Authorization: `Bearer ${apiKey}` },
      timeout: CALL_TIMEOUT_MS,
    }
  );
  return response.data;
}

const GROQ_API_BASE = (process.env.GROQ_API_BASE || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const GROQ_AUTHENTICITY_MODEL = process.env.GROQ_AUTHENTICITY_MODEL || 'openai/gpt-oss-20b';

function getGroqApiKey() {
  return (process.env.GROQ_API_KEY || '').trim();
}

function toZeroShotResult(distribution, candidateLabels) {
  const raw = candidateLabels.map((label) => {
    const value = Number(distribution && distribution[label]);
    return Number.isFinite(value) && value > 0 ? value : 0;
  });
  const total = raw.reduce((sum, v) => sum + v, 0);
  if (total <= 0) throw new Error('Groq returned no usable probabilities');
  return candidateLabels
    .map((label, i) => ({ label, score: raw[i] / total }))
    .sort((a, b) => b.score - a.score)
    .reduce((acc, { label, score }) => {
      acc.labels.push(label);
      acc.scores.push(score);
      return acc;
    }, { labels: [], scores: [] });
}

async function callGroqClassifier(text, candidateCategoryLabels) {
  const systemPrompt =
    'You are a strict classifier for a post-disaster damage reporting app (India). Reports may be in English, ' +
    'Hindi, Tamil, Telugu, Kannada, Malayalam or mixed/romanized, and describe real physical damage (flooding, ' +
    'collapsed or cracked structures, damaged bridges, blocked roads, fallen trees/poles, damaged public ' +
    'facilities, potholes) seen after a flood or other disaster. Return ONLY a JSON object:\n' +
    '{"category": {<label>: <probability>, ...}, "genuineness": {<label>: <probability>, ...}}\n' +
    `- "category": a probability for EVERY one of these labels, summing to 1: ${JSON.stringify(candidateCategoryLabels)}\n` +
    `- "genuineness": a probability for EVERY one of these labels, summing to 1: ${JSON.stringify(GENUINENESS_LABELS)}\n` +
    'Use exactly these label strings as keys. No explanations.';

  const response = await axios.post(
    `${GROQ_API_BASE}/chat/completions`,
    {
      model: GROQ_AUTHENTICITY_MODEL,
      temperature: 0,
      reasoning_effort: 'low',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Report text:\n"""${text}"""` },
      ],
    },
    {
      headers: { Authorization: `Bearer ${getGroqApiKey()}`, 'Content-Type': 'application/json' },
      timeout: CALL_TIMEOUT_MS,
    }
  );

  const content = response.data?.choices?.[0]?.message?.content;
  const parsed = JSON.parse(content || '{}');
  return {
    categoryResult: toZeroShotResult(parsed.category, candidateCategoryLabels),
    genuinenessResult: toZeroShotResult(parsed.genuineness, GENUINENESS_LABELS),
  };
}

function scoreForLabel(result, label) {
  if (!result || !Array.isArray(result.labels) || !Array.isArray(result.scores)) return 0;
  const idx = result.labels.indexOf(label);
  return idx === -1 ? 0 : result.scores[idx];
}

/**
 * Rank-aware confidence -- see the civic ModelAuthenticityService.js's
 * identical function for the full rationale (softmax-across-many-labels
 * under-counts a correct match on short/code-switched text).
 */
function rankAwareConfidence(result, label) {
  if (!result || !Array.isArray(result.labels) || !Array.isArray(result.scores) || result.labels.length === 0) {
    return 0;
  }
  const idx = result.labels.indexOf(label);
  if (idx === -1) return 0;

  const score = result.scores[idx];
  const topLabel = result.labels[0];
  const topScore = result.scores[0];

  if (topLabel === label) {
    return Math.max(score, 0.75);
  }

  const gap = topScore - score;
  return Math.max(0, score - gap * 0.3);
}

/**
 * @param {object} params
 * @param {string} params.text - the observation description
 * @param {string} [params.title] - the observation title
 * @param {string} params.category - the declared/detected hazard_type code
 *   (one of evidenceVerification.DISASTER_DAMAGE_LABELS' keys)
 */
async function analyzeWithModel({ text, title, category } = {}) {
  const groqKey = getGroqApiKey();
  const hfKey = getHfApiKey();
  if ((!groqKey && !hfKey) || typeof text !== 'string' || !text.trim()) {
    return { available: false };
  }

  const safeTitle = typeof title === 'string' ? title.trim() : '';
  const classificationText = safeTitle ? `${safeTitle}. ${text}` : text;
  const normalizedCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';
  const categoryLabel = CATEGORY_LABELS[normalizedCategory];
  const candidateCategoryLabels = [
    ...Object.values(CATEGORY_LABELS).filter(Boolean),
    'none of these',
  ];

  const work = (async () => {
    let categoryResult = null;
    let genuinenessResult = null;
    let provider = null;

    if (groqKey) {
      try {
        ({ categoryResult, genuinenessResult } = await callGroqClassifier(classificationText, candidateCategoryLabels));
        if (!categoryLabel) categoryResult = null;
        provider = 'groq';
      } catch (error) {
        console.error('disaster/modelAuthenticity: Groq call failed:', error.response?.status || error.message);
        if (!hfKey) throw error;
      }
    }

    if (!provider) {
      [categoryResult, genuinenessResult] = await Promise.all([
        categoryLabel ? callZeroShot(classificationText, candidateCategoryLabels) : Promise.resolve(null),
        callZeroShot(classificationText, GENUINENESS_LABELS),
      ]);
      provider = 'huggingface';
    }

    const categoryScore = categoryLabel ? rankAwareConfidence(categoryResult, categoryLabel) : 1;
    const genuinenessScore = scoreForLabel(genuinenessResult, GENUINENESS_LABELS[0]);
    const spamLikelihood =
      scoreForLabel(genuinenessResult, GENUINENESS_LABELS[1]) +
      scoreForLabel(genuinenessResult, GENUINENESS_LABELS[2]);

    return {
      available: true,
      provider,
      categoryScore,
      genuinenessScore,
      spamLikelihood,
      spamScore: genuinenessScore,
      rawLabels: { categoryResult, genuinenessResult },
    };
  })();

  work.catch(() => {});

  let timeoutId;
  const timeout = new Promise((resolve) => {
    timeoutId = setTimeout(() => resolve({ available: false, reason: 'timeout' }), OUTER_TIMEOUT_MS);
    if (typeof timeoutId.unref === 'function') timeoutId.unref();
  });

  try {
    return await Promise.race([work, timeout]);
  } catch (error) {
    console.error('disaster/modelAuthenticity: model check failed:', error.message);
    return { available: false, reason: error.message };
  } finally {
    clearTimeout(timeoutId);
  }
}

module.exports = { analyzeWithModel };
