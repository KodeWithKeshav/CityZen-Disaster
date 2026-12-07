import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, TextInput, Alert, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { makeApiCall, apiClient } from '../../../config/supabase';
import { appendFileToFormData } from '../../utils/formDataHelper';
import { HAZARD_TYPES } from '../../utils/hazardTypes';
import EvidenceStateBadge from '../../components/disaster/EvidenceStateBadge';

// New Cloudinary account for the disaster app's media (separate from the
// old civic account, which this redesign no longer uploads to).
const CLOUDINARY_URL = 'https://api.cloudinary.com/v1_1/kjjbl5xw/image/upload';
const UPLOAD_PRESET = 'damage';
const BLUE = '#0071E3';

/**
 * Citizen damage-report flow -- the mobile redesign of SubmitComplaint-
 * Screen/MultiStepSubmitComplaintScreen for the disaster use case,
 * simplified to a single screen for this pass (reuses the same Cloudinary
 * upload pattern and expo-location/expo-image-picker calls unchanged).
 * Posts to POST /api/disaster/observations/submit.
 */
export default function ReportDamageScreen({ navigation }) {
  const [hazardTypeCode, setHazardTypeCode] = useState(null);
  const [image, setImage] = useState(null);
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  const pickImage = async (fromCamera) => {
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission Required', `Please allow access to your ${fromCamera ? 'camera' : 'photo library'}.`);
      return;
    }
    const launch = fromCamera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    const result = await launch({ mediaTypes: ['images'], allowsEditing: false, quality: 0.8, base64: false });
    if (!result.canceled) setImage(result.assets[0]);
  };

  const acquireLocation = useCallback(async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Please allow location access to report damage.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude, accuracy } = position.coords;
      let address = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      try {
        const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&zoom=18`, {
          headers: { Accept: 'application/json' },
        });
        const geoData = await geoRes.json();
        if (geoData?.display_name) address = geoData.display_name;
      } catch { /* reverse geocode is best-effort -- coordinates still work */ }
      setLocation({ lat: latitude, lng: longitude, accuracy, address });
    } catch {
      Alert.alert('Location Error', 'Could not get your location. Please try again.');
    } finally {
      setLocating(false);
    }
  }, []);

  const handleSubmit = async () => {
    if (!hazardTypeCode) return Alert.alert('Select a damage type.');
    if (!location) return Alert.alert('Add your location first.');
    setSubmitting(true);
    try {
      let imageUrls = [];
      if (image) {
        const formData = new FormData();
        await appendFileToFormData(formData, 'file', image.uri, image.fileName || 'damage.jpg', image.mimeType || 'image/jpeg');
        formData.append('upload_preset', UPLOAD_PRESET);
        const cloudRes = await fetch(CLOUDINARY_URL, { method: 'POST', body: formData });
        const cloudResult = await cloudRes.json();
        if (cloudResult.secure_url) imageUrls = [cloudResult.secure_url];
      }
      const res = await makeApiCall(apiClient.disaster.submitObservation, {
        method: 'POST',
        body: JSON.stringify({
          hazardTypeCode,
          description: description || null,
          imageUrls,
          latitude: location.lat,
          longitude: location.lng,
          locationAccuracyM: location.accuracy,
          locationAddress: location.address,
          locationPrivacyLevel: 'exact',
        }),
      });
      if (res?.success) setResult(res);
      else Alert.alert('Submission Failed', res?.message || 'Please try again.');
    } catch (err) {
      Alert.alert('Submission Failed', err.message || 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <View style={styles.resultContainer}>
        <View style={styles.resultCard}>
          <View style={styles.successIcon}><Ionicons name="checkmark" size={32} color="#059669" /></View>
          <Text style={styles.resultTitle}>Report Submitted</Text>
          <Text style={styles.resultSubtitle}>
            {result.isNewIncident ? 'This created a new tracked incident.' : 'This corroborates an existing tracked incident -- thank you.'}
          </Text>
          <View style={{ marginBottom: 20 }}><EvidenceStateBadge state={result.observation?.evidence_state} size="lg" /></View>
          {(result.multiHazardIntel?.compoundCascades?.cascades?.length > 0 ||
            result.multiHazardIntel?.landslideWashout?.responderSafetyWarning ||
            result.multiHazardIntel?.seismicRisk?.secondaryCollapseRisk) && (
            <View style={{ width: '100%', backgroundColor: '#FFF1F2', borderColor: '#FECDD3', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 16 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#881337', textTransform: 'uppercase', marginBottom: 4 }}>
                Immediate Safety Advisory
              </Text>
              {(result.multiHazardIntel?.compoundCascades?.cascades || []).slice(0, 2).map((c, idx) => (
                <Text key={idx} style={{ fontSize: 12, color: '#881337', lineHeight: 17, marginBottom: 4 }}>
                  {c.title}: {c.basis}
                </Text>
              ))}
              {result.multiHazardIntel?.seismicRisk?.secondaryCollapseRisk && (
                <Text style={{ fontSize: 12, color: '#881337', lineHeight: 17, marginBottom: 4 }}>
                  Aftershock Collapse Warning: {result.multiHazardIntel.seismicRisk.basis}
                </Text>
              )}
              {result.multiHazardIntel?.landslideWashout?.responderSafetyWarning && (
                <Text style={{ fontSize: 12, color: '#881337', lineHeight: 17 }}>
                  {result.multiHazardIntel.landslideWashout.mode === 'pavement_washout' ? 'Pavement Washout: ' : 'Slope Instability: '}
                  {result.multiHazardIntel.landslideWashout.advisory}
                </Text>
              )}
            </View>
          )}
          <TouchableOpacity style={styles.primaryButton} onPress={() => navigation.navigate('CitizenDashboard')}>
            <Text style={styles.primaryButtonText}>Done</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginBottom: 12 }}>
          <Ionicons name="chevron-back" size={24} color="#1D1D1F" />
        </TouchableOpacity>
        <Text style={styles.title}>Report Damage</Text>
        <Text style={styles.subtitle}>Help build a live, verified picture of disaster damage in your area.</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>What are you reporting?</Text>
        <View style={styles.grid}>
          {HAZARD_TYPES.map((h) => {
            const active = hazardTypeCode === h.code;
            return (
              <TouchableOpacity
                key={h.code}
                style={[styles.hazardCard, active && styles.hazardCardActive]}
                onPress={() => setHazardTypeCode(h.code)}
              >
                <Ionicons name={h.icon} size={24} color={active ? BLUE : '#6E6E73'} />
                <Text style={[styles.hazardLabel, active && { color: '#1D1D1F' }]}>{h.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Photo evidence</Text>
        {image ? (
          <View style={styles.photoPreviewWrap}>
            <Image source={{ uri: image.uri }} style={styles.photoPreview} />
            <TouchableOpacity style={styles.removePhotoBtn} onPress={() => setImage(null)}>
              <Ionicons name="close" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity style={styles.photoButton} onPress={() => pickImage(true)}>
              <Ionicons name="camera-outline" size={22} color="#6E6E73" />
              <Text style={styles.photoButtonText}>Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.photoButton} onPress={() => pickImage(false)}>
              <Ionicons name="images-outline" size={22} color="#6E6E73" />
              <Text style={styles.photoButtonText}>Library</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Describe what you see</Text>
        <TextInput
          style={styles.textArea}
          multiline
          numberOfLines={4}
          placeholder="e.g. Water is knee-deep on the main road…"
          placeholderTextColor="#AEAEB2"
          value={description}
          onChangeText={setDescription}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Location</Text>
        {location ? (
          <View style={styles.locationCard}>
            <Ionicons name="location" size={20} color={BLUE} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.locationAddress} numberOfLines={2}>{location.address}</Text>
              <Text style={styles.locationAccuracy}>accuracy ±{Math.round(location.accuracy)}m</Text>
            </View>
            <TouchableOpacity onPress={acquireLocation}><Text style={{ color: BLUE, fontWeight: '600' }}>Update</Text></TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={styles.locationButton} onPress={acquireLocation} disabled={locating}>
            {locating ? <ActivityIndicator color={BLUE} /> : <Ionicons name="location-outline" size={20} color={BLUE} />}
            <Text style={styles.locationButtonText}>{locating ? 'Getting your location…' : 'Use my current location'}</Text>
          </TouchableOpacity>
        )}
      </View>

      <TouchableOpacity
        style={[styles.submitButton, (!hazardTypeCode || !location || submitting) && styles.submitButtonDisabled]}
        onPress={handleSubmit}
        disabled={!hazardTypeCode || !location || submitting}
      >
        {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitButtonText}>Submit Report</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F7' },
  header: { padding: 20, paddingTop: 50 },
  title: { fontSize: 26, fontWeight: '700', color: '#1D1D1F' },
  subtitle: { fontSize: 15, color: '#6E6E73', marginTop: 4 },
  section: { paddingHorizontal: 20, marginBottom: 20 },
  sectionTitle: { fontSize: 17, fontWeight: '600', color: '#1D1D1F', marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  hazardCard: {
    width: '47%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: 'rgba(0,0,0,0.05)', gap: 8,
  },
  hazardCardActive: { borderColor: BLUE, backgroundColor: '#EFF6FF' },
  hazardLabel: { fontSize: 13, fontWeight: '500', color: '#1D1D1F' },
  photoButton: {
    flex: 1, height: 100, backgroundColor: '#FFFFFF', borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: 'rgba(0,0,0,0.05)', borderStyle: 'dashed',
  },
  photoButtonText: { fontSize: 13, color: '#6E6E73', fontWeight: '500' },
  photoPreviewWrap: { borderRadius: 16, overflow: 'hidden' },
  photoPreview: { width: '100%', height: 200, borderRadius: 16 },
  removePhotoBtn: {
    position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center', justifyContent: 'center',
  },
  textArea: {
    backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, fontSize: 15, color: '#1D1D1F', minHeight: 100, textAlignVertical: 'top',
    borderWidth: 1, borderColor: 'rgba(0,0,0,0.05)',
  },
  locationCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: 'rgba(0,0,0,0.05)',
  },
  locationAddress: { fontSize: 14, color: '#1D1D1F' },
  locationAccuracy: { fontSize: 12, color: '#86868B', marginTop: 2 },
  locationButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 16,
    height: 56, borderWidth: 1, borderColor: 'rgba(0,0,0,0.05)',
  },
  locationButtonText: { fontSize: 15, fontWeight: '600', color: BLUE },
  submitButton: {
    marginHorizontal: 20, height: 56, backgroundColor: BLUE, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
  },
  submitButtonDisabled: { opacity: 0.5 },
  submitButtonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  resultContainer: { flex: 1, backgroundColor: '#F5F5F7', alignItems: 'center', justifyContent: 'center', padding: 24 },
  resultCard: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 28, alignItems: 'center', width: '100%' },
  successIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#D1FAE5', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  resultTitle: { fontSize: 20, fontWeight: '700', color: '#1D1D1F', marginBottom: 6 },
  resultSubtitle: { fontSize: 15, color: '#6E6E73', textAlign: 'center', marginBottom: 16 },
  primaryButton: { backgroundColor: BLUE, borderRadius: 14, height: 48, width: '100%', alignItems: 'center', justifyContent: 'center' },
  primaryButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
