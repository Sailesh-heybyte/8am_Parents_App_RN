import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Mapbox from '@rnmapbox/maps';
import Svg, { Path } from 'react-native-svg';
import {
  BellIcon,
  BusIcon,
  CheckCircleIcon,
  ClockIcon,
  UserIcon,
} from 'phosphor-react-native';
import { getChildRoute } from '../../api/childrenApi';
import { connectBusTracking } from '../../api/trackingApi';
import AppMapView from '../../components/AppMapView';
import AppText from '../../components/AppText';
import BackButton from '../../components/BackButton';
import EmptyState from '../../components/EmptyState';
import ErrorState from '../../components/ErrorState';
import { useLanguage } from '../../context/LanguageContext';
import { formatClock } from '../../utils/date';
import { getErrorMessage } from '../../utils/errors';
import { colors, fonts, shadows } from '../../theme';
import LiveBus from './LiveBus';

const HYDERABAD = [78.4867, 17.385];
const GOLD = '#C4A035';
const ROUTE_RETRY_MS = 2000;
const ROUTE_RETRY_MAX_MS = 30000;
const FLAG =
  'M56 42V24C56 23.8448 56.0361 23.6916 56.1056 23.5528C56.175 23.4139 56.2758 23.2931 56.4 23.2C57.4386 22.4211 58.7018 22 60 22C63 22 65 24 67.333 24C68.6663 24 69.6887 23.7333 70.4 23.2C70.5486 23.0886 70.7252 23.0207 70.9102 23.004C71.0952 22.9874 71.2811 23.0225 71.4472 23.1056C71.6133 23.1886 71.753 23.3163 71.8507 23.4743C71.9483 23.6322 72 23.8143 72 24V34C72 34.1552 71.9639 34.3084 71.8944 34.4472C71.825 34.5861 71.7242 34.7069 71.6 34.8C70.5614 35.5789 69.2982 36 68 36C65 36 63 34 60 34C58.5241 34 57.1 34.544 56 35.528';

function StopFlag() {
  return (
    <Svg width={36} height={44} viewBox="53 19 22 26">
      <Path
        d={FLAG}
        stroke={colors.surfaceWhite}
        strokeWidth={4.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Path
        d={FLAG}
        stroke={colors.primaryNavy}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

const isPlaced = (point) => point[0] !== 0 || point[1] !== 0;

function stopFeature(kind, point) {
  return {
    type: 'Feature',
    properties: { kind },
    geometry: { type: 'Point', coordinates: point },
  };
}

const stopStyle = {
  circleRadius: ['case', ['==', ['get', 'kind'], 'child'], 9, 7],
  circleColor: [
    'case',
    ['==', ['get', 'kind'], 'start'],
    colors.mapStopStart,
    ['==', ['get', 'kind'], 'destination'],
    colors.mapStopDestination,
    ['==', ['get', 'kind'], 'child'],
    colors.primaryNavy,
    colors.surfaceWhite,
  ],
  circleStrokeWidth: 2.5,
  circleStrokeColor: [
    'case',
    ['==', ['get', 'kind'], 'stop'],
    colors.primaryNavy,
    colors.surfaceWhite,
  ],
};

function fitToPoints(camera, points) {
  if (!camera || points.length === 0) return;
  const lngs = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  camera.fitBounds(
    [Math.max(...lngs), Math.max(...lats)],
    [Math.min(...lngs), Math.min(...lats)],
    [52, 28, 36, 28],
    800
  );
}

function tripPeriod(direction) {
  const value = (direction || '').toUpperCase();
  if (
    value.includes('PM') ||
    value.includes('DROP') ||
    value.includes('EVENING')
  )
    return 'Evening trip';
  if (
    value.includes('AM') ||
    value.includes('PICK') ||
    value.includes('MORNING')
  )
    return 'Morning trip';
  return '';
}

function updatedLabel(timestamp, now) {
  if (!timestamp) return '';
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 45) return 'Updated just now';
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `Updated ${minutes} min ago`;
  const hours = Math.max(1, Math.round(minutes / 60));
  return `Updated ${hours} hr ago`;
}

function sourceLine(source, at) {
  const clock = formatClock(at);
  if (!clock) return '';
  if (source === 'RFID_TAP') return `RFID verified · ${clock}`;
  if (source === 'DRIVER_CONFIRM') return `Confirmed by driver · ${clock}`;
  return clock;
}

function mergeBoarding(prev, next) {
  if (!next) return prev;
  return {
    boardedAt: next.boardedAt || prev?.boardedAt || null,
    boardSource: next.boardSource || prev?.boardSource || '',
    deboardedAt: next.deboardedAt || prev?.deboardedAt || null,
    deboardSource: next.deboardSource || prev?.deboardSource || '',
  };
}

function boardingCopy(boarding) {
  if (boarding?.deboardedAt) {
    return {
      title: 'Got off the bus',
      meta: sourceLine(boarding.deboardSource, boarding.deboardedAt),
      confirmed: true,
    };
  }
  const meta = sourceLine(boarding?.boardSource, boarding?.boardedAt);
  if (meta) return { title: 'Boarding confirmed', meta, confirmed: true };
  return { title: 'Boarding pending', meta: '', confirmed: false };
}

export default function TrackBus({ navigation, route: navRoute }) {
  const { child } = navRoute.params;
  const isFocused = useIsFocused();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const padding = width < 380 ? 16 : 20;
  const mapHeight = Math.max(200, height - insets.top - insets.bottom - 300);
  const home =
    child.homeLatitude != null
      ? [child.homeLongitude, child.homeLatitude]
      : null;
  const initial = (child.name || '').trim().charAt(0).toUpperCase();

  const cameraRef = useRef(null);
  const liveFixRef = useRef(null);
  const routeDelayRef = useRef(ROUTE_RETRY_MS);
  const routeChildRef = useRef(child.id);

  const [route, setRoute] = useState(null);
  const [routeError, setRouteError] = useState('');
  const [routeEpoch, setRouteEpoch] = useState(0);
  const [liveFix, setLiveFix] = useState(null);
  const [boarding, setBoarding] = useState(null);
  const [status, setStatus] = useState(child.busId ? 'connecting' : 'noBus');
  const [paused, setPaused] = useState(
    () => AppState.currentState === 'background'
  );
  const [now, setNow] = useState(() => Date.now());

  liveFixRef.current = liveFix;

  function retryRoute() {
    setRouteEpoch((epoch) => epoch + 1);
  }

  useEffect(() => {
    let active = true;
    let timer = null;
    if (routeChildRef.current !== child.id) {
      routeChildRef.current = child.id;
      routeDelayRef.current = ROUTE_RETRY_MS;
      setRoute(null);
      setRouteError('');
    }
    async function load() {
      try {
        const loaded = await getChildRoute(child.id);
        if (!active) return;
        routeDelayRef.current = ROUTE_RETRY_MS;
        setRouteError('');
        setRoute(loaded);
        const waypoints = [
          loaded.start,
          ...loaded.stops.map((s) => [s.longitude, s.latitude]),
          loaded.end,
        ].filter(isPlaced);
        if (!liveFixRef.current) fitToPoints(cameraRef.current, waypoints);
      } catch (e) {
        if (!active) return;
        setRouteError(getErrorMessage(e));
        const wait = routeDelayRef.current;
        routeDelayRef.current = Math.min(wait * 2, ROUTE_RETRY_MAX_MS);
        timer = setTimeout(() => {
          if (active) setRouteEpoch((epoch) => epoch + 1);
        }, wait);
      }
    }
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [child.id, routeEpoch]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      setPaused(next === 'background');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!child.busId || paused || !isFocused) return undefined;
    return connectBusTracking(child.busId, {
      onLocation: setLiveFix,
      onStatus: setStatus,
      onBoarding: (next) => setBoarding((prev) => mergeBoarding(prev, next)),
    });
  }, [child.busId, paused, isFocused]);

  useEffect(() => {
    if (!liveFix?.timestamp) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [liveFix?.timestamp]);

  const stopsShape = useMemo(() => {
    if (!route) return null;
    const features = [];
    if (isPlaced(route.start))
      features.push(stopFeature('start', route.start));
    route.stops.forEach((stop) => {
      const point = [stop.longitude, stop.latitude];
      if (isPlaced(point))
        features.push(
          stopFeature(stop.id === child.stopId ? 'child' : 'stop', point)
        );
    });
    if (isPlaced(route.end))
      features.push(stopFeature('destination', route.end));
    return features.length ? { type: 'FeatureCollection', features } : null;
  }, [route, child.stopId]);

  const stopIndex = route
    ? route.stops.findIndex((stop) => stop.id === child.stopId)
    : -1;
  const childStop = stopIndex >= 0 ? route.stops[stopIndex] : null;
  const stopPoint = childStop
    ? [childStop.longitude, childStop.latitude]
    : null;
  const routeLine = [route?.routeName, tripPeriod(route?.direction)]
    .filter(Boolean)
    .join(' · ');
  const etaMinutes = Number.isFinite(liveFix?.etaMinutes)
    ? Math.max(0, Math.round(liveFix.etaMinutes))
    : null;
  const onBus = Boolean(boarding?.boardedAt) && !boarding?.deboardedAt;
  const boardingView = boardingCopy(boarding);
  const freshLabel = updatedLabel(liveFix?.timestamp, now);

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: insets.top + 6,
          paddingBottom: Math.max(insets.bottom, 12),
          paddingHorizontal: padding,
        },
      ]}
    >
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Pressable
          onPress={() => navigation.navigate('Announcements')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('announcements')}
        >
          <BellIcon size={22} color={colors.textPrimary} />
        </Pressable>
      </View>

      <View style={styles.childRow}>
        <View style={styles.avatar}>
          <UserIcon size={26} color={GOLD} />
        </View>
        <View style={styles.childBody}>
          <AppText numberOfLines={1} style={styles.childName}>
            {child.name}
          </AppText>
          <StatusLine status={status} onBus={onBus} />
          <AppText numberOfLines={1} style={styles.routeMeta}>
            {routeLine}
          </AppText>
        </View>
        {status === 'live' ? (
          <View style={styles.liveRow}>
            <View style={styles.liveDot} />
            <AppText style={styles.liveLabel}>{t('live')}</AppText>
          </View>
        ) : null}
      </View>

      {routeError && !route ? (
        <ErrorState
          title={t('trackingFailedTitle')}
          message={routeError}
          onRetry={retryRoute}
        />
      ) : status === 'noTrip' ? (
        <EmptyState
          icon={<BusIcon size={40} color={colors.primaryNavy} />}
          iconBg={colors.busYellowLight}
          title={t('trackingNoActiveTripTitle')}
          message={t('trackingNotRunningDesc', { childName: child.name })}
          style={styles.empty}
        />
      ) : (
        <>
          <View
            collapsable={false}
            style={[styles.mapCard, { height: mapHeight }]}
          >
            <AppMapView
              style={styles.mapFill}
              scrollEnabled={!liveFix}
              rotateEnabled={false}
              pitchEnabled={false}
            >
              <Mapbox.Camera
                ref={cameraRef}
                defaultSettings={{
                  centerCoordinate: home || HYDERABAD,
                  zoomLevel: 14.5,
                }}
              />
              {stopsShape ? (
                <Mapbox.ShapeSource id="stops" shape={stopsShape}>
                  <Mapbox.CircleLayer id="stopDots" style={stopStyle} />
                </Mapbox.ShapeSource>
              ) : null}
              {liveFix ? (
                <LiveBus
                  stopsShape={stopsShape}
                  fix={liveFix}
                  cameraRef={cameraRef}
                  initial={initial}
                />
              ) : null}
              {stopPoint && isPlaced(stopPoint) ? (
                <Mapbox.MarkerView
                  coordinate={stopPoint}
                  allowOverlap
                  anchor={{ x: 0.14, y: 0.88 }}
                >
                  <StopFlag />
                </Mapbox.MarkerView>
              ) : null}
            </AppMapView>
            {freshLabel ? (
              <View style={styles.updatedPill} pointerEvents="none">
                <AppText style={styles.updatedText}>{freshLabel}</AppText>
              </View>
            ) : null}
          </View>

          <View style={styles.stats}>
            <View style={styles.stat}>
              <AppText style={styles.statLabel}>Estimated arrival</AppText>
              <AppText style={styles.etaValue}>
                {etaMinutes == null
                  ? '—'
                  : t('etaMins', { minutes: etaMinutes })}
              </AppText>
            </View>
            <View style={styles.stat}>
              <AppText style={styles.statLabel}>Your stop</AppText>
              <AppText numberOfLines={1} style={styles.stopName}>
                {childStop?.name || child.stopName || '—'}
              </AppText>
              {stopIndex >= 0 ? (
                <AppText style={styles.stopMeta}>
                  {`Stop ${stopIndex + 1} of ${route.stops.length}`}
                </AppText>
              ) : null}
            </View>
          </View>

          <View style={styles.boarding}>
            {boardingView.confirmed ? (
              <CheckCircleIcon
                weight="fill"
                size={22}
                color={colors.liveGreen}
              />
            ) : (
              <ClockIcon size={22} color={colors.textSecondary} />
            )}
            <View style={styles.boardingBody}>
              <AppText style={styles.boardingTitle}>
                {boardingView.title}
              </AppText>
              {boardingView.meta ? (
                <AppText style={styles.boardingMeta}>
                  {boardingView.meta}
                </AppText>
              ) : null}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

function StatusLine({ status, onBus }) {
  const { t } = useLanguage();
  if (onBus) return <AppText style={styles.onBus}>Currently on bus</AppText>;
  const messages = {
    connecting: t('trackingConnecting'),
    reconnecting: t('trackingReconnecting'),
    ended: t('trackingTripEndedTitle'),
    noBus: t('trackingNoBusTitle'),
    noAccess: t('trackingNoAccessTitle'),
    signedOut: t('trackingSignInAgain'),
  };
  const text = messages[status];
  if (!text) return null;
  const isError = status === 'noAccess' || status === 'signedOut';
  return (
    <AppText
      numberOfLines={1}
      style={[styles.statusFallback, isError && styles.routeError]}
    >
      {text}
    </AppText>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.busYellowLight,
  },
  childBody: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  childName: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.textPrimary,
  },
  onBus: {
    marginTop: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.liveGreen,
  },
  statusFallback: {
    marginTop: 1,
    fontSize: 14,
    color: colors.textSecondary,
  },
  routeMeta: {
    marginTop: 1,
    fontSize: 13,
    color: colors.textSecondary,
  },
  routeError: {
    color: colors.errorRed,
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.liveGreen,
  },
  liveLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 0.6,
    color: colors.liveGreen,
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
  },
  mapCard: {
    marginTop: 16,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.grayChip,
  },
  mapFill: {
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
  },
  updatedPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.surfaceWhite,
    ...shadows.card,
  },
  updatedText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  stats: {
    flexDirection: 'row',
    marginTop: 18,
    gap: 16,
  },
  stat: {
    flex: 1,
  },
  statLabel: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  etaValue: {
    marginTop: 2,
    fontFamily: fonts.bold,
    fontSize: 28,
    color: GOLD,
  },
  stopName: {
    marginTop: 2,
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.textPrimary,
  },
  stopMeta: {
    marginTop: 2,
    fontSize: 13,
    color: colors.textSecondary,
  },
  boarding: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  boardingBody: {
    flex: 1,
  },
  boardingTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textPrimary,
  },
  boardingMeta: {
    marginTop: 2,
    fontSize: 13,
    color: colors.textSecondary,
  },
});
