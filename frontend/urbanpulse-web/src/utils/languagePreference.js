// Remembers each citizen's chosen app language (per account, on this
// device), so the first-run language picker is only shown once per user.
import { SUPPORTED_LANGUAGES } from '../i18n'

const userKey = (user) => {
  const id = user?.id || user?.userId || user?.email
  return id ? `cityzen.language.${id}` : null
}

const isSupported = (code) => SUPPORTED_LANGUAGES.some(l => l.code === code)

export function getSavedLanguage(user) {
  const key = userKey(user)
  if (!key) return null
  try {
    const code = localStorage.getItem(key)
    return isSupported(code) ? code : null
  } catch {
    return null
  }
}

export function saveLanguage(user, code) {
  const key = userKey(user)
  if (!key || !isSupported(code)) return
  try {
    localStorage.setItem(key, code)
  } catch {
    // storage unavailable (private mode); the picker may show again
  }
}
