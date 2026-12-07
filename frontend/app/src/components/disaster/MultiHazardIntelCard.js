import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const SEVERITY_COLORS = {
  critical: { bg: '#FFF1F2', border: '#9F1239', badgeBg: '#881337', badgeText: '#FFFFFF', text: '#881337' },
  high: { bg: '#FFFBEB', border: '#B45309', badgeBg: '#B45309', badgeText: '#FFFFFF', text: '#92400E' },
  moderate: { bg: '#F3F4F6', border: '#9CA3AF', badgeBg: '#4B5563', badgeText: '#FFFFFF', text: '#374151' },
  low: { bg: '#F9FAFB', border: '#E5E7EB', badgeBg: '#E5E7EB', badgeText: '#374151', text: '#4B5563' },
};

/**
 * Native Expo Multi-Hazard Intelligence Card -- mirrors the web app's
 * MultiHazardIntelCard.jsx + FloodRetentionCard.jsx so citizens and
 * responders on mobile see live cascades (#7), OSM road cut-sets & detours
 * (#2), USGS ShakeMap/Vs30/aftershock collapse risk (#3), NASA LHASA
 * landslide / pothole washout (#5), and flood retention telemetry.
 */
export default function MultiHazardIntelCard({
  incident,
  canReview = false,
  onAnalyze = null,
  analyzing = false,
}) {
  const [expanded, setExpanded] = useState(true);
  if (!incident) return null;

  const net = incident.network_isolation_intel;
  const seismic = incident.seismic_risk_intel;
  const slope = incident.landslide_washout_intel;
  const cascadesObj = incident.compound_cascades;
  const cascades = Array.isArray(cascadesObj?.cascades) ? cascadesObj.cascades : [];
  const hasRetention = Boolean(incident.retention_tier);

  const hasAnySignal = Boolean(
    cascades.length > 0 ||
    net?.available ||
    seismic?.available ||
    slope?.available ||
    hasRetention
  );

  if (!canReview && !hasAnySignal) return null;

  const isCutSet = Boolean(net?.available && (net.isTopologicalCutSet || net.isCompoundCutSet));

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity style={styles.headerRow} onPress={() => setExpanded((e) => !e)} activeOpacity={0.75}>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Ionicons name="shield-half-outline" size={18} color="#881337" />
            <Text style={styles.title}>Multi-Hazard Intelligence</Text>
          </View>
          <View style={styles.badgeRow}>
            {cascades.length > 0 && (
              <View style={[styles.pill, { backgroundColor: '#881337' }]}>
                <Text style={styles.pillText}>{cascades.length} CASCADE{cascades.length > 1 ? 'S' : ''}</Text>
              </View>
            )}
            {isCutSet && (
              <View style={[styles.pill, { backgroundColor: '#881337' }]}>
                <Text style={styles.pillText}>{net.isCompoundCutSet ? 'COMPOUND CUT-SET' : 'CUT-SET'}</Text>
              </View>
            )}
            {seismic?.secondaryCollapseRisk && (
              <View style={[styles.pill, { backgroundColor: '#881337' }]}>
                <Text style={styles.pillText}>AFTERSHOCK RISK</Text>
              </View>
            )}
            {slope?.available && (slope.riskTier === 'high' || slope.riskTier === 'critical') && (
              <View style={[styles.pill, { backgroundColor: '#B45309' }]}>
                <Text style={styles.pillText}>
                  {slope.mode === 'pavement_washout' ? `WASHOUT: ${slope.riskTier.toUpperCase()}` : `SLOPE: ${slope.riskTier.toUpperCase()}`}
                </Text>
              </View>
            )}
            {hasRetention && (
              <View style={[styles.pill, { backgroundColor: '#374151' }]}>
                <Text style={styles.pillText}>DRAIN: {String(incident.retention_tier).toUpperCase()}</Text>
              </View>
            )}
          </View>
        </View>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="#6E6E73" />
      </TouchableOpacity>

      {expanded && (
        <View style={styles.body}>
          {canReview && onAnalyze && (
            <TouchableOpacity style={styles.refreshBtn} onPress={onAnalyze} disabled={analyzing}>
              {analyzing ? (
                <ActivityIndicator size="small" color="#0071E3" />
              ) : (
                <Ionicons name="refresh" size={14} color="#0071E3" />
              )}
              <Text style={styles.refreshBtnText}>{analyzing ? 'Analyzing datasets…' : 'Refresh Multi-Hazard Intel'}</Text>
            </TouchableOpacity>
          )}

          {!hasAnySignal && (
            <Text style={styles.muted}>
              Not yet analyzed. Tap &ldquo;Refresh Multi-Hazard Intel&rdquo; to evaluate OSM routing, USGS seismic, NASA slope/washout, and compound cascades.
            </Text>
          )}

          {/* Feature #7: Compound Cascades */}
          {cascades.map((c, idx) => {
            const palette = SEVERITY_COLORS[c.severity] || SEVERITY_COLORS.moderate;
            return (
              <View key={`${c.type}-${idx}`} style={[styles.alertBox, { backgroundColor: palette.bg, borderColor: palette.border }]}>
                <View style={styles.alertHeader}>
                  <Text style={[styles.alertTitle, { color: palette.text }]}>{c.title}</Text>
                  <View style={[styles.smallBadge, { backgroundColor: palette.badgeBg }]}>
                    <Text style={[styles.smallBadgeText, { color: palette.badgeText }]}>{String(c.severity).toUpperCase()}</Text>
                  </View>
                </View>
                <Text style={styles.alertBody}>{c.basis}</Text>
                {c.recommendedAgency && (
                  <Text style={styles.metaText}>Dispatch: {c.recommendedAgency}</Text>
                )}
              </View>
            );
          })}

          {/* Flood Retention & Compound Rain summary */}
          {hasRetention && (
            <View style={styles.subCard}>
              <Text style={styles.subTitle}>Flood Retention &amp; Hydrology (NASA SRTM · POWER)</Text>
              <Text style={styles.metricLine}>
                Tier: <Text style={styles.bold}>{incident.retention_tier}</Text>
                {incident.retention_index != null ? ` (${Math.round(Number(incident.retention_index) * 100)}%)` : ''}
                {incident.impact_severity_tier ? ` · Impact: ${incident.impact_severity_tier}` : ''}
              </Text>
              {incident.compound_event_risk && incident.compound_event_basis?.basis && (
                <Text style={[styles.alertBody, { color: '#9F1239', marginTop: 4 }]}>
                  Compound rain risk: {incident.compound_event_basis.basis}
                </Text>
              )}
              {incident.extended_isolation_risk && incident.extended_isolation_basis && (
                <Text style={[styles.alertBody, { color: '#92400E', marginTop: 4 }]}>
                  Extended isolation: {incident.extended_isolation_basis}
                </Text>
              )}
            </View>
          )}

          {/* Feature #2: OSM Road-Network Cut-Set & Detour */}
          {net?.available && (
            <View style={styles.subCard}>
              <Text style={styles.subTitle}>Road-Network Detour &amp; Cut-Set (OSM)</Text>
              <Text style={styles.metricLine}>
                Baseline: <Text style={styles.bold}>{net.baselineMinutes} min</Text>
                {' · '}
                Detour:{' '}
                <Text style={styles.bold}>
                  {net.isCompoundCutSet
                    ? 'COMPOUND CUT-OFF'
                    : net.isTopologicalCutSet
                      ? 'CUT-OFF'
                      : `+${net.compoundDetourExtraMinutes ?? net.singleDetourExtraMinutes ?? 0} min`}
                </Text>
              </Text>
              <Text style={styles.alertBody}>{net.basis}</Text>
            </View>
          )}

          {/* Feature #3: Seismic ShakeMap / Vs30 / Aftershock */}
          {seismic?.available && (seismic.hasRecentQuake || canReview) && (
            <View style={styles.subCard}>
              <Text style={styles.subTitle}>Seismic Ground Motion &amp; Aftershocks (USGS)</Text>
              {seismic.hasRecentQuake && (
                <Text style={styles.metricLine}>
                  M{seismic.dominantQuake?.mag} ({seismic.dominantQuake?.distanceKm}km) · MMI {seismic.estimatedMmi}
                  {seismic.aftershock ? ` · 7d Aftershock: ${Math.round(seismic.aftershock.probability * 100)}%` : ''}
                </Text>
              )}
              {seismic.vs30 && (
                <Text style={styles.metaText}>
                  NEHRP Site Class {seismic.vs30.siteClass} (est. Vs30 ~{seismic.vs30.vs30Ms} m/s)
                </Text>
              )}
              <Text style={styles.alertBody}>{seismic.basis}</Text>
            </View>
          )}

          {/* Feature #5: Landslide / Pothole Washout */}
          {slope?.available && (
            <View style={styles.subCard}>
              <Text style={styles.subTitle}>
                {slope.mode === 'pavement_washout'
                  ? 'Pavement Washout Acceleration (NASA POWER · Open-Meteo)'
                  : 'Cascading Landslide Trigger (NASA LHASA)'}
              </Text>
              <Text style={styles.metricLine}>
                Risk: <Text style={styles.bold}>{String(slope.riskTier).toUpperCase()}</Text> ({Math.round((slope.riskScore || 0) * 100)}%)
                {slope.inputs?.slopeDeg != null ? ` · Slope ${slope.inputs.slopeDeg}°` : ''}
                {slope.inputs?.potholeDepthCm != null ? ` · Depth ${slope.inputs.potholeDepthCm}cm` : ''}
              </Text>
              <Text style={styles.alertBody}>{slope.advisory || slope.basis}</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, marginHorizontal: 20, marginTop: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 15, fontWeight: '700', color: '#1D1D1F' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  pill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5 },
  pillText: { color: '#FFFFFF', fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },
  body: { marginTop: 12, gap: 10 },
  refreshBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: '#0071E3', borderRadius: 10, paddingVertical: 8,
  },
  refreshBtnText: { fontSize: 12, fontWeight: '600', color: '#0071E3' },
  muted: { fontSize: 12, color: '#6E6E73', lineHeight: 17 },
  alertBox: { borderWidth: 1, borderRadius: 12, padding: 11, gap: 4 },
  alertHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  alertTitle: { fontSize: 13, fontWeight: '700', flex: 1 },
  smallBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  smallBadgeText: { fontSize: 9, fontWeight: '700' },
  alertBody: { fontSize: 12.5, color: '#374151', lineHeight: 18 },
  subCard: { backgroundColor: '#F9FAFB', borderRadius: 12, padding: 11, borderWidth: 1, borderColor: '#E5E7EB', gap: 4 },
  subTitle: { fontSize: 11, fontWeight: '700', color: '#6B7280', textTransform: 'uppercase' },
  metricLine: { fontSize: 13, color: '#1D1D1F' },
  bold: { fontWeight: '700' },
  metaText: { fontSize: 11, color: '#6B7280', fontWeight: '600' },
});

