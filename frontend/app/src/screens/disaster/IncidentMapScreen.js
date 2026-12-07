import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import MapView, { Marker, Callout, Circle } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { getPriorityTierStyle, formatScore } from '../../utils/disasterPriorityUtils';
import { getHazardLabel } from '../../utils/hazardTypes';
import AlertBanner from '../../components/disaster/AlertBanner';

const TIER_DOT = { CRITICAL: '#111827', HIGH: '#374151', MEDIUM: '#B45309', LOW: '#9CA3AF', MINIMAL: '#D1D5DB' };

/**
 * Incident map for citizens (was ComplaintMapScreen) -- simplified to
 * severity-coloured markers + callout, consistent with the web app's
 * IncidentMap.jsx. `route.params.destinationRouteName` lets this one screen
 * be reused for both the citizen flow (navigates to ObservationDetail) and
 * the admin flow (navigates to ComplaintDetails) -- see App.js.
 */
export default function IncidentMapScreen({ navigation, route }) {
  const destinationRouteName = route?.params?.destinationRouteName || 'ObservationDetail';
  const [incidents, setIncidents] = useState([]);
  const [darkZones, setDarkZones] = useState([]);
  const [showDarkZones, setShowDarkZones] = useState(false);
  const [loading, setLoading] = useState(true);
  const [region] = useState({ latitude: 13.0827, longitude: 80.2707, latitudeDelta: 0.3, longitudeDelta: 0.3 });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      makeApiCall(apiClient.disaster.incidents),
      makeApiCall(apiClient.disaster.darkZones).catch(() => null),
    ])
      .then(([res, dzRes]) => {
        if (cancelled) return;
        if (res?.success) setIncidents(res.incidents || []);
        if (dzRes?.success && Array.isArray(dzRes.zones)) {
          setDarkZones(dzRes.zones.filter((z) => z.isDarkZone));
        }
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const mapped = incidents.filter((i) => Number.isFinite(Number(i.centroid_latitude)) && Number.isFinite(Number(i.centroid_longitude)));

  return (
    <View style={styles.container}>
      <AlertBanner />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginRight: 12 }}>
          <Ionicons name="chevron-back" size={24} color="#1D1D1F" />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { flex: 1 }]}>Incident Map</Text>
        <TouchableOpacity
          style={[styles.dzToggle, showDarkZones && styles.dzToggleActive]}
          onPress={() => setShowDarkZones((v) => !v)}
        >
          <Text style={[styles.dzToggleText, showDarkZones && { color: '#FFFFFF' }]}>
            Dark Zones ({darkZones.length})
          </Text>
        </TouchableOpacity>
      </View>
      {loading ? (
        <View style={styles.loading}><ActivityIndicator size="large" color="#0071E3" /></View>
      ) : (
        <MapView style={styles.map} initialRegion={region}>
          {showDarkZones && darkZones.map((z) => (
            <Circle
              key={z.id}
              center={{ latitude: z.latitude, longitude: z.longitude }}
              radius={(z.evalRadiusKm || 15) * 1000}
              strokeColor="rgba(136,19,55,0.85)"
              fillColor="rgba(136,19,55,0.16)"
              strokeWidth={2}
            />
          ))}
          {mapped.map((incident) => {
            const tier = incident.priority_tier || 'MINIMAL';
            const score = formatScore(incident.priority_score);
            const cascadeCount = incident.compound_cascades?.activeCount || 0;
            const isCutSet = Boolean(incident.network_isolation_intel?.isTopologicalCutSet || incident.network_isolation_intel?.isCompoundCutSet);
            return (
              <Marker
                key={incident.id}
                coordinate={{ latitude: Number(incident.centroid_latitude), longitude: Number(incident.centroid_longitude) }}
                pinColor={cascadeCount > 0 || isCutSet ? '#881337' : TIER_DOT[tier]}
              >
                <Callout onPress={() => navigation.navigate(destinationRouteName, { id: incident.id })}>
                  <View style={{ width: 210, padding: 4 }}>
                    <Text style={{ fontWeight: '700', fontSize: 13 }}>{getHazardLabel(incident.hazard_type_code)}</Text>
                    <Text style={{ fontSize: 11, color: '#6B7280', marginTop: 2 }}>
                      {getPriorityTierStyle(tier).label}{score !== null ? ` · ${score}` : ''}
                    </Text>
                    {(cascadeCount > 0 || isCutSet) && (
                      <Text style={{ fontSize: 10, color: '#881337', fontWeight: '700', marginTop: 3 }}>
                        {cascadeCount > 0 ? `${cascadeCount} active cascade(s)` : ''}{cascadeCount > 0 && isCutSet ? ' · ' : ''}{isCutSet ? 'Cut-Set Corridor' : ''}
                      </Text>
                    )}
                    <Text style={{ fontSize: 11, color: '#0071E3', marginTop: 6, fontWeight: '600' }}>Tap to view →</Text>
                  </View>
                </Callout>
              </Marker>
            );
          })}
        </MapView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 50, paddingBottom: 12 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#1D1D1F' },
  dzToggle: { borderWidth: 1, borderColor: '#881337', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  dzToggleActive: { backgroundColor: '#881337' },
  dzToggleText: { fontSize: 11, fontWeight: '700', color: '#881337' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  map: { flex: 1 },
});
