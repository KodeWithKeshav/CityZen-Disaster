import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { makeApiCall, apiClient } from '../../../config/supabase';

const SOURCE_LABELS = { 'open-meteo': 'Weather', usgs: 'Seismic', gdacs: 'GDACS' };
const SEVERITY_COLORS = { extreme: '#111827', severe: '#991B1B', moderate: '#B45309', minor: '#4B5563' };

/**
 * Live multi-source disaster alert strip (Open-Meteo severe weather + USGS
 * earthquakes + GDACS floods/cyclones). Polls GET /api/disaster/alerts/
 * active, geofiltered when `latitude`/`longitude` are given. Renders
 * nothing while there are no active alerts.
 */
export default function AlertBanner({ latitude, longitude, dismissible = true }) {
  const [alerts, setAlerts] = useState([]);
  const [index, setIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  const load = useCallback(async () => {
    try {
      const qs = Number.isFinite(latitude) && Number.isFinite(longitude) ? `?latitude=${latitude}&longitude=${longitude}` : '';
      const res = await makeApiCall(`${apiClient.disaster.alertsActive}${qs}`);
      if (res?.success) setAlerts(res.alerts || []);
    } catch {
      // Alerts are supplementary -- a failed fetch stays silent.
    }
  }, [latitude, longitude]);

  useEffect(() => {
    load();
    const interval = setInterval(load, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [load]);

  if (dismissed || alerts.length === 0) return null;
  const alert = alerts[Math.min(index, alerts.length - 1)];
  const color = SEVERITY_COLORS[(alert.severity || '').toLowerCase()] || SEVERITY_COLORS.moderate;

  return (
    <View style={[styles.banner, { backgroundColor: color }]}>
      <Ionicons name="warning" size={16} color="#FFFFFF" />
      <Text style={styles.source}>{SOURCE_LABELS[alert.source] || alert.source}</Text>
      <Text style={styles.message} numberOfLines={1}>{alert.title || alert.description}</Text>
      {alerts.length > 1 && (
        <TouchableOpacity onPress={() => setIndex((i) => (i + 1) % alerts.length)} style={styles.nextBtn}>
          <Text style={styles.nextText}>{index + 1}/{alerts.length}</Text>
        </TouchableOpacity>
      )}
      {dismissible && (
        <TouchableOpacity onPress={() => setDismissed(true)} style={styles.closeBtn} accessibilityLabel="Dismiss alert">
          <Ionicons name="close" size={16} color="#FFFFFF" />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  source: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', opacity: 0.9 },
  message: { color: '#FFFFFF', fontSize: 12, flex: 1 },
  nextBtn: { paddingHorizontal: 4 },
  nextText: { color: '#FFFFFF', fontSize: 11, opacity: 0.85 },
  closeBtn: { padding: 2 },
});
