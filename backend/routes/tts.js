/**
 * POST /api/tts
 * Text-to-speech for the chatbot's guided tours and "listen" buttons, via
 * Sarvam (bulbul) so all six app languages sound natural. The API key stays
 * server-side. Identical phrases are cached in memory (tour narration
 * repeats a lot), so each phrase is only synthesised once per server run.
 *
 * Body: { text, language }  ->  { success, audio: <base64 wav>, mime }
 */
const express = require('express');
const crypto = require('crypto');
const axios = require('axios');

const router = express.Router();

const MAX_CHARS = 1200;
const MAX_CACHE = 400;
const LANGUAGE_CODES = { en: 'en-IN', hi: 'hi-IN', ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN', kn: 'kn-IN' };
const cache = new Map();

// Speak the words, not the markdown.
function toSpeakableText(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__|\*|_)(.+?)\1/g, '$2')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

router.post('/', async (req, res) => {
  const apiKey = (process.env.SARVAM_API_KEY || '').trim();
  if (!apiKey) return res.status(503).json({ success: false, message: 'Text-to-speech is not configured' });

  const { text, language } = req.body || {};
  const speakable = toSpeakableText(text).slice(0, MAX_CHARS);
  if (!speakable) return res.status(400).json({ success: false, message: 'text is required' });

  const lang = LANGUAGE_CODES[String(language || 'en').split('-')[0].toLowerCase()] || 'en-IN';
  const speaker = (process.env.SARVAM_TTS_SPEAKER || '').trim() || undefined;
  const key = crypto.createHash('sha1').update(`${lang}|${speaker || ''}|${speakable}`).digest('hex');

  const cached = cache.get(key);
  if (cached) return res.json({ success: true, audio: cached, mime: 'audio/wav', cached: true });

  try {
    const { data } = await axios.post(
      'https://api.sarvam.ai/text-to-speech',
      { text: speakable, language_code: lang, ...(speaker ? { speaker } : {}) },
      { headers: { 'api-subscription-key': apiKey, 'Content-Type': 'application/json' }, timeout: 20000 }
    );
    const audio = Array.isArray(data?.audios) ? data.audios[0] : null;
    if (!audio) throw new Error('Sarvam returned no audio');

    cache.set(key, audio);
    if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
    return res.json({ success: true, audio, mime: 'audio/wav' });
  } catch (error) {
    const detail = error.response?.data?.error?.message || error.message;
    console.error('TTS error:', detail);
    return res.status(502).json({ success: false, message: 'Text-to-speech failed' });
  }
});

module.exports = router;
module.exports.toSpeakableText = toSpeakableText;
