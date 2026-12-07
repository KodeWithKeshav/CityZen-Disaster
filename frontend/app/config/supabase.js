import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

const API_TIMEOUT_MS = 12000;

// Resolve Metro host (for Expo Go) so API host matches the running dev machine IP
const getExpoMetroHost = () => {
  const hostUriFromExpoConfig = Constants?.expoConfig?.hostUri;
  if (hostUriFromExpoConfig) {
    return hostUriFromExpoConfig.split(':')[0];
  }

  const debuggerHostFromManifest = Constants?.manifest?.debuggerHost;
  if (debuggerHostFromManifest) {
    return debuggerHostFromManifest.split(':')[0];
  }

  const hostUriFromManifest2 = Constants?.manifest2?.extra?.expoClient?.hostUri;
  if (hostUriFromManifest2) {
    return hostUriFromManifest2.split(':')[0];
  }

  return null;
};

// Simple API URL generation without external dependencies
const generateApiBaseUrl = () => {
  const port = process.env.EXPO_PUBLIC_API_PORT || '3001';

  // In native dev (Expo Go), prefer Metro host to avoid stale hardcoded IPs.
  if (__DEV__ && Platform.OS !== 'web') {
    const metroHost = getExpoMetroHost();
    if (metroHost) {
      return `http://${metroHost}:${port}`;
    }
  }

  // Use environment variables set by setup-network.js
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  const host = process.env.EXPO_PUBLIC_API_HOST || 'localhost';
  return `http://${host}:${port}`;
};

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://edragfuoklcgdgtospuq.supabase.co';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVkcmFnZnVva2xjZ2RndG9zcHVxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTY1NDE3MjMsImV4cCI6MjA3MjExNzcyM30.A58Ms03zTZC6J5OuhQbkkZQy-5uTxgu4vlLilrjPEwo';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Dynamic API URL configuration for any device/network
const getApiBaseUrl = () => {
  return generateApiBaseUrl();
};

// API configuration - Works on any device
export const API_BASE_URL = getApiBaseUrl();

console.log('🔗 API_BASE_URL configured as:', API_BASE_URL);
console.log('📡 Expo Metro host detected as:', getExpoMetroHost() || 'NOT_DETECTED');
console.log('📱 Platform:', Platform.OS);
console.log('🔧 Development mode:', __DEV__);

export const apiClient = {
  // Base URL for constructing custom endpoints
  baseUrl: API_BASE_URL,

  // Health check endpoint
  health: `${API_BASE_URL}/health`,

  // Auth endpoints
  auth: {
    login: `${API_BASE_URL}/api/auth/login`,
    signup: `${API_BASE_URL}/api/auth/signup`,
    profile: `${API_BASE_URL}/api/auth/profile`,
    password: `${API_BASE_URL}/api/auth/password`,
    deleteAccount: `${API_BASE_URL}/api/auth/account`,
  },
  // Complaint endpoints
  complaints: {
    all: `${API_BASE_URL}/api/complaints/all`,
    create: `${API_BASE_URL}/api/complaints/create`,
    submit: `${API_BASE_URL}/api/complaints/submit`,
    personalReports: `${API_BASE_URL}/api/complaints/personal-reports`,
    analyzeText: `${API_BASE_URL}/api/complaints/analyze-text`,
  },
  // Admin endpoints
  admin: {
    dashboard: `${API_BASE_URL}/api/admin/dashboard`,
  },
  // Chatbot endpoint (mirrors the web app's apiClient.chatbot namespace)
  chatbot: {
    message: `${API_BASE_URL}/api/chatbot/message`,
  },
  // Dynamic translation endpoints
  translate: {
    batch: `${API_BASE_URL}/api/translate/batch`,
    text: `${API_BASE_URL}/api/translate/text`,
  },
  // Heatmap endpoints
  heatMap: {
    data: `${API_BASE_URL}/api/heat-map/data`,
    statistics: `${API_BASE_URL}/api/heat-map/statistics`,
  },

  // --- Post-Disaster Damage Intelligence (see backend/routes/disaster/*) ---
  disaster: {
    validateEvidence: `${API_BASE_URL}/api/disaster/observations/validate-evidence`,
    explainEvidence: `${API_BASE_URL}/api/disaster/observations/explain`,
    submitObservation: `${API_BASE_URL}/api/disaster/observations/submit`,
    observations: `${API_BASE_URL}/api/disaster/observations`,
    observationById: (id) => `${API_BASE_URL}/api/disaster/observations/${id}`,
    confirmObservation: (id) => `${API_BASE_URL}/api/disaster/observations/${id}/confirm`,
    reviewObservation: (id) => `${API_BASE_URL}/api/disaster/observations/${id}/review`,

    incidents: `${API_BASE_URL}/api/disaster/incidents`,
    incidentById: (id) => `${API_BASE_URL}/api/disaster/incidents/${id}`,
    updateIncident: (id) => `${API_BASE_URL}/api/disaster/incidents/${id}`,
    recomputeIncident: (id) => `${API_BASE_URL}/api/disaster/incidents/${id}/recompute`,

    alertsActive: `${API_BASE_URL}/api/disaster/alerts/active`,
    alertsAll: `${API_BASE_URL}/api/disaster/alerts`,
    alertsRefresh: `${API_BASE_URL}/api/disaster/alerts/refresh`,

    hazardTypes: `${API_BASE_URL}/api/disaster/admin/hazard-types`,
    agencies: `${API_BASE_URL}/api/disaster/admin/agencies`,
    stats: `${API_BASE_URL}/api/disaster/admin/stats`,

    watchPoints: `${API_BASE_URL}/api/disaster/flood-intel/watch-points`,
    floodHotspots: `${API_BASE_URL}/api/disaster/flood-intel/hotspots`,

    darkZones: `${API_BASE_URL}/api/disaster/intel/dark-zones`,
    corridors: `${API_BASE_URL}/api/disaster/intel/corridors`,
    intelSummary: `${API_BASE_URL}/api/disaster/intel/summary`,
    analyzeIncidentIntel: (id) => `${API_BASE_URL}/api/disaster/intel/incidents/${id}/analyze`,
  },
};

// Enhanced API call function with auto-discovery
export const makeApiCall = async (url, options = {}) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    console.log('📡 Making API call to:', url);

    const token = await AsyncStorage.getItem('authToken');

    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const defaultOptions = {
      headers: {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(token && { 'Authorization': `Bearer ${token}` }),
      },
    };

    const mergedOptions = {
      ...defaultOptions,
      ...options,
      signal: controller.signal,
      headers: {
        ...defaultOptions.headers,
        ...options.headers,
      },
    };

    console.log('📤 Request details:', {
      url,
      method: mergedOptions.method || 'GET',
      headers: mergedOptions.headers,
      body: mergedOptions.body ? 'DATA_PRESENT' : 'NO_BODY'
    });

    const response = await fetch(url, mergedOptions);
    console.log('📥 Response status:', response.status);

    const rawText = await response.text();
    let data = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch (_parseErr) {
        data = { message: rawText };
      }
    }
    console.log('📋 Response data:', data);

    if (!response.ok) {
      console.error('❌ API Error:', data);
      const validationMessage = Array.isArray(data.errors) && data.errors.length > 0
        ? data.errors[0].msg || data.errors[0].message
        : null;
      throw new Error(
        data.message || data.error || validationMessage || `HTTP ${response.status}: API call failed`
      );
    }

    return data;
  } catch (error) {
    console.error('🚨 API call error details:', {
      message: error.message,
      url,
      stack: error.stack
    });

    if (error.name === 'AbortError') {
      throw new Error('Server request timed out. Please check backend connectivity and try again.');
    }

    // Provide more specific error messages
    if (error.message.includes('Network request failed')) {
      throw new Error('Cannot connect to server. Make sure the backend is running and accessible.');
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
};
