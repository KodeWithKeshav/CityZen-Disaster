/**
 * Lightweight token-overlap text similarity -- no ML model, no external
 * call. Replaces the civic consolidation matcher's Kalman
 * severity-consistency signal (see incidentConsolidation.js module doc)
 * with a direct, explainable check: do these two descriptions share enough
 * vocabulary to plausibly describe the same physical incident.
 *
 * Deliberately simple (Jaccard similarity over normalized, stop-word-free
 * token sets) rather than a TF-IDF/embedding model -- disaster descriptions
 * are short and often multilingual, and a heavier model would need
 * per-language tuning this first research version doesn't scope in (see
 * proposal section 11, "out of scope initially").
 */

// A small, English-centric stop-word list -- this is a coarse signal, not a
// precise NLP pipeline, so non-English text simply has fewer words filtered
// (a slightly noisier Jaccard score, not a crash or a silently-zeroed one).
const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'and', 'or', 'of', 'in', 'on',
  'at', 'to', 'for', 'with', 'this', 'that', 'it', 'there', 'here', 'has', 'have', 'had',
  'near', 'by', 'from', 'very', 'much', 'some', 'road', 'area',
]);

function tokenize(text) {
  if (typeof text !== 'string') return new Set();
  const words = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  return new Set(words);
}

/**
 * Jaccard similarity (|intersection| / |union|) between the token sets of
 * two descriptions, in [0,1]. Returns 0.5 (neutral -- same "no evidence
 * either way" convention as the civic matcher's missing-hash default) when
 * either text is missing/empty, since absence of text isn't evidence
 * against a match.
 */
function textSimilarity(textA, textB) {
  const setA = tokenize(textA);
  const setB = tokenize(textB);
  if (setA.size === 0 || setB.size === 0) return 0.5;

  let intersectionSize = 0;
  for (const word of setA) {
    if (setB.has(word)) intersectionSize += 1;
  }
  const unionSize = setA.size + setB.size - intersectionSize;
  return unionSize === 0 ? 0.5 : intersectionSize / unionSize;
}

module.exports = { textSimilarity, tokenize };
