import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { getHazardMeta } from '../../utils/hazardTypes';
import { getPriorityTierStyle } from '../../utils/disasterPriorityUtils';
import AlertBanner from '../../components/disaster/AlertBanner';

const BLUE = '#0071E3';

/**
 * Citizen Home, redesigned for the disaster use case (was
 * screens/citizen/CitizenDashboard.js). One big "Report Damage" button, a
 * live alert banner, shortcuts, and nearby tracked incidents.
 */
export default function CitizenHomeScreen({ navigation }) {
  const [userData, setUserData] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem('userData').then((raw) => {
      try { setUserData(JSON.parse(raw || 'null')); } catch { /* ignore */ }
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    makeApiCall(`${apiClient.disaster.incidents}?limit=6`)
      .then((res) => { if (!cancelled && res?.success) setRecent(res.incidents || []); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: async () => { await AsyncStorage.multiRemove(['authToken', 'userData']); navigation.replace('Welcome'); } },
    ]);
  };

  const shortcuts = [
    { icon: 'map-outline', label: 'Incident Map', onPress: () => navigation.navigate('ComplaintMap') },
    { icon: 'shield-half-outline', label: 'Hazard Intel', onPress: () => navigation.navigate('MultiHazardIntel', { destinationRouteName: 'ComplaintDetail' }) },
    { icon: 'documents-outline', label: 'My Reports', onPress: () => navigation.navigate('PersonalReports') },
    { icon: 'list-outline', label: 'Feed', onPress: () => navigation.navigate('ComplaintFeed') },
  ];

  return (
    <ScrollView style={styles.container}>
      <View style={styles.topBar}>
        <Text style={styles.brand}>Damage Intel</Text>
        <TouchableOpacity onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={22} color="#6E6E73" />
        </TouchableOpacity>
      </View>

      <AlertBanner />

      <View style={styles.hero}>
        <Text style={styles.heroTitle}>Report what you see</Text>
        <Text style={styles.heroSubtitle}>Verified, prioritised damage reports help responders reach what matters most, first.</Text>
        <TouchableOpacity style={styles.reportButton} onPress={() => navigation.navigate('SubmitComplaint')}>
          <Ionicons name="add" size={22} color="#FFFFFF" />
          <Text style={styles.reportButtonText}>Report Damage</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Explore</Text>
        <View style={styles.shortcutsRow}>
          {shortcuts.map((s) => (
            <TouchableOpacity key={s.label} style={styles.shortcut} onPress={s.onPress}>
              <Ionicons name={s.icon} size={28} color={BLUE} />
              <Text style={styles.shortcutLabel}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Nearby Incidents</Text>
        {loading ? (
          <Text style={styles.emptyText}>Loading…</Text>
        ) : recent.length === 0 ? (
          <Text style={styles.emptyText}>No incidents tracked yet.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
            {recent.map((incident) => {
              const meta = getHazardMeta(incident.hazard_type_code);
              const tier = getPriorityTierStyle(incident.priority_tier);
              return (
                <TouchableOpacity
                  key={incident.id}
                  style={styles.incidentCard}
                  onPress={() => navigation.navigate('ComplaintDetail', { id: incident.id })}
                >
                  <View style={styles.incidentIconWrap}><Ionicons name={meta.icon} size={28} color="#6E6E73" /></View>
                  <View style={[styles.tierBadge, { backgroundColor: tier.bgColor }]}>
                    <Text style={[styles.tierBadgeText, { color: tier.color }]}>{tier.label}</Text>
                  </View>
                  <Text style={styles.incidentLabel} numberOfLines={2}>{meta.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  topBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 50, paddingBottom: 12,
    backgroundColor: '#FFFFFF',
  },
  brand: { fontSize: 20, fontWeight: '700', color: '#1D1D1F' },
  hero: { padding: 20 },
  heroTitle: { fontSize: 24, fontWeight: '700', color: '#1D1D1F' },
  heroSubtitle: { fontSize: 14, color: '#6E6E73', marginTop: 4, marginBottom: 16 },
  reportButton: {
    flexDirection: 'row', backgroundColor: BLUE, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  reportButtonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  section: { paddingHorizontal: 20, marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#1D1D1F', marginBottom: 10 },
  shortcutsRow: { flexDirection: 'row', gap: 10 },
  shortcut: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, paddingVertical: 20, alignItems: 'center', gap: 8 },
  shortcutLabel: { fontSize: 13, fontWeight: '500', color: '#1D1D1F', textAlign: 'center' },
  emptyText: { color: '#6E6E73', fontSize: 14 },
  incidentCard: { width: 140, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12, gap: 8 },
  incidentIconWrap: { height: 60, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F5F7', borderRadius: 10 },
  tierBadge: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  tierBadgeText: { fontSize: 9, fontWeight: '700' },
  incidentLabel: { fontSize: 13, fontWeight: '500', color: '#1D1D1F' },
});
