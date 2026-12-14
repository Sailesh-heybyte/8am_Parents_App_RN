import { createRoute } from './routeGeometry';

const STEP_MS = 3000;
const STEP_METRES = 100;

// Walks the loaded road and emits the same fix shape as live tracking.
// Used only when TRACKING_DEMO is true in config.js.
export function startRouteDemo(path, stopPoint, onFix) {
  const route = createRoute(path);
  if (!route.isUsable) return () => {};

  const hit = stopPoint ? route.project(stopPoint) : null;
  const stopDistance = hit ? hit.distance : route.length;
  const metresPerSecond = STEP_METRES / (STEP_MS / 1000);
  let distance = 0;
  let timer = null;

  function emit() {
    const remaining = Math.max(0, stopDistance - distance);
    onFix({
      point: route.pointAt(distance),
      timestamp: Date.now(),
      etaMinutes: remaining / metresPerSecond / 60,
    });
  }

  emit();
  timer = setInterval(() => {
    distance = Math.min(route.length, distance + STEP_METRES);
    emit();
    if (distance >= route.length) {
      clearInterval(timer);
      timer = null;
    }
  }, STEP_MS);

  return () => {
    if (timer != null) clearInterval(timer);
  };
}
