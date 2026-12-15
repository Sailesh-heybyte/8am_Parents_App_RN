import { openSse } from '../utils/sse';
import client, {
  getAccessTokenForStream,
  refreshSessionForStream,
} from './client';

const IDLE_MS = 45000;
const MAX_WAIT_MS = 30000;
const NO_TRIP_MS = 30000;
const NESTED = [
  'data',
  'location',
  'payload',
  'bus_location',
  'signal',
  'position',
  'coords',
  'coordinate',
];

function readNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function readText(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function isRecord(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

function findFixBody(body, depth = 0) {
  if (!isRecord(body) || depth > 4) return null;
  const lat = body.latitude ?? body.lat;
  const lng = body.longitude ?? body.lng ?? body.lon;
  if (lat != null && lat !== '' && lng != null && lng !== '') return body;
  for (let i = 0; i < NESTED.length; i += 1) {
    const found = findFixBody(body[NESTED[i]], depth + 1);
    if (found) return found;
  }
  return null;
}

function readTimestamp(source) {
  if (!isRecord(source)) return null;
  const raw =
    source.timestamp ??
    source.updated_at ??
    source.recorded_at ??
    source.time ??
    source.fix_time;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const asNumber = Number(raw);
  if (
    Number.isFinite(asNumber) &&
    asNumber > 0 &&
    !raw.includes('-') &&
    !raw.includes(':')
  ) {
    return asNumber < 1e12 ? asNumber * 1000 : asNumber;
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseLocation(data) {
  const body = JSON.parse(data);
  const loc = findFixBody(body);
  if (!loc) return null;
  const lat = readNumber(loc.latitude ?? loc.lat);
  const lng = readNumber(loc.longitude ?? loc.lng ?? loc.lon);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    return null;
  if (lat === 0 && lng === 0) return null;
  return {
    point: [lng, lat],
    timestamp: readTimestamp(loc) ?? readTimestamp(body) ?? Date.now(),
  };
}

function boardingFrom(loc) {
  const boardedAt = readText(loc.boarded_at) || readText(loc.boardedAt);
  const boardSource = readText(loc.board_source) || readText(loc.boardSource);
  const deboardedAt = readText(loc.deboarded_at) || readText(loc.deboardedAt);
  const deboardSource =
    readText(loc.deboard_source) || readText(loc.deboardSource);
  if (!boardedAt && !boardSource && !deboardedAt && !deboardSource) return null;
  return { boardedAt, boardSource, deboardedAt, deboardSource };
}

function parseBoarding(data) {
  const body = JSON.parse(data);
  if (!isRecord(body)) return null;
  const own = boardingFrom(body);
  if (own) return own;
  for (let i = 0; i < 5; i += 1) {
    const value = body[NESTED[i]];
    if (!isRecord(value)) continue;
    const nested = boardingFrom(value);
    if (nested) return nested;
  }
  return null;
}

function samePlace(a, b) {
  return a != null && a[0] === b[0] && a[1] === b[1];
}

export function connectBusTracking(
  busId,
  { onLocation, onStatus, onBoarding }
) {
  const url = `${
    client.defaults.baseURL
  }/api/v1/tracking/buses/${encodeURIComponent(busId)}/events`;
  let closeStream = null;
  let idleTimer = null;
  let retryTimer = null;
  let attempt = 0;
  let refreshed = false;
  let stopped = false;
  let waitingForTrip = false;
  let sawLocation = false;
  let lastTimestamp = null;
  let lastPoint = null;

  function stop() {
    stopped = true;
    clearTimeout(idleTimer);
    clearTimeout(retryTimer);
    closeStream?.();
    closeStream = null;
  }

  function retry() {
    clearTimeout(idleTimer);
    closeStream?.();
    closeStream = null;
    if (stopped) return;
    if (!waitingForTrip) onStatus('reconnecting');
    const wait = Math.min(2000 * 2 ** attempt, MAX_WAIT_MS);
    attempt += 1;
    retryTimer = setTimeout(connect, wait);
  }

  function armIdleTimer() {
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
      if (!refreshed) {
        const outcome = await refreshSessionForStream();
        if (outcome === 'refreshed') {
          refreshed = true;
          connect();
          return;
        }
        if (outcome === 'unavailable') {
          retry();
          return;
        }
      }
      stop();
      onStatus('signedOut');
      return;
    }
    retry();
  }

  function takeFix(data) {
    let fix = null;
    try {
      fix = parseLocation(data);
    } catch {
      return;
    }
    if (!fix) return;
    if (
      samePlace(lastPoint, fix.point) &&
      lastTimestamp != null &&
      fix.timestamp <= lastTimestamp
    )
      return;
    if (lastTimestamp == null || fix.timestamp > lastTimestamp)
      lastTimestamp = fix.timestamp;
    lastPoint = fix.point;
    sawLocation = true;
    waitingForTrip = false;
    onStatus('live');
    onLocation(fix);
  }

  function takeBoarding(data) {
    try {
      const boarding = parseBoarding(data);
      if (boarding) onBoarding?.(boarding);
    } catch {}
  }

  async function connect() {
    if (stopped) return;
    if (!waitingForTrip) {
      onStatus(sawLocation || attempt > 0 ? 'reconnecting' : 'connecting');
    }
    const token = await getAccessTokenForStream();
    if (stopped) return;
    closeStream = openSse(url, {
      headers: { Authorization: `Bearer ${token}` },
      onOpen() {
        attempt = 0;
        refreshed = false;
      },
      onActivity: armIdleTimer,
      onEvent({ event, data }) {
        takeBoarding(data);
        if (event === 'no_active_trip') {
          clearTimeout(idleTimer);
          clearTimeout(retryTimer);
          closeStream?.();
          closeStream = null;
          waitingForTrip = true;
          onStatus(sawLocation ? 'ended' : 'noTrip');
          retryTimer = setTimeout(connect, NO_TRIP_MS);
          return;
        }
        if (event === 'location') takeFix(data);
      },
      onClose: handleClose,
    });
    armIdleTimer();
  }

  connect();
  return stop;
}
