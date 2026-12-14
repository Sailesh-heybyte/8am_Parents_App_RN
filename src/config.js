import { MAPBOX_PUBLIC_TOKEN as mapboxPublicToken } from '@env';

export const MAPBOX_PUBLIC_TOKEN = mapboxPublicToken;
export const MAPBOX_STYLE_URL = 'mapbox://styles/mapbox/streets-v12';

// Tracking screen only. true moves a bus along the loaded route. false uses the live GPS stream.
export const TRACKING_DEMO = false;
