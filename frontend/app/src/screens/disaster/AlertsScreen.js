import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeApiCall, apiClient } from '../../../config/supabase';

const SOURCE_LABELS = { 'open-meteo': 'Weather', usgs: 'Seismic', gdacs: 'GDACS' };
const SEVERITY_COLORS = { extreme: '#111827', severe: '#991B1B', moderate: '#B45309', minor: '#4B5563' };

/**
 * Real-time disaster alerts screen -- live feed from Open-Meteo severe
 * weather, USGS earthquakes, and GDACS flood/cyclone events. Mirrors the
 * web app's Alerts.jsx.
 */
export default function AlertsScreen({ navigation }) {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [canRefresh, setCanRefresh] = useState(false);
  const [refreshingSources, setRefreshingSources] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('userData').then((raw) => {
      try {
        const u = JSON.parse(raw || '{}');
        setCanRefresh(['admin', 'responder'].includes(u?.userType));
      } catch { /* ignore */ }
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await makeApiCall(apiClient.disaster.alertsActive);
      if (res?.success) setAlerts(res.alerts || []);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleRefreshSources = async () => {
    setRefreshingSources(true);
    try {
      await makeApiCall(apiClient.disaster.alertsRefresh, { method: 'POST' });
      await load();
    } catch { /* ignore */ }
    finally { setRefreshingSources(false); }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginRight: 12 }}>
          <Ionicons name="chevron-back" size={24} color="#1D1D1F" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Disaster Alerts</Text>
        {canRefresh && (
          <TouchableOpacity onPress={handleRefreshSources} style={{ marginLeft: 'auto' }} disabled={refreshingSources}>
            <Ionicons name="refresh" size={20} color={refreshingSources ? '#AEAEB2' : '#0071E3'} />
          </TouchableOpacity>
        )}
      </View>
      {loading ? (
        <View style={styles.loading}><ActivityIndicator size="large" color="#0071E3" /></View>
      ) : (
        <FlatList
          data={alerts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, gap: 10 }}
          ListEmptyComponent={<Text style={styles.empty}>No active alerts.</Text>}
          renderItem={({ item }) => {
            const color = SEVERITY_COLORS[(item.severity || '').toLowerCase()] || SEVERITY_COLORS.minor;
            return (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.source}>{SOURCE_LABELS[item.source] || item.source}</Text>
                  <View style={[styles.severityBadge, { backgroundColor: color }]}>
                    <Text style={styles.severityText}>{(item.severity || 'unknown').toUpperCase()}</Text>
                  </View>
                </View>
                <Text style={styles.title}>{item.title}</Text>
                {item.description && <Text style={styles.description}>{item.description}</Text>}
              </View>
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
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  source: { fontSize: 11, fontWeight: '700', color: '#6E6E73', textTransform: 'uppercase' },
  severityBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  severityText: { fontSize: 9, fontWeight: '700', color: '#FFFFFF' },
  title: { fontSize: 15, fontWeight: '600', color: '#1D1D1F', marginBottom: 4 },
  description: { fontSize: 13, color: '#6E6E73', lineHeight: 18 },
});
