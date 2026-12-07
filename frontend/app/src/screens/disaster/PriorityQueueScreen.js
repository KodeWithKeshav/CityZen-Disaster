import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { getPriorityTierStyle, formatScore } from '../../utils/disasterPriorityUtils';
import { getHazardLabel } from '../../utils/hazardTypes';

const TIER_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'MINIMAL'];

/**
 * Admin priority queue -- incidents ranked by the 6-dimension AHP-weighted
 * engine (see backend/services/disaster/priorityEngine.js). Mirrors the web
 * app's PriorityQueue.jsx.
 */
export default function PriorityQueueScreen({ navigation }) {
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

  const sorted = useMemo(() => [...incidents].sort((a, b) => {
    const ta = TIER_ORDER.indexOf(a.priority_tier || 'MINIMAL');
    const tb = TIER_ORDER.indexOf(b.priority_tier || 'MINIMAL');
    if (ta !== tb) return ta - tb;
    return (b.priority_score || 0) - (a.priority_score || 0);
  }), [incidents]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginRight: 12 }}>
          <Ionicons name="chevron-back" size={24} color="#1D1D1F" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Priority Queue</Text>
      </View>
      {loading ? (
        <View style={styles.loading}><ActivityIndicator size="large" color="#0071E3" /></View>
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, gap: 8 }}
          ListEmptyComponent={<Text style={styles.empty}>No incidents to prioritise.</Text>}
          renderItem={({ item, index }) => {
            const tier = getPriorityTierStyle(item.priority_tier);
            const score = formatScore(item.priority_score);
            return (
              <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('ComplaintDetails', { id: item.id })}>
                <Text style={styles.rank}>{index + 1}</Text>
                <View style={[styles.tierBadge, { backgroundColor: tier.bgColor }]}>
                  <Text style={[styles.tierBadgeText, { color: tier.color }]}>{tier.label}</Text>
                </View>
                <Text style={styles.score}>{score !== null ? score : '—'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label} numberOfLines={1}>{getHazardLabel(item.hazard_type_code)}</Text>
                  <Text style={styles.sub}>{item.observation_count || 0} observation(s)</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#AEAEB2" />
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 14, padding: 12 },
  rank: { fontSize: 13, fontWeight: '700', color: '#AEAEB2', width: 20 },
  tierBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  tierBadgeText: { fontSize: 9, fontWeight: '700' },
  score: { fontSize: 13, fontWeight: '700', color: '#1D1D1F', width: 32 },
  label: { fontSize: 14, fontWeight: '600', color: '#1D1D1F' },
  sub: { fontSize: 11, color: '#86868B', marginTop: 2 },
});
