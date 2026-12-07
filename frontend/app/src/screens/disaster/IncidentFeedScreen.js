import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { getHazardMeta } from '../../utils/hazardTypes';
import { getPriorityTierStyle, getIncidentStatusStyle } from '../../utils/disasterPriorityUtils';

/**
 * Public incident feed (merges the former ComplaintFeedScreen /
 * InstagramStyleFeedScreen duplicate pair into one list, per the redesign's
 * cleanup item). Read-only, no auth required.
 */
export default function IncidentFeedScreen({ navigation }) {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    makeApiCall(apiClient.disaster.incidents)
      .then((res) => { if (!cancelled && res?.success) setIncidents(res.incidents || []); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginRight: 12 }}>
          <Ionicons name="chevron-back" size={24} color="#1D1D1F" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Incident Feed</Text>
      </View>
      {loading ? (
        <View style={styles.loading}><ActivityIndicator size="large" color="#0071E3" /></View>
      ) : (
        <FlatList
          data={incidents}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListEmptyComponent={<Text style={styles.empty}>No incidents tracked yet.</Text>}
          renderItem={({ item }) => {
            const meta = getHazardMeta(item.hazard_type_code);
            const tier = getPriorityTierStyle(item.priority_tier);
            const status = getIncidentStatusStyle(item.status);
            return (
              <TouchableOpacity style={styles.card} onPress={() => navigation.navigate('ObservationDetail', { id: item.id })}>
                <View style={styles.iconWrap}><Ionicons name={meta.icon} size={22} color="#6E6E73" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{meta.label}</Text>
                  <Text style={styles.cardSub}>{item.observation_count || 0} report(s)</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <View style={[styles.badge, { backgroundColor: tier.bgColor }]}>
                    <Text style={[styles.badgeText, { color: tier.color }]}>{tier.label}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: status.bgColor }]}>
                    <Text style={[styles.badgeText, { color: status.color }]}>{status.label}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 50, paddingBottom: 12, backgroundColor: '#FFFFFF' },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#1D1D1F' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { textAlign: 'center', color: '#6E6E73', marginTop: 40, fontSize: 15 },
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, gap: 12,
  },
  iconWrap: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#F5F5F7', alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#1D1D1F' },
  cardSub: { fontSize: 12, color: '#86868B', marginTop: 2 },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  badgeText: { fontSize: 9, fontWeight: '700' },
});
