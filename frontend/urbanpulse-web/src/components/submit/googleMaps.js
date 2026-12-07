// Loads the Google Maps JavaScript API once (no extra dependency).
// Resolves with window.google.maps, or rejects if the key is missing,
// the script fails to load, or Google rejects the key (gm_authFailure).

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY

let loadPromise = null

export const hasGoogleMapsKey = () => !!API_KEY

export function loadGoogleMaps() {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps)
  if (loadPromise) return loadPromise
  if (!API_KEY) return Promise.reject(new Error('VITE_GOOGLE_MAPS_API_KEY is not set'))

  loadPromise = new Promise((resolve, reject) => {
    const callbackName = '__czGoogleMapsReady'
    window[callbackName] = () => {
      delete window[callbackName]
      resolve(window.google.maps)
    }
    // Google calls this global when the key is invalid or not allowed here.
    const previousAuthFailure = window.gm_authFailure
    window.gm_authFailure = () => {
      window.dispatchEvent(new Event('cz-google-maps-auth-failure'))
      if (typeof previousAuthFailure === 'function') previousAuthFailure()
    }

    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(API_KEY)}&v=weekly&loading=async&callback=${callbackName}`
    script.async = true
    script.onerror = () => {
      loadPromise = null
      script.remove()
      reject(new Error('Google Maps failed to load'))
    }
    document.head.appendChild(script)
  })
  return loadPromise
}
