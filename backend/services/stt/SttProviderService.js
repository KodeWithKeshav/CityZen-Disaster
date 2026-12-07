/**
 * Provider-agnostic speech-to-text entry point used by routes/transcribe.js.
 *
 * Currently only 'sarvam' is wired to a real backend. 'qwen' is a stub seam
 * so a second provider can be added later (selectable, or as an automatic
 * fallback) without touching the route or either frontend's calling code.
 */

const sarvamProvider = require('./providers/sarvamProvider');
const groqProvider = require('./providers/groqProvider');
const qwenProvider = require('./providers/qwenProvider');

const PROVIDERS = {
  groq: groqProvider,
  sarvam: sarvamProvider,
  qwen: qwenProvider,
};

const SUPPORTED_LANGUAGES = Object.keys(sarvamProvider.SARVAM_LANGUAGE_MAP);

/**
 * @param {object} params
 * @param {string} params.audioPath
 * @param {string} [params.language] - one of SUPPORTED_LANGUAGES, defaults to 'en'
 * @param {string} [params.provider] - 'groq', 'sarvam', or 'qwen'
 * @returns {Promise<{ transcript: string, languageUsed: string, provider: string }>}
 */
async function transcribe({ audioPath, language, provider } = {}) {
  if (!audioPath || typeof audioPath !== 'string') {
    throw new Error('Audio file path is required');
  }
  // 'auto' lets the provider detect the spoken language itself.
  const safeLanguage = language === 'auto' || SUPPORTED_LANGUAGES.includes(language) ? language : 'en';

  // Sarvam is the default primary provider, followed by Groq as fallback
  const chosenProvider = provider || process.env.STT_PROVIDER || 'sarvam';
  const impl = PROVIDERS[chosenProvider];
  if (!impl) {
    throw new Error(`Unknown STT provider: ${chosenProvider}`);
  }

  try {
    return await impl.transcribe({ audioPath, language: safeLanguage });
  } catch (primaryError) {
    // If Sarvam failed - or heard nothing - ask Groq Whisper as a second
    // opinion. Whisper's silence hallucinations ("Thank you") are rejected
    // by groqProvider's guard, so a genuinely silent clip still ends up as
    // NO_SPEECH rather than invented text.
    if (chosenProvider === 'sarvam' && process.env.GROQ_API_KEY && PROVIDERS.groq) {
      console.warn(`[STT] Sarvam ${primaryError.code === 'NO_SPEECH' ? 'heard no speech' : `failed (${primaryError.message})`}, trying Groq Whisper...`);
      try {
        return await PROVIDERS.groq.transcribe({ audioPath, language: safeLanguage });
      } catch (fallbackError) {
        console.error('[STT] Fallback provider (groq) also failed:', fallbackError.message);
        throw fallbackError.code === 'NO_SPEECH' ? fallbackError : primaryError;
      }
    }
    throw primaryError;
  }
}

module.exports = { transcribe, SUPPORTED_LANGUAGES, PROVIDERS };

