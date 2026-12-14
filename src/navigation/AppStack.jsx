import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import HomeScreen from '../screens/HomeScreen';
import ChildDetailsScreen from '../screens/ChildDetailsScreen';
import TripHistoryScreen from '../screens/TripHistoryScreen';
import TripDetailScreen from '../screens/TripDetailScreen';
import AnnouncementsScreen from '../screens/AnnouncementsScreen';
import ComplaintsScreen from '../screens/ComplaintsScreen';
import AlertSettingsScreen from '../screens/AlertSettingsScreen';
import TrackBus from '../screens/TrackBusScreen';
import HomeLocation from '../screens/HomeLocationScreen';

const Stack = createNativeStackNavigator();

export default function AppStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="ChildDetails" component={ChildDetailsScreen} />
      <Stack.Screen name="TripHistory" component={TripHistoryScreen} />
      <Stack.Screen name="TripDetail" component={TripDetailScreen} />
      <Stack.Screen name="Announcements" component={AnnouncementsScreen} />
      <Stack.Screen name="Complaints" component={ComplaintsScreen} />
      <Stack.Screen name="AlertSettings" component={AlertSettingsScreen} />
      <Stack.Screen name="TrackBus" component={TrackBus} />
      <Stack.Screen name="HomeLocation" component={HomeLocation} />
    </Stack.Navigator>
  );
}
