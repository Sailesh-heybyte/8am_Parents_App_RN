import React, { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Mapbox from '@rnmapbox/maps';
import { MAPBOX_PUBLIC_TOKEN } from './config';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { SnackbarProvider } from './context/SnackbarContext';
import AppNavigator from './navigation/AppNavigator';
import { colors } from './theme';
import { prepareNotifications } from './native/notifications';

Mapbox.setAccessToken(MAPBOX_PUBLIC_TOKEN);

export default function App() {
  useEffect(() => {
    prepareNotifications();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <LanguageProvider>
        <AuthProvider>
          <SnackbarProvider>
            <AppNavigator />
          </SnackbarProvider>
        </AuthProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
