import axios from 'axios';
import { clearTokens, getTokens, saveTokens } from '../native/tokenStorage';

const BASE_URL = 'https://api.the8am.in';
const AUTH_PATHS = [
  '/api/v1/iam/request-otp',
  '/api/v1/iam/verify-otp',
  '/api/v1/iam/refresh',
];

const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

let refreshPromise = null;
let onSessionExpired = () => {};

export function setOnSessionExpired(callback) {
  onSessionExpired = callback;
}

function isAuthPath(url = '') {
  return AUTH_PATHS.some((path) => url.includes(path));
}

client.interceptors.request.use(async (config) => {
  if (!isAuthPath(config.url)) {
    const tokens = await getTokens();
    if (tokens?.accessToken) {
      config.headers.Authorization = `Bearer ${tokens.accessToken}`;
    }
  }
  return config;
});

function isClientError(error) {
  const status = error?.response?.status;
  return status >= 400 && status < 500;
}

async function refreshAccessToken() {
  const tokens = await getTokens();
  if (!tokens?.refreshToken) return { signOut: true };
  try {
    const { data } = await axios.post(
      `${BASE_URL}/api/v1/iam/refresh`,
      { refresh_token: tokens.refreshToken },
      { timeout: 15000 }
    );
    if (!data?.access_token) return { keepSession: true };
    await saveTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
    });
    return { accessToken: data.access_token };
  } catch (error) {
    if (isClientError(error)) return { signOut: true };
    return { keepSession: true };
  }
}

function startRefresh() {
  if (!refreshPromise) {
    refreshPromise = refreshAccessToken().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function endSession(error) {
  await clearTokens();
  onSessionExpired();
  return Promise.reject(error);
}

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status !== 401 ||
      !original ||
      isAuthPath(original.url)
    ) {
      return Promise.reject(error);
    }
    if (original._retry) {
      return endSession(error);
    }
    original._retry = true;

    const result = await startRefresh();
    if (result.signOut) return endSession(error);
    if (!result.accessToken) return Promise.reject(error);

    original.headers.Authorization = `Bearer ${result.accessToken}`;
    return client(original);
  }
);

export async function getAccessTokenForStream() {
  const tokens = await getTokens();
  return tokens?.accessToken || null;
}

export async function refreshSessionForStream() {
  let result = { keepSession: true };
  try {
    result = await startRefresh();
  } catch {
    result = { keepSession: true };
  }
  if (result.accessToken) return 'refreshed';
  if (!result.signOut) return 'unavailable';
  try {
    await clearTokens();
  } catch {}
  onSessionExpired();
  return 'signedOut';
}

export default client;
