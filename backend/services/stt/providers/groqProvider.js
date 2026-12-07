/**
 * Groq Whisper STT Provider
 * 
 * Uses Groq's high-speed Whisper Large v3 Turbo model for speech-to-text.
 * Supports multiple languages including English, Hindi, Tamil, Telugu, Malayalam, Kannada.
 */

const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');

const GROQ_LANGUAGE_MAP = {
  en: 'en',
  hi: 'hi',
  ta: 'ta',
  te: 'te',
  ml: 'ml',
  kn: 'kn',
};

// Whisper's verbose_json reports the detected language by name.
const WHISPER_LANGUAGE_NAMES = {
  english: 'en',
  hindi: 'hi',
  tamil: 'ta',
  telugu: 'te',
  malayalam: 'ml',
  kannada: 'kn',
};

// Whisper is known to "hear" these stock phrases in silent or unclear audio
// (they are over-represented in its training subtitles). A transcript made
// only of one of them is treated as "no speech", not as the citizen's words.
const HALLUCINATION_PHRASES = new Set([
  'thank you', 'thank you very much', 'thanks', 'thanks for watching', 'thank you for watching',
  'please subscribe', 'you', 'bye', 'bye bye', 'okay', 'ok', 'so', 'hmm', 'uh', 'um',
  'subtitles by the amara.org community', 'music',
]);

function normalizePhrase(text) {
  return String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s.]/gu, ' ').replace(/[.]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * True when Whisper's output is almost certainly not real speech: either a
 * known filler phrase, or every segment flagged as probably silent.
 */
function looksLikeSilenceHallucination(transcript, segments) {
  const normalized = normalizePhrase(transcript);
  // Nothing but punctuation / a single character ("." , "-") is not speech.
  if (normalized.replace(/\s/g, '').length < 2) return true;
  if (HALLUCINATION_PHRASES.has(normalized)) return true;
  if (Array.isArray(segments) && segments.length > 0) {
    return segments.every(seg => typeof seg.no_speech_prob === 'number' && seg.no_speech_prob > 0.6);
  }
  return false;
}

function noSpeechError(detail) {
  const err = new Error(`No speech detected (${detail})`);
  err.code = 'NO_SPEECH';
  return err;
}

/**
 * @param {object} params
 * @param {string} params.audioPath - path to uploaded audio file
 * @param {string} [params.language] - language code ('en', 'hi', etc.)
 * @returns {Promise<{ transcript: string, languageUsed: string, provider: string }>}
 */
async function transcribe({ audioPath, language = 'en' } = {}) {
  const apiKey = (process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured in backend environment.');
  }

  if (!audioPath || typeof audioPath !== 'string' || !fs.existsSync(audioPath)) {
    throw new Error(`Audio file not found at path: ${audioPath}`);
  }

  const ext = (path.extname(audioPath) || '.webm').toLowerCase();
  const filename = path.basename(audioPath) || `audio${ext}`;

  // Map MIME type based on file extension
  let contentType = 'audio/webm';
  if (ext === '.wav') contentType = 'audio/wav';
  else if (ext === '.mp3') contentType = 'audio/mpeg';
  else if (ext === '.m4a' || ext === '.mp4') contentType = 'audio/mp4';
  else if (ext === '.ogg') contentType = 'audio/ogg';
  else if (ext === '.flac') contentType = 'audio/flac';
  else if (ext === '.aac') contentType = 'audio/aac';

  const formData = new FormData();
  formData.append('file', fs.createReadStream(audioPath), {
    filename,
    contentType,
  });
  formData.append('model', 'whisper-large-v3-turbo');

  const autoDetect = language === 'auto';
  const groqLang = GROQ_LANGUAGE_MAP[language];
  if (groqLang) {
    formData.append('language', groqLang);
  }
  // verbose_json gives the detected language (for 'auto') and per-segment
  // no_speech_prob, used below to catch Whisper's silence hallucinations.
  formData.append('response_format', 'verbose_json');

  try {
    const response = await axios.post(
      'https://api.groq.com/openai/v1/audio/transcriptions',
      formData,
      {
        headers: {
          ...formData.getHeaders(),
          Authorization: `Bearer ${apiKey}`,
        },
        timeout: 30000,
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      }
    );

    const transcript = response.data?.text || '';
    if (!transcript || !transcript.trim()) {
      throw noSpeechError('Groq Whisper returned an empty transcript');
    }
    if (looksLikeSilenceHallucination(transcript, response.data?.segments)) {
      throw noSpeechError(`Whisper returned a likely silence hallucination: "${transcript.trim()}"`);
    }

    let languageUsed = language;
    if (autoDetect) {
      const detectedName = typeof response.data?.language === 'string' ? response.data.language.toLowerCase() : '';
      languageUsed = WHISPER_LANGUAGE_NAMES[detectedName] || GROQ_LANGUAGE_MAP[detectedName] || 'en';
    }

    return {
      transcript: transcript.trim(),
      languageUsed,
      provider: 'groq',
    };
  } catch (error) {
    if (error.code === 'NO_SPEECH') throw error;
    if (error.response) {
      const errMsg = error.response.data?.error?.message || error.response.statusText;
      throw new Error(`Groq Whisper error (${error.response.status}): ${errMsg}`);
    }
    throw error;
  }
}

module.exports = {
  transcribe,
  GROQ_LANGUAGE_MAP,
  looksLikeSilenceHallucination,
};
