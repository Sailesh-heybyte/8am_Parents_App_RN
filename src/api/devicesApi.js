import client from './client';

export async function registerDevice({ deviceId, fcmToken }) {
  await client.post('/iam/me/devices', {
    device_id: deviceId,
    fcm_token: fcmToken,
    platform: 'android',
  });
}

export async function unregisterDevice(deviceId) {
  await client.delete(`/iam/me/devices/${encodeURIComponent(deviceId)}`);
}
