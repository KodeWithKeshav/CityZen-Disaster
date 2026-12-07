import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Image, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { getHazardMeta } from '../../utils/hazardTypes';
import EvidenceStateBadge from '../../components/disaster/EvidenceStateBadge';

/**
 * "My Observations" (was PersonalReports) -- this citizen's own submitted
 * reports. `mine=true` is resolved server-side from the caller's JWT (see
 * backend/routes/disaster/observations.js), never a client-supplied id.
 */
export default function MyObservationsScreen({ navigation }) {
  const [observations, setObservations] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    makeApiCall(`${apiClient.disaster.observations}?mine=true`)
      .then((res) => { if (!cancelled && res?.success) setObservations(res.observations || []); })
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
        <Text style={styles.headerTitle}>My Observations</Text>
      </View>
      {loading ? (
        <View style={styles.loading}><ActivityIndicator size="large" color="#0071E3" /></View>
      ) : (
        <FlatList
          data={observations}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListEmptyComponent={<Text style={styles.empty}>You haven't submitted any reports yet.</Text>}
          renderItem={({ item }) => {
            const meta = getHazardMeta(item.hazard_type_code);
            const img = Array.isArray(item.image_urls) ? item.image_urls[0] : null;
            return (
              <TouchableOpacity
                style={styles.card}
                onPress={() => item.incident_id && navigation.navigate('ObservationDetail', { id: item.incident_id })}
              >
                <View style={styles.thumb}>
                  {img ? <Image source={{ uri: img }} style={styles.thumbImg} /> : <Ionicons name={meta.icon} size={20} color="#6E6E73" />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{item.title || meta.label}</Text>
                  <Text style={styles.cardSub}>{new Date(item.created_at).toLocaleDateString()}</Text>
                </View>
                <EvidenceStateBadge state={item.evidence_state} />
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
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, gap: 12 },
  thumb: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#F5F5F7', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbImg: { width: '100%', height: '100%' },
  cardTitle: { fontSize: 15, fontWeight: '600', color: '#1D1D1F' },
  cardSub: { fontSize: 12, color: '#86868B', marginTop: 2 },
});
