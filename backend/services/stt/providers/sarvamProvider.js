/**
 * Sarvam STT provider.
 *
 * Converts the uploaded audio to 16kHz mono WAV (Sarvam's required format),
 * calls Sarvam's speech-to-text endpoint (saaras:v4), and returns the
 * transcript in the language it was spoken in.
 *
 * On any failure (API error, empty transcript) this throws instead of
 * returning fabricated placeholder text — callers must treat a thrown error
 * as "transcription failed", not silently substitute fake content.
 */

const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegStatic = require('ffmpeg-static');

ffmpeg.setFfmpegPath(ffmpegStatic);

// The 6 languages the app's UI/STT picker exposes (English + the 5 Indian
// languages the product supports end-to-end). Sarvam itself supports more,
// but we intentionally don't expose codes the rest of the app can't render.
const SARVAM_LANGUAGE_MAP = {
  en: 'en-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  ml: 'ml-IN',
  kn: 'kn-IN',
};

function convertToWav(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .toFormat('wav')
      .audioCodec('pcm_s16le')
      .audioChannels(1)
      .audioFrequency(16000)
      .on('end', () => resolve(outputPath))
      .on('error', (err) => reject(err))
      .save(outputPath);
  });
}

function detectFormat(fileBuffer) {
  const isWAV = fileBuffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    fileBuffer.slice(8, 12).toString('ascii') === 'WAVE';
  const isM4A = fileBuffer.slice(4, 8).toString('ascii') === 'ftyp';
  const mp3Hex = fileBuffer.slice(0, 2).toString('hex');
  const isMP3 = mp3Hex.startsWith('ffe') || mp3Hex.startsWith('fff') ||
    fileBuffer.slice(0, 3).toString('ascii') === 'ID3';
  return { isWAV, isM4A, isMP3 };
}

function readFileHeader(audioPath, length = 12) {
  const header = Buffer.alloc(length);
  const fd = fs.openSync(audioPath, 'r');
  try {
    const bytesRead = fs.readSync(fd, header, 0, length, 0);
    return header.subarray(0, bytesRead);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * @param {object} params
 * @param {string} params.audioPath - path to the uploaded audio file on disk
 * @param {string} params.language - one of SARVAM_LANGUAGE_MAP's keys
 * @returns {Promise<{ transcript: string, languageUsed: string, provider: string }>}
 */
async function transcribe({ audioPath, language } = {}) {
  const apiKey = (process.env.SARVAM_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('SARVAM_API_KEY is not configured in backend environment.');
  }

  if (!audioPath || typeof audioPath !== 'string' || !fs.existsSync(audioPath)) {
    throw new Error(`Audio file not found at path: ${audioPath}`);
  }

  // 'auto' asks Sarvam to detect the spoken language itself
  // (language_code=unknown); the detected code comes back in the response.
  const autoDetect = language === 'auto';
  const resolvedLanguage = autoDetect ? 'auto' : (SARVAM_LANGUAGE_MAP[language] ? language : 'en');
  const sarvamLanguage = autoDetect ? 'unknown' : SARVAM_LANGUAGE_MAP[resolvedLanguage];

  const fileHeader = readFileHeader(audioPath, 12);
  const { isWAV, isM4A, isMP3 } = detectFormat(fileHeader);

  let finalAudioPath = audioPath;
  let convertedPath = null;

  if (!isWAV) {
    const wavFileName = path.basename(audioPath, path.extname(audioPath)) + '_converted.wav';
    convertedPath = path.join(path.dirname(audioPath), wavFileName);
    try {
      await convertToWav(audioPath, convertedPath);
      finalAudioPath = convertedPath;
    } catch (conversionError) {
      throw new Error(`Audio conversion failed (detected ${isM4A ? 'M4A' : isMP3 ? 'MP3' : 'unknown'} format): ${conversionError.message}`);
    }
  }

  try {
    const formData = new FormData();
    formData.append('file', fs.createReadStream(finalAudioPath), {
      filename: path.basename(finalAudioPath),
      contentType: 'audio/wav',
    });
    formData.append('model', 'saaras:v4');
    if (sarvamLanguage) {
      formData.append('language_code', sarvamLanguage);
    }
    formData.append('mode', 'transcribe');

    let response;
    try {
      response = await axios.post(
        'https://api.sarvam.ai/speech-to-text',
        formData,
        {
          headers: {
            ...formData.getHeaders(),
            'api-subscription-key': apiKey,
          },
          timeout: 45000,
          maxContentLength: Infinity,
          maxBodyLength: Infinity,
        }
      );
    } catch (error) {
      if (error.response) {
        const errMsg = error.response.data?.error?.message || error.response.data?.message || error.response.statusText;
        throw new Error(`Sarvam API error (${error.response.status}): ${errMsg}`);
      }
      throw error;
    }

    let transcript = '';
    const data = response.data;
    if (data && typeof data === 'object') {
      if ('transcript' in data) transcript = data.transcript || '';
      else if ('text' in data) transcript = data.text || '';
      else if ('transcription' in data) transcript = data.transcription || '';
      else if (Array.isArray(data.results) && data.results.length > 0) {
        transcript = data.results[0].transcript || data.results[0].text || '';
      }
    } else if (typeof data === 'string') {
      transcript = data;
    }

    // Empty, or nothing but punctuation, means no speech was recognised.
    if (!transcript || transcript.replace(/[\s\p{P}\p{S}]/gu, '').length < 2) {
      const err = new Error('No speech detected (Sarvam API returned an empty transcript)');
      err.code = 'NO_SPEECH';
      throw err;
    }

    let languageUsed = resolvedLanguage;
    if (autoDetect) {
      // Sarvam returns a BCP-47 code such as "hi-IN"; map it back to the
      // app's short code, falling back to English for unsupported languages.
      const detected = data && typeof data === 'object' && typeof data.language_code === 'string'
        ? data.language_code.split('-')[0].toLowerCase()
        : null;
      languageUsed = detected && SARVAM_LANGUAGE_MAP[detected] ? detected : 'en';
    }

    return { transcript: transcript.trim(), languageUsed, provider: 'sarvam' };
  } finally {
    if (convertedPath && fs.existsSync(convertedPath)) {
      try {
        fs.unlinkSync(convertedPath);
      } catch (cleanupErr) {
        console.error('Failed to clean up converted WAV file:', cleanupErr.message);
      }
    }
  }
}

module.exports = { transcribe, SARVAM_LANGUAGE_MAP };
