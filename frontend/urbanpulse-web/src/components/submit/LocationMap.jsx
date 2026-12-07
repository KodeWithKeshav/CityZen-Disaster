import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, Circle, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { loadGoogleMaps, hasGoogleMapsKey } from './googleMaps'

// Soft, low-clutter Google styling (works without a cloud Map ID).
const GOOGLE_STYLES = [
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', elementType: 'labels.icon', stylers: [{ saturation: -60 }, { lightness: 20 }] },
  { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
]

/**
 * Read-only location preview: the pin always sits at the device's GPS fix
 * (it cannot be dragged or moved), with a circle showing GPS accuracy.
 * Citizens can zoom to check the spot. Google Maps is used when a key is
 * configured; otherwise (or if Google rejects the key) OpenStreetMap tiles.
 */
export default function LocationMap({ lat, lng, accuracy }) {
  const [provider, setProvider] = useState(hasGoogleMapsKey() ? 'google' : 'osm')
  const hasFix = lat != null && lng != null

  useEffect(() => {
    const onAuthFailure = () => setProvider('osm')
    window.addEventListener('cz-google-maps-auth-failure', onAuthFailure)
    return () => window.removeEventListener('cz-google-maps-auth-failure', onAuthFailure)
  }, [])

  return (
    <div className="relative h-full w-full">
      {provider === 'google'
        ? <GoogleMap lat={lat} lng={lng} accuracy={accuracy} onFail={() => setProvider('osm')} />
        : <OsmMap lat={lat} lng={lng} accuracy={accuracy} />}
      {hasFix && <FixedPin />}
    </div>
  )
}

// The pin is drawn over the map centre, and the map is always centred on
// the GPS fix, so it marks the exact reported position.
function FixedPin() {
  return (
    <div className="pointer-events-none absolute inset-0 z-[450] flex items-center justify-center">
      <div className="relative cz-pin" style={{ width: 36, height: 48, marginTop: -44 }}>
        <div className="cz-pin__head"><div className="cz-pin__dot" /></div>
        <div className="cz-pin__shadow" />
      </div>
    </div>
  )
}

function GoogleMap({ lat, lng, accuracy, onFail }) {
  const elRef = useRef(null)
  const mapRef = useRef(null)
  const circleRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    loadGoogleMaps()
      .then(maps => {
        if (cancelled || !elRef.current || mapRef.current) return
        mapRef.current = new maps.Map(elRef.current, {
          center: lat != null ? { lat, lng } : { lat: 20.5937, lng: 78.9629 },
          zoom: lat != null ? 18 : 5,
          // Read-only: no panning/dragging, only zoom buttons.
          gestureHandling: 'none',
          disableDefaultUI: true,
          zoomControl: true,
          clickableIcons: false,
          keyboardShortcuts: false,
          styles: GOOGLE_STYLES,
        })
        circleRef.current = new maps.Circle({
          map: mapRef.current,
          strokeColor: '#0071e3',
          strokeOpacity: 0.35,
          strokeWeight: 1,
          fillColor: '#0071e3',
          fillOpacity: 0.12,
          clickable: false,
        })
      })
      .catch(() => { if (!cancelled) onFail() })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep the map centred on the latest GPS fix.
  useEffect(() => {
    const map = mapRef.current
    if (!map || lat == null) return
    map.panTo({ lat, lng })
    if (map.getZoom() < 16) map.setZoom(18)
    if (circleRef.current) {
      circleRef.current.setCenter({ lat, lng })
      circleRef.current.setRadius(Math.max(5, accuracy || 0))
    }
  }, [lat, lng, accuracy])

  // The map may finish loading after the first fix arrives.
  useEffect(() => {
    if (lat == null) return undefined
    const id = setInterval(() => {
      const map = mapRef.current
      if (!map) return
      clearInterval(id)
      map.setCenter({ lat, lng })
      map.setZoom(18)
      circleRef.current?.setCenter({ lat, lng })
      circleRef.current?.setRadius(Math.max(5, accuracy || 0))
    }, 150)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat != null])

  return <div ref={elRef} className="h-full w-full" />
}

function Recenter({ lat, lng }) {
  const map = useMap()
  useEffect(() => {
    if (lat != null) map.setView([lat, lng], Math.max(map.getZoom(), 17), { animate: true })
  }, [lat, lng, map])
  return null
}

function OsmMap({ lat, lng, accuracy }) {
  const center = lat != null ? [lat, lng] : [20.5937, 78.9629]
  return (
    <MapContainer
      center={center}
      zoom={lat != null ? 17 : 5}
      className="h-full w-full cz-map"
      dragging={false}
      touchZoom
      scrollWheelZoom={false}
      doubleClickZoom={false}
      boxZoom={false}
      keyboard={false}
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        maxZoom={19}
      />
      <Recenter lat={lat} lng={lng} />
      {lat != null && (
        <Circle
          center={[lat, lng]}
          radius={Math.max(5, accuracy || 0)}
          pathOptions={{ color: '#0071e3', weight: 1, opacity: 0.35, fillOpacity: 0.12 }}
        />
      )}
    </MapContainer>
  )
}
