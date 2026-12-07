import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { getHazardLabel } from '../../utils/hazardTypes';

const BLUE = '#0071E3';

const TIER_BADGE = {
  critical: { bg: '#881337', text: '#FFFFFF' },
  high: { bg: '#B45309', text: '#FFFFFF' },
  moderate: { bg: '#4B5563', text: '#FFFFFF' },
  monitored: { bg: '#E5E7EB', text: '#374151' },
  covered: { bg: '#059669', text: '#FFFFFF' },
};

/**
 * Mobile Multi-Hazard Intelligence Hub -- mirrors the web app's
 * MultiHazardIntel.jsx with tabs for:
 *  1. Information Dark Zones (unreported high-exposure hazard footprints)
 *  2. Road-Network Cut-Sets & Emergency Detour Corridors
 *  3. Active Cross-Hazard Cascades (Electrocution, Windthrow, Heat, GloFAS)
 *  4. Seismic Collapse & NASA LHASA Landslide / Pothole Washout Alerts
 */
export default function MultiHazardIntelScreen({ navigation, route }) {
  const destinationRouteName = route?.params?.destinationRouteName || 'ObservationDetail';
  const [darkZonesData, setDarkZonesData] = useState(null);
  const [corridorsData, setCorridorsData] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('dark-zones');

  const load = useCallback(async () => {
    try {
      const [dzRes, corrRes, sumRes] = await Promise.all([
        makeApiCall(apiClient.disaster.darkZones),
        makeApiCall(apiClient.disaster.corridors),
        makeApiCall(apiClient.disaster.intelSummary),
      ]);
      if (dzRes?.success) setDarkZonesData(dzRes);
      if (corrRes?.success) setCorridorsData(corrRes);
      if (sumRes?.success) setSummary(sumRes);
    } catch {
      Alert.alert('Error', 'Failed to load multi-hazard intelligence.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const zones = darkZonesData?.zones || [];
  const corridors = corridorsData?.corridors || [];
  const cascades = summary?.activeCascades || [];
  const seismicWarnings = summary?.seismicWarnings || [];
  const slopeAlerts = summary?.landslideWashoutAlerts || [];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginRight: 10 }}>
          <Ionicons name="chevron-back" size={24} color="#1D1D1F" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Multi-Hazard Intel</Text>
          <Text style={styles.headerSub}>Dark Zones · Cut-Sets · USGS · NASA · GloFAS</Text>
        </View>
        <TouchableOpacity onPress={() => { setRefreshing(true); load(); }}>
          <Ionicons name="refresh" size={20} color={BLUE} />
        </TouchableOpacity>
      </View>

      {/* KPI Strip */}
      <View style={styles.kpiRow}>
        <KpiPill label="Dark Zones" value={darkZonesData?.darkZoneCount ?? '—'} alert={(darkZonesData?.darkZoneCount || 0) > 0} onPress={() => setTab('dark-zones')} />
        <KpiPill label="Cut-Sets" value={corridorsData?.cutSetCount ?? '—'} alert={(corridorsData?.cutSetCount || 0) > 0} onPress={() => setTab('corridors')} />
        <KpiPill label="Cascades" value={summary?.counts?.activeCascades ?? '—'} alert={(summary?.counts?.criticalCascades || 0) > 0} onPress={() => setTab('cascades')} />
        <KpiPill label="Seismic/Slope" value={(summary?.counts?.seismicWarnings || 0) + (summary?.counts?.landslideWashoutAlerts || 0)} onPress={() => setTab('terrain')} />
      </View>

      {/* Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsWrap} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
        {[
          { id: 'dark-zones', label: `Dark Zones (${zones.length})` },
          { id: 'corridors', label: `Cut-Sets (${corridors.length})` },
          { id: 'cascades', label: `Cascades (${cascades.length})` },
          { id: 'terrain', label: `Seismic & Slope (${seismicWarnings.length + slopeAlerts.length})` },
        ].map((t) => (
          <TouchableOpacity
            key={t.id}
            style={[styles.tabBtn, tab === t.id && styles.tabBtnActive]}
            onPress={() => setTab(t.id)}
          >
            <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={BLUE} /></View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
        >
          {tab === 'dark-zones' && (
            <>
              {zones.length === 0 && <Text style={styles.empty}>No active severe alerts or watch points to scan.</Text>}
              {zones.map((z) => {
                const badge = TIER_BADGE[z.darkZoneTier] || TIER_BADGE.monitored;
                return (
                  <View key={z.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.badgeText, { color: badge.text }]}>{String(z.darkZoneTier).toUpperCase()}</Text>
                      </View>
                      <Text style={styles.metaSmall}>{z.observationCount} reports / {z.evalRadiusKm}km</Text>
                    </View>
                    <Text style={styles.cardTitle}>{z.name}</Text>
                    <Text style={styles.cardBody}>{z.recommendation}</Text>
                    <Text style={styles.metaSmall}>
                      Score: {Math.round(z.darkZoneScore * 100)}% · Area: {z.areaType} · {z.latitude.toFixed(3)}, {z.longitude.toFixed(3)}
                    </Text>
                  </View>
                );
              })}
            </>
          )}

          {tab === 'corridors' && (
            <>
              {corridors.length === 0 && <Text style={styles.empty}>No open route-blocking incidents active.</Text>}
              {corridors.map((c) => {
                const ni = c.networkIsolation;
                const isCut = ni?.isTopologicalCutSet || ni?.isCompoundCutSet;
                return (
                  <TouchableOpacity
                    key={c.incidentId}
                    style={styles.card}
                    onPress={() => navigation.navigate(destinationRouteName, { id: c.incidentId })}
                  >
                    <View style={styles.cardTop}>
                      <View style={[styles.badge, { backgroundColor: isCut ? '#881337' : '#4B5563' }]}>
                        <Text style={[styles.badgeText, { color: '#FFFFFF' }]}>
                          {ni?.isCompoundCutSet ? 'COMPOUND CUT-SET' : ni?.isTopologicalCutSet ? 'CUT-SET' : ni?.available ? `ISOLATION ${Math.round(ni.networkIsolationScore * 100)}%` : 'UNANALYZED'}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color="#AEAEB2" />
                    </View>
                    <Text style={styles.cardTitle}>{getHazardLabel(c.hazardTypeCode)}</Text>
                    <Text style={styles.cardBody}>{ni?.available ? ni.basis : (ni?.reason || 'Tap to view incident')}</Text>
                  </TouchableOpacity>
                );
              })}
            </>
          )}

          {tab === 'cascades' && (
            <>
              {cascades.length === 0 && <Text style={styles.empty}>No active cross-hazard cascades detected.</Text>}
              {cascades.map((c, idx) => {
                const badge = TIER_BADGE[c.severity] || TIER_BADGE.moderate;
                return (
                  <TouchableOpacity
                    key={`${c.incidentId}-${c.type}-${idx}`}
                    style={styles.card}
                    onPress={() => navigation.navigate(destinationRouteName, { id: c.incidentId })}
                  >
                    <View style={styles.cardTop}>
                      <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.badgeText, { color: badge.text }]}>{String(c.severity).toUpperCase()}</Text>
                      </View>
                      <Text style={styles.metaSmall}>{c.recommendedAgency}</Text>
                    </View>
                    <Text style={styles.cardTitle}>{c.title}</Text>
                    <Text style={styles.cardBody}>{c.basis}</Text>
                  </TouchableOpacity>
                );
              })}
            </>
          )}

          {tab === 'terrain' && (
            <>
              {seismicWarnings.length === 0 && slopeAlerts.length === 0 && (
                <Text style={styles.empty}>No active seismic collapse, landslide, or pothole washout warnings.</Text>
              )}
              {seismicWarnings.map((s) => (
                <TouchableOpacity
                  key={`seis-${s.incidentId}`}
                  style={styles.card}
                  onPress={() => navigation.navigate(destinationRouteName, { id: s.incidentId })}
                >
                  <View style={styles.cardTop}>
                    <View style={[styles.badge, { backgroundColor: '#881337' }]}>
                      <Text style={[styles.badgeText, { color: '#FFFFFF' }]}>
                        {s.secondaryCollapseRisk ? 'AFTERSHOCK COLLAPSE' : 'LIQUEFACTION'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#AEAEB2" />
                  </View>
                  <Text style={styles.cardTitle}>{getHazardLabel(s.hazardTypeCode)}</Text>
                  <Text style={styles.cardBody}>{s.basis}</Text>
                </TouchableOpacity>
              ))}
              {slopeAlerts.map((l) => {
                const badge = TIER_BADGE[l.riskTier] || TIER_BADGE.high;
                return (
                  <TouchableOpacity
                    key={`slope-${l.incidentId}`}
                    style={styles.card}
                    onPress={() => navigation.navigate(destinationRouteName, { id: l.incidentId })}
                  >
                    <View style={styles.cardTop}>
                      <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.badgeText, { color: badge.text }]}>
                          {l.mode === 'pavement_washout' ? `WASHOUT: ${String(l.riskTier).toUpperCase()}` : `LANDSLIDE: ${String(l.riskTier).toUpperCase()}`}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color="#AEAEB2" />
                    </View>
                    <Text style={styles.cardTitle}>{getHazardLabel(l.hazardTypeCode)}</Text>
                    <Text style={styles.cardBody}>{l.advisory || l.basis}</Text>
                  </TouchableOpacity>
                );
              })}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function KpiPill({ label, value, alert, onPress }) {
  return (
    <TouchableOpacity style={[styles.kpiPill, alert && styles.kpiPillAlert]} onPress={onPress}>
      <Text style={[styles.kpiVal, alert && { color: '#FFFFFF' }]}>{value}</Text>
      <Text style={[styles.kpiLabel, alert && { color: '#FECDD3' }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 50, paddingBottom: 12,
    backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
  },
  headerTitle: { fontSize: 19, fontWeight: '700', color: '#1D1D1F' },
  headerSub: { fontSize: 11, color: '#6E6E73', marginTop: 1 },
  kpiRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  kpiPill: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center' },
  kpiPillAlert: { backgroundColor: '#881337' },
  kpiVal: { fontSize: 18, fontWeight: '700', color: '#1D1D1F' },
  kpiLabel: { fontSize: 9, fontWeight: '700', color: '#6E6E73', textTransform: 'uppercase', marginTop: 2 },
  tabsWrap: { maxHeight: 46, marginTop: 10 },
  tabBtn: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', justifyContent: 'center',
  },
  tabBtnActive: { backgroundColor: '#111827', borderColor: '#111827' },
  tabText: { fontSize: 12, fontWeight: '600', color: '#4B5563' },
  tabTextActive: { color: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { fontSize: 13, color: '#6E6E73', textAlign: 'center', marginTop: 24 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5 },
  badgeText: { fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#1D1D1F' },
  cardBody: { fontSize: 13, color: '#4B5563', lineHeight: 18 },
  metaSmall: { fontSize: 11, color: '#6E6E73' },
});

