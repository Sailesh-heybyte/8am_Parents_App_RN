import notifee, { AndroidImportance, AuthorizationStatus, TriggerType } from '@notifee/react-native';
import { PermissionsAndroid, Platform } from 'react-native';
import { colors } from '../theme';

// Channel ids match the Flutter app and the backend.
const CHANNELS = [
  {
    id: 'default_8am',
    name: '8AM Notifications',
    description: 'School notifications from 8AM app',
  },
  {
    id: 'trip_started_8am',
    name: 'Trip started',
    description: 'When the bus starts its trip',
    sound: 'trip_started_8am',
  },
  {
    id: 'bus_approaching_8am',
    name: 'Bus approaching',
    description: 'When the bus is about 10 minutes from your stop',
    sound: 'bus_approaching_8am',
  },
  {
    id: 'rfid_tap_8am',
    name: 'Card tap',
    description: 'When your child taps their card getting on or off the bus',
    sound: 'rfid_tap_8am',
  },
];

export async function setupNotificationChannels() {
  await Promise.all([
    ...CHANNELS.map(channel =>
      notifee.createChannel({
        id: channel.id,
        name: channel.name,
        description: channel.description,
        importance: AndroidImportance.HIGH,
        vibration: true,
        badge: true,
        ...(channel.sound ? { sound: channel.sound } : null),
      }),
    ),
    // Clears alarms queued by the removed morning-trip demo.
    ...['demo-am-1', 'demo-am-2', 'demo-am-3', 'demo-am-4'].map(id => notifee.cancelNotification(id)),
  ]);
}

const POST_NOTIFICATIONS = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;

function isAllowed(status) {
  return status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL;
}

export async function hasNotificationPermission() {
  const settings = await notifee.getNotificationSettings();
  return isAllowed(settings.authorizationStatus);
}

export async function askNotificationPermission() {
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    const result = await PermissionsAndroid.request(POST_NOTIFICATIONS);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }
  const settings = await notifee.requestPermission();
  return isAllowed(settings.authorizationStatus);
}

// 'granted' shows the success snackbar. 'blocked' means Android or iOS will not
// show the allow dialog again, so the parent has to turn it on in Settings.
export async function requestNotificationPermission() {
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    const result = await PermissionsAndroid.request(POST_NOTIFICATIONS);
    if (result === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'blocked';
    return 'denied';
  }

  const before = await notifee.getNotificationSettings();
  if (Platform.OS === 'android') {
    return isAllowed(before.authorizationStatus) ? 'granted' : 'blocked';
  }
  if (before.authorizationStatus === AuthorizationStatus.DENIED) return 'blocked';

  const settings = await notifee.requestPermission();
  return isAllowed(settings.authorizationStatus) ? 'granted' : 'denied';
}

let startupPermissionRequest;

// Creates the channels, then asks once. Later callers share this so Home does
// not decide the banner while the system dialog is still open.
export function prepareNotifications() {
  if (!startupPermissionRequest) {
    startupPermissionRequest = setupNotificationChannels()
      .then(() => askNotificationPermission())
      .catch(() => false);
  }
  return startupPermissionRequest;
}

const LOGO = require('../assets/images/logo.png');

// Same look as the Flutter app: white 8AM icon in the status bar, logo on the right.
function buildNotification({ id, channelId = 'default_8am', title, body, data = {} }) {
  return {
    id,
    title,
    body,
    data,
    android: {
      channelId,
      smallIcon: 'ic_notification',
      largeIcon: LOGO,
      color: colors.infoBlueDark,
      pressAction: { id: 'default' },
      importance: AndroidImportance.HIGH,
    },
  };
}

// Firebase pushes will use this same function later (foreground display).
export async function showNotification(notification) {
  await notifee.displayNotification(buildNotification(notification));
}

// Shown by Android at the given time, even if the app is closed or the phone is locked.
export async function scheduleNotification(notification, atMs) {
  await notifee.createTriggerNotification(buildNotification(notification), {
    type: TriggerType.TIMESTAMP,
    timestamp: atMs,
  });
}
