import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, ActivityIndicator, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { getHazardLabel } from '../../utils/hazardTypes';
import { getPriorityTierStyle, getIncidentStatusStyle, formatScore, DIMENSION_LABELS } from '../../utils/disasterPriorityUtils';
import EvidenceStateBadge from '../../components/disaster/EvidenceStateBadge';
import MultiHazardIntelCard from '../../components/disaster/MultiHazardIntelCard';

const BLUE = '#0071E3';

/**
 * Incident dossier -- used by both citizens (read + "I can confirm this")
 * and admins/responders (who additionally see the full priority breakdown
 * and a "mark human-reviewed" action), mirroring the web app's
 * IncidentDossier.jsx / CitizenIncidentDetail.jsx in one screen.
 */
export default function ObservationDetailScreen({ navigation, route }) {
  const { id } = route.params || {};
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(null);
  const [analyzingIntel, setAnalyzingIntel] = useState(false);
  const [userType, setUserType] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await makeApiCall(apiClient.disaster.incidentById(id));
      if (res?.success) setData(res);
    } catch {
      Alert.alert('Error', 'Failed to load incident.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    AsyncStorage.getItem('userData').then((raw) => {
      try { setUserType(JSON.parse(raw || '{}')?.userType); } catch { /* ignore */ }
    });
  }, [load]);

  const handleConfirm = async (observationId) => {
    setConfirming(observationId);
    try {
      const deviceId = await AsyncStorage.getItem('cz_device_id') || `dev_${Math.random().toString(36).slice(2)}`;
      await AsyncStorage.setItem('cz_device_id', deviceId);
      const res = await makeApiCall(apiClient.disaster.confirmObservation(observationId), {
        method: 'POST',
        body: JSON.stringify({ deviceId }),
      });
      if (res?.success) Alert.alert(res.alreadyConfirmed ? 'Already confirmed' : 'Thanks for confirming');
    } catch {
      Alert.alert('Error', 'Could not confirm.');
    } finally {
      setConfirming(null);
    }
  };

  const handleReview = async (observationId) => {
    try {
      const res = await makeApiCall(apiClient.disaster.reviewObservation(observationId), { method: 'POST' });
      if (res?.success) { Alert.alert('Marked human-reviewed'); load(); }
    } catch {
      Alert.alert('Error', 'Could not mark as reviewed.');
    }
  };

  const handleAnalyzeIntel = async () => {
    setAnalyzingIntel(true);
    try {
      const res = await makeApiCall(apiClient.disaster.analyzeIncidentIntel(id), { method: 'POST' });
      if (res?.success) {
        Alert.alert('Refreshed', 'Multi-hazard intelligence updated.');
        load();
      } else {
        Alert.alert('Error', res?.message || 'Could not analyze incident.');
      }
    } catch {
      Alert.alert('Error', 'Could not analyze incident.');
    } finally {
      setAnalyzingIntel(false);
    }
  };

  const canReview = userType === 'admin' || userType === 'responder';

  if (loading) {
    return <View style={styles.loading}><ActivityIndicator size="large" color={BLUE} /></View>;
  }
  if (!data?.incident) {
    return <View style={styles.loading}><Text>Incident not found.</Text></View>;
  }

  const { incident, observations } = data;
  const tier = getPriorityTierStyle(incident.priority_tier);
  const status = getIncidentStatusStyle(incident.status);
  const score = formatScore(incident.priority_score);
  const dims = incident.priority_breakdown?.dimensions;

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginBottom: 12 }}>
          <Ionicons name="chevron-back" size={24} color="#1D1D1F" />
        </TouchableOpacity>
        <Text style={styles.title}>{getHazardLabel(incident.hazard_type_code)}</Text>
        <Text style={styles.subtitle}>{incident.observation_count || 0} report(s) consolidated</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {score !== null && (
            <View style={[styles.badge, { backgroundColor: tier.bgColor }]}>
              <Text style={[styles.badgeText, { color: tier.color }]}>{tier.label} · {score}</Text>
            </View>
          )}
          <View style={[styles.badge, { backgroundColor: status.bgColor }]}>
            <Text style={[styles.badgeText, { color: status.color }]}>{status.label}</Text>
          </View>
        </View>
      </View>

      {canReview && dims && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Priority Breakdown</Text>
          <View style={styles.breakdownCard}>
            {Object.entries(DIMENSION_LABELS).filter(([k]) => dims[k]).map(([key, label]) => {
              const dim = dims[key];
              return (
                <View key={key} style={styles.dimRow}>
                  <Text style={styles.dimLabel}>{label}</Text>
                  <Text style={styles.dimValue}>{dim.available ? `${Math.round(dim.value * 100)}%` : 'N/A'}</Text>
                </View>
              );
            })}
          </View>
        </View>
      )}

      <MultiHazardIntelCard
        incident={incident}
        canReview={canReview}
        onAnalyze={canReview ? handleAnalyzeIntel : null}
        analyzing={analyzingIntel}
      />

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Reports</Text>
        {(observations || []).map((obs) => {
          const img = Array.isArray(obs.image_urls) ? obs.image_urls[0] : null;
          return (
            <View key={obs.id} style={styles.obsCard}>
              {img && <Image source={{ uri: img }} style={styles.obsImage} />}
              <View style={styles.obsHeader}>
                <EvidenceStateBadge state={obs.evidence_state} />
                <Text style={styles.obsDate}>{new Date(obs.created_at).toLocaleDateString()}</Text>
              </View>
              {obs.description && <Text style={styles.obsDescription}>{obs.description}</Text>}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <TouchableOpacity
                  style={styles.confirmButton}
                  onPress={() => handleConfirm(obs.id)}
                  disabled={confirming === obs.id}
                >
                  <Ionicons name="checkmark" size={14} color={BLUE} />
                  <Text style={styles.confirmButtonText}>I can confirm this</Text>
                </TouchableOpacity>
                {canReview && obs.evidence_state !== 'human_reviewed' && (
                  <TouchableOpacity style={styles.reviewButton} onPress={() => handleReview(obs.id)}>
                    <Text style={styles.reviewButtonText}>Mark Reviewed</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { backgroundColor: '#FFFFFF', padding: 20, paddingTop: 50 },
  title: { fontSize: 22, fontWeight: '700', color: '#1D1D1F' },
  subtitle: { fontSize: 14, color: '#6E6E73', marginTop: 4 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  section: { padding: 20 },
  sectionTitle: { fontSize: 17, fontWeight: '600', color: '#1D1D1F', marginBottom: 10 },
  breakdownCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14 },
  dimRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F3F4F6' },
  dimLabel: { fontSize: 13, color: '#4B5563' },
  dimValue: { fontSize: 13, fontWeight: '700', color: '#1D1D1F' },
  obsCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, marginBottom: 10 },
  obsImage: { width: '100%', height: 180, borderRadius: 12, marginBottom: 10 },
  obsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  obsDate: { fontSize: 12, color: '#86868B' },
  obsDescription: { fontSize: 14, color: '#1D1D1F', lineHeight: 20 },
  confirmButton: {
    flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)', borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  confirmButtonText: { fontSize: 12, color: BLUE, fontWeight: '600' },
  reviewButton: { borderWidth: 1, borderColor: '#059669', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  reviewButtonText: { fontSize: 12, color: '#059669', fontWeight: '600' },
});
