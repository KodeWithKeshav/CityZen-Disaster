const express = require('express');
const router = express.Router();
const axios = require('axios');

const { ChatbotKnowledgeMatcher } = require('../services/ChatbotKnowledgeBase');
const TranslationService = require('../services/TranslationService');

// ─── Init ─────────────────────────────────────────────────────────────────────
let knowledgeMatcher;
const initKB = () => {
  try {
    knowledgeMatcher = new ChatbotKnowledgeMatcher();
    console.log('✅ Chatbot Knowledge Base initialised');
    return true;
  } catch (e) {
    console.error('❌ KB init failed:', e);
    return false;
  }
};
initKB();

const GROQ_API_BASE = process.env.GROQ_API_BASE || 'https://api.groq.com/openai/v1';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const GROQ_TIMEOUT_MS = 15000;
const KB_CONFIDENCE_THRESHOLD = 0.55;
const MAX_SESSIONS = 200;

// In-memory sessions
const sessions = new Map();

// ─── Navigation Tool Definitions ──────────────────────────────────────────────
const NAV_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'navigate_to_page',
      description:
        'Navigate the user to a specific page/section of the CityZen app. ' +
        'Call this when the user asks how to reach a feature, or says they want to go somewhere.',
      parameters: {
        type: 'object',
        properties: {
          page: {
            type: 'string',
            enum: ['feed', 'dashboard', 'submit', 'map', 'reports', 'chatbot', 'feedback', 'transparency'],
            description: 'The target page slug',
          },
          reason: {
            type: 'string',
            description: 'Brief explanation shown to the user before navigating',
          },
        },
        required: ['page', 'reason'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'start_guided_tour',
      description:
        'Start an interactive, narrated walkthrough that takes the user through a task inside the app, step by step. ' +
        'Use "report_issue" when the user asks how to report / submit / file a civic issue or complaint. ' +
        'Use "nearby_issues" when the user asks how to see, find or view issues or complaints near them, or how to see an issue\'s details. ' +
        'Prefer this over navigate_to_page for these two tasks.',
      parameters: {
        type: 'object',
        properties: {
          tour: { type: 'string', enum: ['report_issue', 'nearby_issues'] },
        },
        required: ['tour'],
      },
    },
  },
];

const TOURS = {
  report_issue: {
    label: 'Report an issue',
    reply: "Sure! I'll walk you through reporting an issue step by step, with voice guidance. Tap **Start guide** to begin.",
  },
  nearby_issues: {
    label: 'Issues near you',
    reply: "Happy to show you! I'll guide you through the map and how to open an issue's details, with voice guidance. Tap **Start guide** to begin.",
  },
};

// Deterministic detection of the two guided-tour intents (runs on English
// text; non-English messages are translated first).
const HOW_WORDS = /\b(how|guide|help me|show me|walk me|teach me|steps? to|want to|wanna|need to|where (do|can) i|i'?d like to)\b/;
// Questions about what happens next (or capability questions) get answers, not a tour.
const OTHER_QUESTION = /\b(what happens|after i (report|submit)|status|priority|why|how long|when will)\b/;
function detectTourIntent(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  const nearby = /\b(near me|nearby|near by|around me|close to me|my area|my locality|my street|in my neighbou?rhood)\b/.test(t)
    || /\b(see|view|find|check|show|look at|browse)\b.{0,30}\b(issues?|complaints?|reports?|problems?)\b/.test(t) && /\b(near|around|area|local|map|details?)\b/.test(t);
  if (nearby) return 'nearby_issues';
  const reportVerb = /\b(report|submit|file|raise|lodge|register|post)\b/.test(t)
    && /\b(issue|complaint|problem|pothole|garbage|tree|pole|waterlogging|cattle|damage)s?\b|\b(report|complain)\b/.test(t);
  if (reportVerb && HOW_WORDS.test(t) && !OTHER_QUESTION.test(t)) return 'report_issue';
  return null;
}

const PAGE_LABELS = {
  feed:         'Complaint Feed',
  dashboard:    'Dashboard',
  submit:       'Submit Complaint',
  map:          'Complaint Map',
  reports:      'Personal Reports',
  chatbot:      'AI Assistant',
  feedback:     'Feedback',
  transparency: 'Transparency',
};

// ─── System prompt ────────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are the assistant inside **CityZen**, a civic issue reporting app used in Indian cities.

## What you know about CityZen (only state these facts; never invent features or data)
- Citizens report 7 issue types: pothole, fallen tree, garbage dumping, stray cattle, fallen electric pole, structural damage, waterlogging.
- Reporting has 3 steps: (1) Photo - the AI recognises the issue and suggests a category to confirm; (2) Describe - tap the mic and speak in English, Hindi, Tamil, Telugu, Kannada or Malayalam (language detected automatically, text can be edited); (3) Confirm - location comes from the device's GPS (cannot be moved by hand), optional "Hide my exact location", then Send report.
- If the same issue exists within 40 m, the citizen can add a vote instead. One vote per person/device.
- Priority uses photo evidence, nearby facilities (hospitals, schools, fire stations), urgency in the description and votes; levels are Critical, High, Medium, Low, Minimal.
- VPNs, timezone mismatches and location-changing extensions block submission.
- Citizens track reports in My Reports, see issues on the Map (heatmap or pins) and the Feed, rate fixes and reopen them.
- For life-threatening emergencies, tell them to call 112 first.

## Scope (strict)
Only help with: using CityZen, reporting and tracking civic issues, and general civic or municipal questions directly related to those issues.
For anything else (general knowledge, coding, maths, news, sports, entertainment, personal advice, other apps), reply with ONE short sentence saying you can only help with CityZen and civic issues, and suggest one thing you can help with. Do not answer the off-topic part at all.

## Tools
- When the user asks how to report/submit/file an issue, or how to see/find/view issues near them or an issue's details, call **start_guided_tour**.
- When the user simply wants to open a page, call **navigate_to_page**.

## Formatting
- Start with a one-line direct answer. Keep the whole reply under 120 words.
- Use numbered steps for procedures and short "- " bullets for lists. Bold the exact button or page names.
- No tables, no headings, no emojis, no filler like "Great question".`;

// ─── GROQ call with tool support ─────────────────────────────────────────────
async function createGroqChatCompletion(payload) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ client not initialised — check GROQ_API_KEY');

  const response = await axios.post(
    `${GROQ_API_BASE}/chat/completions`,
    payload,
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: GROQ_TIMEOUT_MS,
    }
  );
  return response.data;
}

async function callGroq(userMessage, history = [], language = 'en') {
  const safeLanguage = TranslationService.normalizeLang(language);
  const targetLangName = TranslationService.LANGUAGE_NAMES[safeLanguage] || 'English';

  const sanitizedHistory = Array.isArray(history)
    ? history
        .filter(m => m && typeof m.text === 'string' && m.text.trim().length > 0)
        .map(m => ({ role: m.type === 'bot' ? 'assistant' : 'user', content: m.text }))
    : [];

  const languageDirective = safeLanguage !== 'en'
    ? `\n\nIMPORTANT: Always reply in ${targetLangName} (${safeLanguage}), regardless of the language of the system instructions.`
    : '';

  const messages = [
    { role: 'system', content: `${SYSTEM_PROMPT}${languageDirective}` },
    ...sanitizedHistory,
    { role: 'user', content: userMessage },
  ];

  const response = await createGroqChatCompletion({
    model: GROQ_MODEL,
    messages,
    tools: NAV_TOOLS,
    tool_choice: 'auto',
    temperature: 0.4,
    max_tokens: 700,
  });

  const msg = response?.choices?.[0]?.message;
  if (!msg) throw new Error('Empty response from Groq API');

  // ── Tool call: navigation ──
  if (msg.tool_calls && msg.tool_calls.length > 0) {
    const call = msg.tool_calls[0];
    let args;
    try {
      args = JSON.parse(call.function?.arguments || '{}');
    } catch {
      throw new Error('Invalid tool call arguments from Groq API');
    }

    if (call.function?.name === 'start_guided_tour') {
      const tour = TOURS[args?.tour] ? args.tour : null;
      if (!tour) throw new Error('Unknown guided tour from Groq API');
      return {
        reply:      TOURS[tour].reply,
        action:     { type: 'tour', tour, label: TOURS[tour].label },
        source:     'tour',
        confidence: 0.9,
      };
    }

    const isValidPage = typeof args?.page === 'string' && Object.prototype.hasOwnProperty.call(PAGE_LABELS, args.page);
    const pageName = isValidPage ? PAGE_LABELS[args.page] : null;

    const followUpMessages = [
      ...messages,
      {
        role: 'assistant',
        content: msg.content || '',
        tool_calls: msg.tool_calls,
      },
      {
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(
          isValidPage
            ? { success: true, navigatedTo: args.page }
            : { success: false, error: 'Unknown page slug' }
        ),
      },
    ];

    const followUp = await createGroqChatCompletion({
      model: GROQ_MODEL,
      messages: followUpMessages,
      temperature: 0.5,
      max_tokens: 512,
    });

    const followUpReply = followUp?.choices?.[0]?.message?.content;
    if (!followUpReply) throw new Error('Empty follow-up response from Groq API');

    return {
      reply:      followUpReply,
      action:     isValidPage ? { type: 'navigate', page: args.page, label: pageName } : null,
      source:     'groq_tool',
      confidence: 0.9,
    };
  }

  if (!msg.content) throw new Error('Empty response from Groq API');

  return {
    reply:      msg.content,
    action:     null,
    source:     'groq',
    confidence: 0.85,
  };
}

// ─── POST /api/chatbot/message ────────────────────────────────────────────────
router.post('/message', async (req, res) => {
  try {
    const { message, conversationHistory = [], userId = 'anonymous', language = 'en' } = req.body || {};

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }

    const trimmedMessage = message.trim();
    const normalizedUserId = (typeof userId === 'string' && userId.trim()) ? userId.trim() : 'anonymous';
    const targetLang = TranslationService.normalizeLang(language);

    if (!knowledgeMatcher) {
      initKB();
      if (!knowledgeMatcher) {
        return res.status(503).json({ success: false, error: 'Chatbot initialising, try again shortly' });
      }
    }

    let session = sessions.get(normalizedUserId) || { messages: [], startTime: new Date() };
    // Use client-supplied history as prior context if this in-memory session has none (e.g. after restart)
    const priorMessages = session.messages.length > 0
      ? session.messages.slice(-8)
      : (Array.isArray(conversationHistory) ? conversationHistory.slice(-8) : []);

    session.messages.push({ type: 'user', text: trimmedMessage, timestamp: new Date() });

    // ── 1. English version of the message (for intent + KB matching) ──
    let matchInput = trimmedMessage;
    const looksEnglish = /^[\x00-\x7F]*$/.test(trimmedMessage);
    if (targetLang !== 'en' || !looksEnglish) {
      try {
        const translatedInput = await TranslationService.translateText(trimmedMessage, 'en');
        if (translatedInput && translatedInput.trim()) matchInput = translatedInput.trim();
      } catch {
        // Keep original message if English translation fails
      }
    }
    let match = knowledgeMatcher.findBestMatch(matchInput, priorMessages);

    // ── 2. Guided tours: "how do I report an issue", "issues near me" ──
    const tourIntent = detectTourIntent(matchInput);

    console.log(`🤖 KB match: category=${match.category}, confidence=${match.confidence}, lang=${targetLang}`);

    let reply, action = null, source, confidence;

    if (tourIntent) {
      reply      = TOURS[tourIntent].reply;
      action     = { type: 'tour', tour: tourIntent, label: TOURS[tourIntent].label };
      source     = 'tour';
      confidence = 0.95;
    } else if (match.confidence >= KB_CONFIDENCE_THRESHOLD) {
      reply      = match.text;
      confidence = match.confidence;
      source     = 'knowledge_base';
    } else {
      console.log('⚡ KB confidence low — calling GROQ');
      try {
        const groqResult = await callGroq(trimmedMessage, priorMessages, targetLang);
        reply      = groqResult.reply;
        action     = groqResult.action;
        source     = groqResult.source;
        confidence = groqResult.confidence;
      } catch (groqErr) {
        console.error('❌ GROQ error:', groqErr.message);
        reply      = match.text || "I'm not sure about that. Could you rephrase your question?";
        source     = 'knowledge_base_fallback';
        confidence = match.confidence || 0.3;
      }
    }

    let followUpSuggestions = tourIntent ? [] : knowledgeMatcher.getFollowUpSuggestions(match.category, matchInput);
    let suggestedActions = Array.isArray(match.suggestedActions) ? [...match.suggestedActions] : [];

    // Ensure reply (when not already generated by Groq in targetLang), action label,
    // followUpSuggestions, and suggestedActions are localized to targetLang
    if (targetLang !== 'en') {
      const toTranslate = [];
      const shouldTranslateReply = source !== 'groq';
      if (shouldTranslateReply) toTranslate.push(reply);

      const hasNavLabel = Boolean(action?.label);
      const navLabelIdx = toTranslate.length;
      if (hasNavLabel) toTranslate.push(action.label);

      const suggestionsStartIdx = toTranslate.length;
      if (Array.isArray(followUpSuggestions) && followUpSuggestions.length > 0) {
        followUpSuggestions.forEach((s) => toTranslate.push(s));
      }

      const actionsStartIdx = toTranslate.length;
      if (suggestedActions.length > 0) {
        suggestedActions.forEach((a) => toTranslate.push(a));
      }

      if (toTranslate.length > 0) {
        try {
          const { translations } = await TranslationService.translateBatch(toTranslate, targetLang);
          if (shouldTranslateReply) {
            reply = translations[0] || reply;
          }
          if (hasNavLabel) {
            action = { ...action, label: translations[navLabelIdx] || action.label };
          }
          if (Array.isArray(followUpSuggestions) && followUpSuggestions.length > 0) {
            followUpSuggestions = followUpSuggestions.map((s, idx) => translations[suggestionsStartIdx + idx] || s);
          }
          if (suggestedActions.length > 0) {
            suggestedActions = suggestedActions.map((a, idx) => translations[actionsStartIdx + idx] || a);
          }
        } catch (txErr) {
          console.warn('⚠️ Chatbot localization fallback:', txErr.message);
        }
      }
    }

    session.messages.push({ type: 'bot', text: reply, action, source, confidence, timestamp: new Date() });
    // Refresh insertion order for true LRU eviction
    sessions.delete(normalizedUserId);
    sessions.set(normalizedUserId, session);
    if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);

    res.json({
      success: true,
      reply,
      confidence,
      category:            match.category,
      source,
      action,
      suggestedActions,
      followUpSuggestions,
      sessionId:           normalizedUserId,
      language:            targetLang,
    });

  } catch (err) {
    console.error('❌ Chatbot error:', err);
    res.status(500).json({
      success: false,
      error: 'Failed to process message',
      ...(process.env.NODE_ENV === 'development' ? { details: err.message } : {}),
    });
  }
});

// ─── GET /api/chatbot/history/:userId ────────────────────────────────────────
router.get('/history/:userId', (req, res) => {
  const session = sessions.get(req.params.userId);
  res.json({
    success:       true,
    messages:      session ? session.messages.slice(-30) : [],
    sessionExists: !!session,
    startTime:     session?.startTime,
  });
});

// ─── DELETE /api/chatbot/history/:userId ─────────────────────────────────────
router.delete('/history/:userId', (req, res) => {
  sessions.delete(req.params.userId);
  res.json({ success: true, message: 'History cleared' });
});

module.exports = router;

module.exports.detectTourIntent = detectTourIntent;
