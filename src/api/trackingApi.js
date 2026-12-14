import { openSse } from '../utils/sse';
import client, { getAccessTokenForStream, refreshSessionForStream } from './client';

const IDLE_MS = 45000;
const MAX_WAIT_MS = 30000;

function readNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function locationMap(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const nested = ['data', 'location', 'payload', 'bus_location', 'signal'];
  for (let i = 0; i < nested.length; i += 1) {
    const value = body[nested[i]];
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  }
  if ('latitude' in body && 'longitude' in body) return body;
  return null;
}

function parseLocation(data) {
  const loc = locationMap(JSON.parse(data));
  if (!loc) return null;
  const lat = readNumber(loc.latitude ?? loc.lat);
  const lng = readNumber(loc.longitude ?? loc.lng);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  const rawTime = loc.timestamp;
  const parsed = typeof rawTime === 'number' ? rawTime : Date.parse(rawTime);
  return { point: [lng, lat], timestamp: parsed || Date.now() };
}

function readText(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function parseBoarding(data) {
  const body = JSON.parse(data);
  const sources = [];
  const nested = locationMap(body);
  if (nested) sources.push(nested);
  if (body && typeof body === 'object' && !Array.isArray(body)) sources.push(body);
  for (let i = 0; i < sources.length; i += 1) {
    const loc = sources[i];
    const boardedAt = readText(loc.boarded_at) || readText(loc.boardedAt);
    const boardSource = readText(loc.board_source) || readText(loc.boardSource);
    const deboardedAt = readText(loc.deboarded_at) || readText(loc.deboardedAt);
    const deboardSource = readText(loc.deboard_source) || readText(loc.deboardSource);
    if (boardedAt || boardSource || deboardedAt || deboardSource) {
      return { boardedAt, boardSource, deboardedAt, deboardSource };
    }
  }
  return null;
}

export function connectBusTracking(busId, { onLocation, onStatus, onBoarding }) {
  const url = `${client.defaults.baseURL}/api/v1/tracking/buses/${encodeURIComponent(busId)}/events`;
  let closeStream = null;
  let idleTimer = null;
  let retryTimer = null;
  let attempt = 0;
  let refreshed = false;
  let stopped = false;
  let sawLocation = false;
  let lastTimestamp = null;

  function stop() {
    stopped = true;
    clearTimeout(idleTimer);
    clearTimeout(retryTimer);
    closeStream?.();
  }

  function retry() {
    clearTimeout(idleTimer);
    closeStream?.();
    closeStream = null;
    if (stopped) return;
    onStatus('reconnecting');
    const wait = Math.min(2000 * 2 ** attempt, MAX_WAIT_MS);
    attempt += 1;
    retryTimer = setTimeout(connect, wait);
  }

  function resetIdleTimer() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(retry, IDLE_MS);
  }

  async function handleClose(status) {
    if (stopped) return;
    if (status === 403) {
      stop();
      onStatus('noAccess');
      return;
    }
    if (status === 401) {
      if (!refreshed && (await refreshSessionForStream())) {
        refreshed = true;
        connect();
        return;
      }
      stop();
      onStatus('signedOut');
      return;
    }
    retry();
  }

  async function connect() {
    if (stopped) return;
    onStatus(attempt === 0 ? 'connecting' : 'reconnecting');
    const token = await getAccessTokenForStream();
    if (stopped) return;
    closeStream = openSse(url, {
      headers: { Authorization: `Bearer ${token}` },
      onOpen() {
        attempt = 0;
        refreshed = false;
      },
      onActivity: resetIdleTimer,
      onEvent({ event, data }) {
        let boarding = null;
        try {
          boarding = parseBoarding(data);
        } catch {
          boarding = null;
        }
        if (boarding) onBoarding?.(boarding);
        if (event === 'no_active_trip') {
          stop();
          onStatus(sawLocation ? 'ended' : 'noTrip');
          return;
        }
        if (event !== 'location') return;
        let fix = null;
        try {
          fix = parseLocation(data);
        } catch {
          fix = null;
        }
        if (!fix || (lastTimestamp != null && fix.timestamp < lastTimestamp)) return;
        lastTimestamp = fix.timestamp;
        sawLocation = true;
        onStatus('live');
        onLocation(fix);
      },
      onClose: handleClose,
    });
    resetIdleTimer();
  }

  connect();
  return stop;
}
