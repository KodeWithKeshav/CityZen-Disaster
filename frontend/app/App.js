import React, { useState, useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SplashScreen from 'expo-splash-screen';
import { View, Image, Text, StyleSheet, LogBox } from 'react-native';
import './src/i18n';
import i18n from './src/i18n';
import LanguageSwitcherFAB from './src/components/LanguageSwitcherFAB';
import { TranslationProvider } from './src/context/TranslationContext';
import { AccessibilityProvider } from './src/context/AccessibilityContext';

// Ignore benign non-fatal developer notices in Expo Go
LogBox.ignoreLogs([
  'Primary API call failed',
  'Response.blob()',
  'No articles in primary response'
]);

// Keep the splash screen visible while assets/bundle initialize
SplashScreen.preventAutoHideAsync().catch(() => {});

// Import screens
import WelcomeScreen from './src/screens/auth/WelcomeScreen';
import CitizenAuthScreen from './src/screens/auth/CitizenAuthScreen';
import AdminAuthScreen from './src/screens/auth/AdminAuthScreen';
import CitizenLoginScreen from './src/screens/auth/CitizenLoginScreen';
import AdminLoginScreen from './src/screens/auth/AdminLoginScreen';
import CitizenSignupScreen from './src/screens/auth/CitizenSignupScreen';
import AdminSignupScreen from './src/screens/auth/AdminSignupScreen';
import LoginScreen from './src/screens/auth/LoginScreen';
import SignupScreen from './src/screens/auth/SignupScreen';
import CitizenManagement from './src/screens/admin/CitizenManagement';
import CitizenDetails from './src/screens/admin/CitizenDetails';
import CitizenTransparencyScreen from './src/screens/citizen/CitizenTransparencyScreen';
import CivicChatbotScreen from './src/screens/citizen/CivicChatbotScreen';
import FeedbackScreen from './src/screens/feedback/FeedbackScreen';
import SettingsScreen from './src/screens/citizen/SettingsScreen';

// Post-Disaster Damage Intelligence redesign -- see src/screens/disaster/*.
// The civic screens these replace (screens/citizen/CitizenDashboard,
// ComplaintMapScreen, ComplaintDetailScreen, ComplaintFeedScreen,
// InstagramStyleFeedScreen, PersonalReports, screens/complaint/
// MultiStepSubmitComplaintScreen, and screens/admin/AdminDashboard,
// EnhancedAdminDashboard, ModernAdminDashboard, PriorityQueue,
// AdminComplaintDetails, AdminComplaintMapScreen) are left on disk,
// unimported, for reference -- not deleted.
import CitizenHomeScreen from './src/screens/disaster/CitizenHomeScreen';
import ReportDamageScreen from './src/screens/disaster/ReportDamageScreen';
import IncidentMapScreen from './src/screens/disaster/IncidentMapScreen';
import IncidentFeedScreen from './src/screens/disaster/IncidentFeedScreen';
import MyObservationsScreen from './src/screens/disaster/MyObservationsScreen';
import ObservationDetailScreen from './src/screens/disaster/ObservationDetailScreen';
import SituationRoomDashboardScreen from './src/screens/disaster/SituationRoomDashboardScreen';
import PriorityQueueScreen from './src/screens/disaster/PriorityQueueScreen';
import AlertsScreen from './src/screens/disaster/AlertsScreen';
import MultiHazardIntelScreen from './src/screens/disaster/MultiHazardIntelScreen';

const Stack = createStackNavigator();

export default function App() {
  const [appIsReady, setAppIsReady] = useState(false);

  useEffect(() => {
    async function prepare() {
      try {
        // Ensure the CityZen logo is prominently visible on initial startup
        await new Promise(resolve => setTimeout(resolve, 1200));
      } catch (e) {
        console.warn(e);
      } finally {
        setAppIsReady(true);
        await SplashScreen.hideAsync().catch(() => {});
      }
    }
    prepare();
  }, []);

  if (!appIsReady) {
    return (
      <View style={styles.splashContainer}>
        <StatusBar style="dark" />
        <Image
          source={require('./assets/logo.png')}
          style={styles.splashLogo}
          resizeMode="contain"
        />
        <Text style={styles.splashText}>{i18n.t('auth:welcome.brand', 'CITYZEN')}</Text>
        <Text style={styles.splashSubtext}>{i18n.t('auth:welcome.portalLabel', 'Post-Disaster Damage Intelligence')}</Text>
      </View>
    );
  }

  return (
    <AccessibilityProvider>
    <TranslationProvider>
      <NavigationContainer>
        <StatusBar style="auto" />
        <Stack.Navigator
        screenOptions={{
          headerShown: false,
          gestureEnabled: false
        }}
        initialRouteName="Welcome"
      >
        {/* Welcome & Auth Selection Screens */}
        <Stack.Screen name="Welcome" component={WelcomeScreen} />
        <Stack.Screen name="CitizenAuth" component={CitizenAuthScreen} />
        <Stack.Screen name="AdminAuth" component={AdminAuthScreen} />
        
        {/* Citizen Auth Screens */}
        <Stack.Screen name="CitizenLogin" component={CitizenLoginScreen} />
        <Stack.Screen name="CitizenSignup" component={CitizenSignupScreen} />
        
        {/* Admin Auth Screens */}
        <Stack.Screen name="AdminLogin" component={AdminLoginScreen} />
        <Stack.Screen name="AdminSignup" component={AdminSignupScreen} />
        
        {/* Legacy Auth Screens (for backward compatibility) */}
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Signup" component={SignupScreen} />
        
        {/* Citizen Screens -- Post-Disaster Damage Intelligence redesign */}
        <Stack.Screen name="CitizenDashboard" component={CitizenHomeScreen} />
        <Stack.Screen name="SubmitComplaint" component={ReportDamageScreen} />
        <Stack.Screen name="ComplaintMap" component={IncidentMapScreen} />
        <Stack.Screen name="ComplaintDetail" component={ObservationDetailScreen} />
        <Stack.Screen name="ComplaintFeed" component={IncidentFeedScreen} />
        <Stack.Screen name="CitizenTransparency" component={CitizenTransparencyScreen} />
        <Stack.Screen name="PersonalReports" component={MyObservationsScreen} />
        <Stack.Screen name="CivicChatbot" component={CivicChatbotScreen} />
        <Stack.Screen name="FeedbackScreen" component={FeedbackScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="ObservationDetail" component={ObservationDetailScreen} />
        <Stack.Screen name="DisasterAlerts" component={AlertsScreen} />
        <Stack.Screen name="MultiHazardIntel" component={MultiHazardIntelScreen} />

        {/* Admin Screens -- Post-Disaster Damage Intelligence redesign */}
        <Stack.Screen name="AdminDashboard" component={SituationRoomDashboardScreen} />
        <Stack.Screen name="PriorityQueue" component={PriorityQueueScreen} />
        <Stack.Screen name="CitizenManagement" component={CitizenManagement} />
        <Stack.Screen name="CitizenDetails" component={CitizenDetails} />
        <Stack.Screen name="ComplaintDetails" component={ObservationDetailScreen} />
        <Stack.Screen
          name="AdminComplaintMap"
          component={IncidentMapScreen}
          initialParams={{ destinationRouteName: 'ComplaintDetails' }}
        />
      </Stack.Navigator>
      <LanguageSwitcherFAB />
    </NavigationContainer>
    </TranslationProvider>
    </AccessibilityProvider>
  );
}

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 24,
  },
  splashLogo: {
    width: 140,
    height: 140,
    marginBottom: 20,
  },
  splashText: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1A1A1A',
    letterSpacing: 3,
    marginBottom: 6,
  },
  splashSubtext: {
    fontSize: 12,
    color: '#6B7280',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
});
