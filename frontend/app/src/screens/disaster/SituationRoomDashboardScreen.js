import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { getPriorityTierStyle } from '../../utils/disasterPriorityUtils';
import { getHazardLabel } from '../../utils/hazardTypes';
import AlertBanner from '../../components/disaster/AlertBanner';

const BLUE = '#0071E3';

/**
 * Situation Room -- the admin home screen, consolidating the 3 competing
 * civic dashboards (AdminDashboard, EnhancedAdminDashboard,
 * ModernAdminDashboard) into one, per the redesign's cleanup item. Mirrors
 * the web app's SituationRoomDashboard.jsx.
 */
export default function SituationRoomDashboardScreen({ navigation }) {
  const [stats, setStats] = useState(null);
  const [recentIncidents, setRecentIncidents] = useState([]);
  const [intelSummary, setIntelSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [statsRes, incidentsRes, intelRes] = await Promise.all([
        makeApiCall(apiClient.disaster.stats),
        makeApiCall(`${apiClient.disaster.incidents}?limit=6`),
        makeApiCall(apiClient.disaster.intelSummary).catch(() => null),
      ]);
      if (statsRes?.success) setStats(statsRes);
      if (incidentsRes?.success) setRecentIncidents(incidentsRes.incidents || []);
      if (intelRes?.success) setIntelSummary(intelRes);
    } catch {
      Alert.alert('Error', 'Failed to load Situation Room data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: async () => { await AsyncStorage.multiRemove(['authToken', 'userData']); navigation.replace('Welcome'); } },
    ]);
  };

  const criticalCount = stats?.byPriorityTier?.CRITICAL || 0;
  const highCount = stats?.byPriorityTier?.HIGH || 0;

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
    >
      <View style={styles.topBar}>
        <Text style={styles.brand}>Situation Room</Text>
        <TouchableOpacity onPress={handleLogout}><Ionicons name="log-out-outline" size={22} color="#6E6E73" /></TouchableOpacity>
      </View>

      <AlertBanner />

      <View style={styles.statsGrid}>
        <StatCard label="Total Incidents" value={stats?.totalIncidents ?? '—'} onPress={() => navigation.navigate('AdminComplaintMap')} />
        <StatCard label="Critical" value={criticalCount} emphasis onPress={() => navigation.navigate('PriorityQueue')} />
        <StatCard label="High Priority" value={highCount} onPress={() => navigation.navigate('PriorityQueue')} />
        <StatCard label="Pending Review" value={stats?.pendingHumanReviewCount ?? '—'} onPress={() => navigation.navigate('PriorityQueue')} />
      </View>

      <View style={styles.quickLinks}>
        <QuickLink icon="map-outline" label="Incident Map" onPress={() => navigation.navigate('AdminComplaintMap')} />
        <QuickLink icon="alert-circle-outline" label="Priority Queue" onPress={() => navigation.navigate('PriorityQueue')} />
        <QuickLink
          icon="shield-half-outline"
          label={`Multi-Hazard Intel (${intelSummary?.counts?.darkZones ?? 0} dark · ${intelSummary?.counts?.activeCascades ?? 0} cascades)`}
          onPress={() => navigation.navigate('MultiHazardIntel', { destinationRouteName: 'ComplaintDetails' })}
        />
        <QuickLink icon="notifications-outline" label="Alerts" onPress={() => navigation.navigate('DisasterAlerts')} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Recent Incidents</Text>
        {!loading && recentIncidents.length === 0 && <Text style={styles.emptyText}>No incidents yet.</Text>}
        {recentIncidents.map((incident) => {
          const tier = getPriorityTierStyle(incident.priority_tier);
          return (
            <TouchableOpacity
              key={incident.id}
              style={styles.incidentRow}
              onPress={() => navigation.navigate('ComplaintDetails', { id: incident.id })}
            >
              <View style={[styles.tierBadge, { backgroundColor: tier.bgColor }]}>
                <Text style={[styles.tierBadgeText, { color: tier.color }]}>{tier.label}</Text>
              </View>
              <Text style={styles.incidentLabel} numberOfLines={1}>{getHazardLabel(incident.hazard_type_code)}</Text>
              <Ionicons name="chevron-forward" size={16} color="#AEAEB2" />
            </TouchableOpacity>
          );
        })}
      </View>
    </ScrollView>
  );
}

function StatCard({ label, value, onPress, emphasis }) {
  return (
    <TouchableOpacity style={[styles.statCard, emphasis && styles.statCardEmphasis]} onPress={onPress}>
      <Text style={[styles.statValue, emphasis && { color: '#FFFFFF' }]}>{value}</Text>
      <Text style={[styles.statLabel, emphasis && { color: '#D1D5DB' }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function QuickLink({ icon, label, onPress }) {
  return (
    <TouchableOpacity style={styles.quickLink} onPress={onPress}>
      <Ionicons name={icon} size={22} color={BLUE} />
      <Text style={styles.quickLinkLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color="#AEAEB2" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 50, paddingBottom: 12, backgroundColor: '#FFFFFF' },
  brand: { fontSize: 20, fontWeight: '700', color: '#1D1D1F' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 20 },
  statCard: { width: '47%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16 },
  statCardEmphasis: { backgroundColor: '#111827' },
  statValue: { fontSize: 26, fontWeight: '700', color: '#1D1D1F' },
  statLabel: { fontSize: 11, color: '#6E6E73', marginTop: 4, textTransform: 'uppercase', fontWeight: '600' },
  quickLinks: { paddingHorizontal: 20, gap: 8, marginBottom: 20 },
  quickLink: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14 },
  quickLinkLabel: { flex: 1, fontSize: 15, fontWeight: '500', color: '#1D1D1F' },
  section: { paddingHorizontal: 20, paddingBottom: 30 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#1D1D1F', marginBottom: 10 },
  emptyText: { color: '#6E6E73', fontSize: 14 },
  incidentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 8 },
  tierBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  tierBadgeText: { fontSize: 9, fontWeight: '700' },
  incidentLabel: { flex: 1, fontSize: 14, fontWeight: '500', color: '#1D1D1F' },
});
