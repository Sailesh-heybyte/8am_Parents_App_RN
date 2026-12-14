import { bearingBetween, metresBetween } from './routeGeometry';

export const TripStatus = {
  waitingForFix: 'waitingForFix',
  live: 'live',
  completed: 'completed',
};

const JITTER_M = 3;
const END_M = 30;
const STOP_PASSED_M = 15;
const BEHIND_M = 30;
const MAX_BUS_SPEED = 40;
const SNAP_AFTER_GAP_MS = 20000;
const HEADING_TAU = 0.3;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function headingDelta(from, to) {
  const d = (((to - from) % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

export function createTripTracking(
  route,
  stops = [],
  { offRouteMetres = 100 } = {}
) {
  const now = () =>
    global.performance?.now ? global.performance.now() : Date.now();
  const listeners = new Set();

  let status = TripStatus.waitingForFix;
  let passedStops = 0;

  let progress = 0;
  let target = 0;
  let animFrom = 0;
  let animStart = 0;
  let animDuration = 0;
  let heading = 0;
  let targetHeading = 0;
  let lastTick = null;
  let raw = null;
  let offRoute = false;
  let snapNext = false;
  let lastFixTimestamp = null;
  let lastFixAt = null;
  let lastSnappedAt = null;
  let gapSeconds = 5;
  let gapRecentMax = 6.5;
  let speed = null;

  const stopDistances = (() => {
    if (!route.isUsable) return [];
    const out = [];
    let from = 0;
    for (const s of stops) {
      if (!s.latitude && !s.longitude) {
        out.push(from);
        continue;
      }
      const p = route.project([s.longitude, s.latitude], { from });
      from = p ? p.distance : from;
      out.push(from);
    }
    return out;
  })();

  const notify = () => listeners.forEach((l) => l());
  const followsRoute = () => route.isUsable;
  const setStatus = (s) => {
    if (status !== TripStatus.completed && status !== s) {
      status = s;
    }
  };

  function afterProgressChanged() {
    let passed = 0;
    while (
      passed < stopDistances.length &&
      stopDistances[passed] <= progress + STOP_PASSED_M
    )
      passed++;
    passedStops = passed;
    if (progress >= route.length - END_M) setStatus(TripStatus.completed);
  }

  const api = {
    get progress() {
      return progress;
    },
    get heading() {
      return heading;
    },
    get status() {
      return status;
    },
    get passedStops() {
      return passedStops;
    },
    get stopDistances() {
      return stopDistances;
    },
    get hasFix() {
      return lastFixAt != null;
    },
    get position() {
      if (lastFixAt == null) return null;
      if (!followsRoute() || offRoute) return raw;
      return route.pointAt(progress);
    },
    get fraction() {
      return lastFixAt != null && route.length > 0
        ? clamp(progress / route.length, 0, 1)
        : 0;
    },

    isAnimating() {
      if (lastFixAt == null || status === TripStatus.completed) return false;
      return (
        progress < target ||
        Math.abs(headingDelta(heading, targetHeading)) > 0.5
      );
    },

    resync() {
      snapNext = true;
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    onFix(fix) {
      if (status === TripStatus.completed) return false;
      const [lng, lat] = fix.point || [];
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
      )
        return false;
      if (lat === 0 && lng === 0) return false;
      const samePoint = raw && raw[0] === lng && raw[1] === lat;
      if (
        samePoint &&
        lastFixTimestamp != null &&
        fix.timestamp <= lastFixTimestamp
      )
        return false;

      const t = now();
      const sinceLast = lastFixAt == null ? null : t - lastFixAt;
      if (lastFixTimestamp == null || fix.timestamp > lastFixTimestamp)
        lastFixTimestamp = fix.timestamp;
      lastFixAt = t;
      if (sinceLast != null && sinceLast < SNAP_AFTER_GAP_MS) {
        const s = sinceLast / 1000;
        gapSeconds = clamp(gapSeconds * 0.7 + s * 0.3, 1, 15);
        gapRecentMax = Math.min(
          15,
          Math.max(s, gapRecentMax * 0.97 + gapSeconds * 0.03)
        );
      }

      const previousRaw = raw;
      const point = [lng, lat];
      raw = point;

      if (!route.isUsable) {
        if (previousRaw && metresBetween(previousRaw, point) > 5)
          targetHeading = bearingBetween(previousRaw, point);
        setStatus(TripStatus.live);
        notify();
        return true;
      }

      const sinceSnap = lastSnappedAt == null ? null : t - lastSnappedAt;
      const first = sinceSnap == null;
      const returning = offRoute;
      const snap =
        first || snapNext || returning || sinceSnap >= SNAP_AFTER_GAP_MS;
      const dtSnap = first ? 0 : sinceSnap / 1000;
      const expected = first ? null : target + 0.5 * (speed ?? 0) * dtSnap;
      const wide = first || snapNext || returning;
      let proj = route.project(point, {
        from: wide ? null : target,
        ahead: wide ? Infinity : Math.max(500, MAX_BUS_SPEED * dtSnap),
        behind: wide ? Infinity : BEHIND_M,
        expected,
      });

      if (!wide && (!proj || proj.offset > offRouteMetres)) {
        const wider = route.project(point, {
          from: target,
          ahead: Infinity,
          behind: BEHIND_M,
          expected,
        });
        if (wider && (!proj || wider.offset < proj.offset)) proj = wider;
      }

      if (!proj || proj.offset > offRouteMetres) {
        offRoute = true;
        target = progress;
        animDuration = 0;
        if (previousRaw && metresBetween(previousRaw, point) > 5) {
          targetHeading = bearingBetween(previousRaw, point);
          heading = targetHeading;
        }
        setStatus(TripStatus.live);
        notify();
        return true;
      }

      offRoute = false;
      snapNext = false;
      lastSnappedAt = t;
      setStatus(TripStatus.live);

      const next = proj.distance;
      if (!first && dtSnap > 0) {
        const v = clamp((next - target) / dtSnap, 0, MAX_BUS_SPEED);
        speed = speed == null ? v : speed * 0.6 + v * 0.4;
      }
      if (snap) {
        target = first || returning ? next : Math.max(next, target);
        progress = target;
        animFrom = progress;
        animDuration = 0;
        targetHeading = route.bearingAt(progress);
        if (first || returning) heading = targetHeading;
        lastTick = null;
        afterProgressChanged();
        notify();
      } else if (next > target + JITTER_M) {
        target = next;
        animFrom = progress;
        animStart = t;
        animDuration = Math.max(gapSeconds * 1.15, gapRecentMax * 1.1) * 1000;
      }
      return true;
    },

    tick() {
      if (lastFixAt == null) return;
      const t = now();
      const dt = lastTick == null ? 0 : (t - lastTick) / 1000;
      lastTick = t;
      let changed = false;

      if (followsRoute() && progress < target) {
        const k =
          animDuration <= 0 ? 1 : clamp((t - animStart) / animDuration, 0, 1);
        progress = animFrom + (target - animFrom) * k;
        targetHeading = route.bearingAt(progress);
        afterProgressChanged();
        changed = true;
      }

      const delta = headingDelta(heading, targetHeading);
      if (Math.abs(delta) > 0.5) {
        const k = dt <= 0 ? 0 : 1 - Math.exp(-dt / HEADING_TAU);
        heading = (heading + delta * k + 360) % 360;
        changed = true;
      } else if (delta !== 0) {
        heading = targetHeading;
        changed = true;
      }
      if (changed) notify();
    },
  };
  return api;
}
