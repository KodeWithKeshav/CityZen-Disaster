/**
 * textAuthenticity.js (disaster fork)
 *
 * Disaster-domain fork of the civic app's services/TextAuthenticityService.js
 * -- same keyword + heuristic algorithm, but CATEGORY_KEYWORDS is keyed to
 * the disaster hazard_types (see database/disaster/002_seed_data.sql),
 * instead of the 7 civic issue classes. The civic file is left untouched --
 * still used by the old, unmounted routes/complaints.js.
 *
 * Checks whether an observation's free-text description is actually about
 * the hazard type it's filed under, and whether the text itself looks like
 * a genuine, substantive report rather than spam/gibberish/copy-paste
 * filler.
 *
 * fallen_tree, fallen_electric_pole and pothole's keyword lists are carried
 * over unchanged from the civic file -- the same physical concept, same
 * vocabulary, regardless of which app is reporting it. The other hazard
 * types are new lists written for this redesign.
 */

const priorityConfig = require('./priorityConfig');
const { HAZARD_TYPE_LABELS: CATEGORY_LABELS } = priorityConfig;

// Keyword sets per disaster hazard_type code (English + Hindi/Tamil/Telugu/
// Malayalam/Kannada, same convention as the civic file: common script forms
// plus transliterated loanwords where that's how citizens actually write/
// speak it). "others" is intentionally left empty -- free-form issues can't
// be keyword-matched, so they only go through the quality checks.
const CATEGORY_KEYWORDS = {
  flooded_road: [
    'flood', 'flooding', 'flooded', 'flooded road', 'water logging', 'waterlogged',
    'water-logging', 'standing water', 'rain water', 'submerged', 'submerged road',
    'knee deep', 'knee-deep', 'waist deep', 'road under water', 'road submerged',
    'overflowing drain', 'drain overflow', 'stagnant water', 'water on road',
    'जल जमाव', 'पानी भरा', 'बाढ़', 'जलभराव', 'सड़क पर पानी', 'सड़क डूबी', 'नाली', 'पानी में डूबी सड़क',
    'வெள்ளம்', 'தண்ணீர் தேங்குதல்', 'சாலையில் தண்ணீர்', 'சாலை மூழ்கியது', 'வடிகால்',
    'నీటి నిల్వ', 'వరద', 'రోడ్డు మీద నీరు', 'రోడ్డు మునిగింది', 'డ్రైనేజీ',
    'വെള്ളക്കെട്ട്', 'വെള്ളപ്പൊക്കം', 'റോഡിൽ വെള്ളം', 'റോഡ് വെള്ളത്തിനടിയിൽ', 'ഓട',
    'ನೀರು ನಿಲ್ಲುವಿಕೆ', 'ಪ್ರವಾಹ', 'ರಸ್ತೆಯಲ್ಲಿ ನೀರು', 'ರಸ್ತೆ ಮುಳುಗಿದೆ', 'ಚರಂಡಿ'
  ],
  waterlogged_area: [
    'waterlogged', 'waterlogging', 'flooded field', 'flooded yard', 'flooded compound',
    'flooded land', 'flooded ground', 'inundated', 'inundated area', 'standing water',
    'rain water collected', 'low lying area flooded', 'field underwater', 'farmland flooded',
    'courtyard flooded', 'backyard flooded',
    'खेत में पानी भरा', 'निचले इलाके में पानी', 'आंगन में पानी', 'जमीन डूबी',
    'வயலில் தண்ணீர்', 'தாழ்வான பகுதியில் வெள்ளம்', 'முற்றத்தில் தண்ணீர்',
    'పొలంలో నీరు', 'దిగువ ప్రాంతంలో వరద', 'వాకిట్లో నీరు',
    'പാടത്ത് വെള്ളം', 'താഴ്ന്ന പ്രദേശത്ത് വെള്ളപ്പൊക്കം', 'മുറ്റത്ത് വെള്ളം',
    'ಹೊಲದಲ್ಲಿ ನೀರು', 'ತಗ್ಗು ಪ್ರದೇಶದಲ್ಲಿ ಪ್ರವಾಹ', 'ಅಂಗಳದಲ್ಲಿ ನೀರು'
  ],
  building_damage: [
    'building', 'structure', 'structural', 'wall', 'walls', 'crack', 'cracks',
    'collapse', 'collapsed', 'collapsing', 'caved in', 'pillar', 'beam',
    'damaged structure', 'cracked wall', 'ceiling', 'roof', 'roof collapsed',
    'crumbling', 'debris falling', 'unsafe building', 'house damaged', 'house collapsed',
    'इमारत', 'दीवार', 'ढांचा', 'दरार', 'ढह गया', 'मकान टूटा', 'छत गिरी',
    'கட்டிடம்', 'சுவர்', 'கட்டமைப்பு', 'விரிசல்', 'இடிந்து விழுந்தது', 'வீடு சேதம்',
    'భవనం', 'గోడ', 'నిర్మాణం', 'పగులు', 'కూలిపోయింది', 'ఇల్లు దెబ్బతింది',
    'കെട്ടിടം', 'ഭിത്തി', 'ഘടന', 'വിള്ളൽ', 'തകർന്നു', 'വീട് തകർന്നു',
    'ಕಟ್ಟಡ', 'ಗೋಡೆ', 'ರಚನೆ', 'ಬಿರುಕು', 'ಕುಸಿದಿದೆ', 'ಮನೆ ಹಾನಿ'
  ],
  bridge_damage: [
    'bridge', 'bridge collapsed', 'bridge damaged', 'bridge washed away', 'culvert',
    'culvert damaged', 'flyover', 'flyover damaged', 'bridge pillar', 'bridge girder',
    'broken bridge', 'bridge cracked', 'bridge access cut off', 'bridge unsafe', 'causeway damaged',
    'पुल', 'पुल टूटा', 'पुल ढह गया', 'पुल बह गया', 'पुलिया', 'पुल क्षतिग्रस्त',
    'பாலம்', 'பாலம் இடிந்தது', 'பாலம் சேதம்', 'பாலம் அடித்துச் சென்றது',
    'వంతెన', 'వంతెన కూలిపోయింది', 'వంతెన దెబ్బతింది', 'వంతెన కొట్టుకుపోయింది',
    'പാലം', 'പാലം തകർന്നു', 'പാലം തകരാറിലായി', 'പാലം ഒലിച്ചുപോയി',
    'ಸೇತುವೆ', 'ಸೇತುವೆ ಕುಸಿದಿದೆ', 'ಸೇತುವೆ ಹಾನಿ', 'ಸೇತುವೆ ಕೊಚ್ಚಿಹೋಗಿದೆ'
  ],
  blocked_road_debris: [
    'debris', 'rubble', 'blocked road', 'road blocked', 'obstruction', 'obstructed',
    'fallen material', 'landslide', 'landslide debris', 'rocks on road', 'mud on road',
    'road closed', 'road impassable', 'path blocked', 'access blocked',
    'मलबा', 'सड़क बंद', 'रास्ता बंद', 'रुकावट', 'भूस्खलन',
    'சிதைவு', 'சாலை அடைப்பு', 'வழி அடைப்பு', 'நிலச்சரிவு',
    'శిథిలాలు', 'రోడ్డు మూసుకుపోయింది', 'దారి అడ్డుకున్నారు', 'కొండచరియలు విరిగిపడటం',
    'അവശിഷ്ടങ്ങൾ', 'റോഡ് അടഞ്ഞു', 'വഴി തടസ്സം', 'മണ്ണിടിച്ചിൽ',
    'ಅವಶೇಷಗಳು', 'ರಸ್ತೆ ಮುಚ್ಚಿದೆ', 'ದಾರಿ ಅಡಚಣೆ', 'ಭೂಕುಸಿತ'
  ],
  fallen_tree: [
    'tree', 'trees', 'fallen tree', 'fallen trees', 'branch', 'branches',
    'trunk', 'uprooted', 'blocking road', 'blocking the road', 'storm',
    'windstorm', 'leaves', 'fell down', 'toppled', 'timber',
    'पेड़', 'पेड़ गिरा', 'पेड़ गिर गया', 'डाली', 'शाखा',
    'மரம்', 'மரங்கள்', 'விழுந்த மரம்', 'கிளை',
    'చెట్టు', 'చెట్లు', 'పడిపోయిన చెట్టు', 'కొమ్మ',
    'മരം', 'മരങ്ങൾ', 'വീണ മരം', 'ശാഖ',
    'ಮರ', 'ಮರಗಳು', 'ಬಿದ್ದ ಮರ', 'ಕೊಂಬೆ'
  ],
  fallen_electric_pole: [
    'electric pole', 'electricity pole', 'power line', 'power lines', 'cable',
    'wire', 'wires', 'transformer', 'electricity', 'electrical', 'shock',
    'spark', 'sparks', 'downed line', 'downed wire', 'pole fallen',
    'fallen pole', 'live wire', 'short circuit', 'electrocution',
    'बिजली का खंभा', 'बिजली के तार', 'खंभा गिरा', 'करंट',
    'மின் கம்பம்', 'மின்சார கம்பம்', 'கம்பி', 'மின்சாரம்',
    'విద్యుత్ స్తంభం', 'కరెంట్ స్తంభం', 'వైర్లు', 'కరెంటు షాక్',
    'വൈദ്യുത തൂൺ', 'കറന്റ് തൂൺ', 'വയറുകൾ', 'ഷോക്ക്',
    'ವಿದ್ಯುತ್ ಕಂಬ', 'ಕರೆಂಟ್ ಕಂಬ', 'ತಂತಿಗಳು', 'ಶಾಕ್'
  ],
  public_facility_damage: [
    'school damaged', 'hospital damaged', 'government building damaged',
    'community center damaged', 'public building', 'public facility',
    'clinic damaged', 'anganwadi damaged', 'panchayat office damaged',
    'relief camp damaged', 'shelter damaged',
    'स्कूल क्षतिग्रस्त', 'अस्पताल क्षतिग्रस्त', 'सरकारी भवन क्षतिग्रस्त', 'राहत शिविर क्षतिग्रस्त',
    'பள்ளி சேதம்', 'மருத்துவமனை சேதம்', 'அரசு கட்டிடம் சேதம்', 'நிவாரண முகாம் சேதம்',
    'పాఠశాల దెబ్బతింది', 'ఆసుపత్రి దెబ్బతింది', 'ప్రభుత్వ భవనం దెబ్బతింది', 'సహాయ శిబిరం దెబ్బతింది',
    'സ്കൂൾ തകർന്നു', 'ആശുപത്രി തകർന്നു', 'സർക്കാർ കെട്ടിടം തകർന്നു', 'ദുരിതാശ്വാസ ക്യാമ്പ് തകർന്നു',
    'ಶಾಲೆ ಹಾನಿ', 'ಆಸ್ಪತ್ರೆ ಹಾನಿ', 'ಸರ್ಕಾರಿ ಕಟ್ಟಡ ಹಾನಿ', 'ಪರಿಹಾರ ಶಿಬಿರ ಹಾನಿ'
  ],
  pothole: [
    'pothole', 'potholes', 'pot hole', 'hole', 'holes', 'crater', 'craters',
    'road damage', 'damaged road', 'broken road', 'tar', 'asphalt', 'bitumen',
    'crack', 'cracks', 'sunken', 'depression', 'tyre', 'tire', 'wheel',
    'vehicle damage', 'bump', 'bumpy', 'uneven road', 'sinkhole',
    'गड्ढा', 'गड्ढे', 'सड़क के गड्ढे', 'सड़क क्षतिग्रस्त', 'पोथोल',
    'குழி', 'குழிகள்', 'சாலை குழி', 'சாலை சேதம்', 'ஹோல்', 'பாத்ஹோல்',
    'గుంత', 'గుంతలు', 'రోడ్డు గుంత', 'రోడ్డు దెబ్బతింది', 'హోల్', 'పొత్హోల్',
    'കുഴി', 'കുഴികൾ', 'റോഡ് കുഴി', 'റോഡ് കേടായി', 'ഹോൾ', 'പോത്ത്ഹോൾ',
    'ಗುಂಡಿ', 'ಗುಂಡಿಗಳು', 'ರಸ್ತೆ ಗುಂಡಿ', 'ರಸ್ತೆ ಹಾಳಾಗಿದೆ', 'ಹೋಲ್', 'ಪೊತ್ಹೋಲ್'
  ],
  others: []
};

const MIN_SUBSTANTIVE_LENGTH = 10;

function countKeywordHits(textLower, keywords) {
  let hits = 0;
  const matched = [];
  for (const kw of keywords) {
    if (textLower.includes(kw.toLowerCase())) {
      hits++;
      matched.push(kw);
    }
  }
  return { hits, matched };
}

/**
 * Score how well the text matches every known hazard type, so we can tell
 * "doesn't mention flood terms" apart from "clearly describes a different
 * hazard" (e.g. fallen_tree keywords showing up strongly in a report filed
 * as flooded_road).
 */
function scoreAllCategories(text) {
  const textLower = text.toLowerCase();
  const scores = {};
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (!keywords.length) continue;
    const { hits, matched } = countKeywordHits(textLower, keywords);
    scores[category] = { hits, matched, ratio: hits / keywords.length };
  }
  return scores;
}

/**
 * Heuristic text-quality checks: gibberish, keyboard-mashing, repeated
 * characters/words, or text far too short/generic to be a real report.
 */
function assessTextQuality(text) {
  const issues = [];
  const trimmed = text.trim();
  let qualityScore = 1.0;

  if (trimmed.length < MIN_SUBSTANTIVE_LENGTH) {
    issues.push('Description is too short to convey a real issue.');
    qualityScore -= 0.5;
  }

  if (/(.)\1{5,}/.test(trimmed)) {
    issues.push('Description contains long runs of repeated characters.');
    qualityScore -= 0.4;
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 4) {
    const uniqueWords = new Set(words.map(w => w.toLowerCase()));
    const diversity = uniqueWords.size / words.length;
    if (diversity < 0.35) {
      issues.push('Description repeats the same word(s) excessively.');
      qualityScore -= 0.3;
    }
  }

  const isLatinScript = /^[\x00-\x7F–-—‘-‟\s]*$/.test(trimmed);
  const letters = trimmed.replace(/[^a-zA-Z]/g, '');
  if (isLatinScript && letters.length >= 15) {
    const vowels = (letters.match(/[aeiouAEIOU]/g) || []).length;
    const vowelRatio = vowels / letters.length;

    const COMMON_WORDS = new Set([
      'the', 'is', 'a', 'an', 'to', 'and', 'of', 'in', 'on', 'at', 'this',
      'that', 'near', 'road', 'please', 'help', 'has', 'have', 'been',
      'there', 'it', 'are', 'for', 'with', 'my', 'our', 'we', 'i',
      'not', 'no', 'very', 'be', 'was', 'were', 'here', 'they', 'due',
      'from', 'because', 'since', 'over', 'area', 'street',
    ]);
    const tokens = trimmed.toLowerCase().match(/[a-z]+/g) || [];
    const hasCommonWord = tokens.some(t => COMMON_WORDS.has(t));

    if (vowelRatio < 0.15 || (tokens.length >= 4 && !hasCommonWord)) {
      issues.push('Description does not read like real words (possible gibberish).');
      qualityScore -= 0.5;
    }
  }

  return { qualityScore: Math.max(0, qualityScore), issues };
}

/**
 * Main entry point. Combines hazard-type relevance matching with text-
 * quality heuristics to produce an authenticity verdict for an
 * observation's description.
 */
function analyzeTextAuthenticity({ text, title, category, imagePrimaryClass } = {}) {
  const safeText = typeof text === 'string' ? text : '';
  const safeTitle = typeof title === 'string' ? title.trim() : '';
  const reasons = [];

  let qualityScore = 1.0;
  let qualityIssues = [];
  if (safeText.trim().length > 0 || !safeTitle) {
    ({ qualityScore, issues: qualityIssues } = assessTextQuality(safeText));
  }
  reasons.push(...qualityIssues);

  const categoryScores = scoreAllCategories(safeText);
  const normCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';
  const declaredCategory = Object.prototype.hasOwnProperty.call(CATEGORY_KEYWORDS, normCategory)
    ? normCategory
    : null;
  const declaredScore = declaredCategory ? categoryScores[declaredCategory] : null;
  const normImageClass = typeof imagePrimaryClass === 'string' ? imagePrimaryClass.trim().toLowerCase() : '';

  let bestAlt = null;
  for (const [cat, s] of Object.entries(categoryScores)) {
    if (cat === declaredCategory) continue;
    if (s.hits === 0) continue;
    if (!bestAlt || s.hits > bestAlt.hits) {
      bestAlt = { category: cat, ...s };
    }
  }

  let mismatchDetected = false;
  let suggestedCategory = null;
  let categoryMatchScore = 1.0;

  if (declaredCategory && CATEGORY_KEYWORDS[declaredCategory].length > 0) {
    const declaredHits = declaredScore ? declaredScore.hits : 0;
    const altHits = bestAlt ? bestAlt.hits : 0;

    if (declaredHits === 0 && altHits >= 2) {
      mismatchDetected = true;
      suggestedCategory = bestAlt.category;
      categoryMatchScore = 0.1;
      reasons.push(
        `Description doesn't mention anything about "${CATEGORY_LABELS[declaredCategory]}", but strongly matches ` +
        `"${CATEGORY_LABELS[bestAlt.category]}" instead.`
      );
    } else if (declaredHits === 0 && safeText.trim().length >= MIN_SUBSTANTIVE_LENGTH) {
      mismatchDetected = true;
      categoryMatchScore = 0.4;
      reasons.push(
        `Description doesn't mention typical "${CATEGORY_LABELS[declaredCategory]}" terms — please confirm it matches the selected hazard type.`
      );
    } else if (declaredHits > 0 && altHits > declaredHits) {
      mismatchDetected = true;
      suggestedCategory = bestAlt.category;
      categoryMatchScore = 0.5;
      reasons.push(
        `Description matches "${CATEGORY_LABELS[bestAlt.category]}" more closely than the selected ` +
        `"${CATEGORY_LABELS[declaredCategory]}" hazard type.`
      );
    } else {
      categoryMatchScore = Math.min(1, 0.6 + declaredHits * 0.15);
    }
  }

  let titleMismatchDetected = false;
  if (safeTitle && declaredCategory && CATEGORY_KEYWORDS[declaredCategory].length > 0) {
    const titleScores = scoreAllCategories(safeTitle);
    const declaredTitleHits = titleScores[declaredCategory]?.hits || 0;

    let bestTitleAlt = null;
    for (const [cat, s] of Object.entries(titleScores)) {
      if (cat === declaredCategory) continue;
      if (s.hits === 0) continue;
      if (!bestTitleAlt || s.hits > bestTitleAlt.hits) {
        bestTitleAlt = { category: cat, ...s };
      }
    }

    if (declaredTitleHits === 0 && bestTitleAlt) {
      titleMismatchDetected = true;
      mismatchDetected = true;
      suggestedCategory = suggestedCategory || bestTitleAlt.category;
      categoryMatchScore = Math.min(categoryMatchScore, 0.3);
      reasons.push(
        `Title doesn't mention anything about "${CATEGORY_LABELS[declaredCategory]}", but matches ` +
        `"${CATEGORY_LABELS[bestTitleAlt.category]}" instead.`
      );
    }
  }

  if (
    normImageClass &&
    Object.prototype.hasOwnProperty.call(CATEGORY_KEYWORDS, normImageClass) &&
    normImageClass !== declaredCategory
  ) {
    reasons.push(
      `The uploaded photo was detected as "${CATEGORY_LABELS[normImageClass] || normImageClass}", ` +
      `which differs from the selected hazard type "${declaredCategory ? CATEGORY_LABELS[declaredCategory] : category}".`
    );
    mismatchDetected = true;
    suggestedCategory = suggestedCategory || normImageClass;
    categoryMatchScore = Math.min(categoryMatchScore, 0.3);
  }

  const authenticityScore = Math.max(0, Math.min(1,
    (categoryMatchScore * priorityConfig.AUTHENTICITY_WEIGHTS.categoryMatch) +
    (qualityScore * priorityConfig.AUTHENTICITY_WEIGHTS.textQuality)
  ));

  const flagged = authenticityScore < priorityConfig.AUTHENTICITY_THRESHOLDS.flag;

  return {
    authenticityScore: parseFloat(authenticityScore.toFixed(2)),
    flagged,
    mismatchDetected,
    titleMismatchDetected,
    suggestedCategory,
    reasons,
    qualityIssues,
    categoryMatch: declaredScore,
  };
}

const ModelAuthenticityService = require('./modelAuthenticity');

/**
 * Blended authenticity check -- see the civic file's identical function for
 * the full rationale. Always runs the rule-based analyzeTextAuthenticity()
 * above, and races the disaster-domain zero-shot model check
 * (./modelAuthenticity.js) against a timeout.
 */
async function analyzeTextAuthenticityBlended({ text, title, category, imagePrimaryClass, language } = {}) {
  const normalizedCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';
  const ruleBased = analyzeTextAuthenticity({ text, title, category: normalizedCategory || category, imagePrimaryClass });

  const modelResult = await ModelAuthenticityService.analyzeWithModel({ text, title, category: normalizedCategory || category });

  const { hardBlock, flag } = priorityConfig.AUTHENTICITY_THRESHOLDS;

  if (!modelResult.available) {
    const score = ruleBased.authenticityScore;
    return {
      ...ruleBased,
      hardBlocked: score < hardBlock,
      flagged: score < flag,
      ruleBasedScore: score,
      modelScore: null,
      blendedScore: score,
      source: 'rule-based-fallback',
    };
  }

  const genuinenessScore = typeof modelResult.genuinenessScore === 'number'
    ? modelResult.genuinenessScore
    : (modelResult.spamScore ?? 0);
  const spamLikelihood = typeof modelResult.spamLikelihood === 'number'
    ? modelResult.spamLikelihood
    : (1 - genuinenessScore);

  const modelScore =
    modelResult.categoryScore * priorityConfig.AUTHENTICITY_WEIGHTS.categoryMatch +
    genuinenessScore * priorityConfig.AUTHENTICITY_WEIGHTS.textQuality;

  const { model: modelWeight, rule: ruleWeight } = priorityConfig.MODEL_VS_RULE_WEIGHTS;
  const blendedScore = Math.max(0, Math.min(1,
    modelScore * modelWeight + ruleBased.authenticityScore * ruleWeight
  ));

  const reasons = [...ruleBased.reasons];
  if (spamLikelihood > 0.6) {
    reasons.push('The description reads like spam or gibberish to the multilingual content model.');
  }
  if (normalizedCategory && CATEGORY_LABELS[normalizedCategory] && modelResult.categoryScore < 0.3) {
    reasons.push(
      `The multilingual content model does not find this description consistent with "${CATEGORY_LABELS[normalizedCategory]}".`
    );
  }

  return {
    ...ruleBased,
    authenticityScore: parseFloat(blendedScore.toFixed(2)),
    reasons,
    hardBlocked: blendedScore < hardBlock,
    flagged: blendedScore < flag,
    ruleBasedScore: ruleBased.authenticityScore,
    modelScore: parseFloat(modelScore.toFixed(2)),
    blendedScore: parseFloat(blendedScore.toFixed(2)),
    source: 'blended',
  };
}

module.exports = {
  analyzeTextAuthenticity,
  analyzeTextAuthenticityBlended,
  CATEGORY_KEYWORDS,
  CATEGORY_LABELS,
};
