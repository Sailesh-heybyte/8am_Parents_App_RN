import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import Mapbox from '@rnmapbox/maps';
import { createRoute } from '../../utils/routeGeometry';
import { createTripTracking } from '../../utils/tripTrackingController';
import { colors } from '../../theme';

const busImage = require('../../assets/images/bus.png');

const FOLLOW_ZOOM = 15.5;
const PULSE_MS = 1200;

const round = { lineCap: 'round', lineJoin: 'round' };
const casingStyle = {
  ...round,
  lineColor: colors.surfaceWhite,
  lineWidth: 8.5,
};
const doneStyle = {
  ...round,
  lineColor: colors.mapRoutePassed,
  lineWidth: 5.5,
};
const aheadStyle = (fraction) => ({
  ...round,
  lineColor: colors.mapRoute,
  lineWidth: 5.5,
  lineTrimOffset: [0, fraction],
});

const busStyle = (initial) => ({
  iconImage: 'bus',
  iconRotate: ['get', 'heading'],
  iconRotationAlignment: 'map',
  iconAllowOverlap: true,
  iconIgnorePlacement: true,
  ...(initial
    ? {
        textField: initial,
        textSize: 12,
        textColor: colors.surfaceWhite,
        textOffset: [0, -3.85],
        textRotationAlignment: 'viewport',
        textAllowOverlap: true,
        textIgnorePlacement: true,
      }
    : {}),
});

const ringTransition = { duration: PULSE_MS, delay: 0 };
const ringStyle = (expanded, shown) => ({
  visibility: shown ? 'visible' : 'none',
  circleColor: colors.busYellow,
  circleStrokeColor: colors.busYellow,
  circleStrokeWidth: 1.5,
  circleRadius: expanded ? 38 : 18,
  circleOpacity: expanded ? 0 : 0.35,
  circleStrokeOpacity: expanded ? 0.15 : 0.8,
  circleRadiusTransition: ringTransition,
  circleOpacityTransition: ringTransition,
  circleStrokeOpacityTransition: ringTransition,
});

const stopStyle = {
  circleRadius: ['case', ['==', ['get', 'kind'], 'child'], 9, 7],
  circleColor: [
    'case',
    ['get', 'passed'],
    colors.mapRoutePassed,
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
    ['all', ['==', ['get', 'kind'], 'stop'], ['!', ['get', 'passed']]],
    colors.primaryNavy,
    colors.surfaceWhite,
  ],
};

const badgeStyle = {
  circleRadius: 11,
  circleColor: colors.primaryNavy,
  circleStrokeWidth: 2,
  circleStrokeColor: colors.surfaceWhite,
  circleTranslate: [0, -46],
  circleTranslateAnchor: 'viewport',
};
const pointShape = (coordinates, heading) => ({
  type: 'Feature',
  properties: { heading },
  geometry: { type: 'Point', coordinates },
});

export default function LiveBus({
  roadPath,
  stops,
  stopsShape,
  fix,
  cameraRef,
  initial,
  onPassedStops,
}) {
  const route = useMemo(() => createRoute(roadPath), [roadPath]);
  const trip = useMemo(() => createTripTracking(route, stops), [route, stops]);

  const [marker, setMarker] = useState(null);
  const [ringsOut, setRingsOut] = useState(false);
  const [finished, setFinished] = useState(false);

  const busRef = useRef(null);
  const markerRef = useRef(null);
  const committedRef = useRef(null);
  const aheadRef = useRef(null);
  const fractionRef = useRef(0);
  const frameRef = useRef(0);
  const passedRef = useRef(0);
  const touchingRef = useRef(false);
  const zoomRef = useRef(FOLLOW_ZOOM);
  const drawRef = useRef(() => {});
  const startFramesRef = useRef(() => {});

  function draw() {
    const position = trip.position;
    if (!position) return;
    const next = {
      position: [position[0], position[1]],
      heading: trip.heading,
    };
    const prev = markerRef.current;
    markerRef.current = next;
    const anchor = committedRef.current;
    const jumped =
      !anchor ||
      Math.abs(anchor.position[0] - next.position[0]) > 0.00015 ||
      Math.abs(anchor.position[1] - next.position[1]) > 0.00015;
    if (jumped) {
      committedRef.current = next;
      setMarker(next);
    }
    if (prev)
      busRef.current?.setNativeProps({
        shape: pointShape(next.position, next.heading),
      });
    fractionRef.current = trip.fraction;
    aheadRef.current?.setNativeProps({
      style: aheadStyle(fractionRef.current),
    });

    if (trip.passedStops !== passedRef.current) {
      passedRef.current = trip.passedStops;
      onPassedStops(trip.passedStops);
    }
    if (trip.status === 'completed') setFinished(true);

    if (!touchingRef.current) {
      cameraRef.current?.setCamera({
        centerCoordinate: position,
        heading: trip.heading,
        zoomLevel: zoomRef.current,
        pitch: 0,
        animationDuration: 0,
      });
    }
  }
  drawRef.current = draw;

  function startFrames() {
    if (frameRef.current) return;
    const step = () => {
      frameRef.current = 0;
      trip.tick();
      if (trip.isAnimating()) frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);
  }
  startFramesRef.current = startFrames;

  useEffect(() => {
    const unsubscribe = trip.subscribe(() => drawRef.current());
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') trip.resync();
    });
    return () => {
      unsubscribe();
      appState.remove();
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    };
  }, [trip]);

  useEffect(() => {
    if (fix && trip.onFix(fix)) startFramesRef.current();
  }, [fix, trip]);

  useEffect(() => {
    if (!marker || finished) return undefined;
    const timer = setInterval(() => setRingsOut((out) => !out), PULSE_MS);
    return () => clearInterval(timer);
  }, [marker, finished]);

  function handleCameraChanged(event) {
    const state = event.nativeEvent;
    if (!state.properties?.isUserInteraction) return;
    touchingRef.current = true;
    zoomRef.current = Math.min(18, Math.max(11, state.properties.zoom));
  }
  function handleMapSteady() {
    if (!touchingRef.current) return;
    touchingRef.current = false;
    draw();
  }

  const shown = markerRef.current || marker;
  const below = stopsShape
    ? 'stopDots'
    : route.isUsable
    ? 'routeAhead'
    : undefined;

  return (
    <>
      <Mapbox.CameraGestureObserver
        style={{ width: 0, height: 0 }}
        pointerEvents="none"
        quietPeriodMs={600}
        onCameraChanged={handleCameraChanged}
        onMapSteady={handleMapSteady}
      />
      <Mapbox.Images images={{ bus: busImage }} />

      {route.isUsable ? (
        <Mapbox.ShapeSource
          id="route"
          lineMetrics
          shape={{
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: route.points },
          }}
        >
          <Mapbox.LineLayer id="routeCasing" style={casingStyle} />
          <Mapbox.LineLayer
            id="routeDone"
            aboveLayerID="routeCasing"
            style={doneStyle}
          />
          <Mapbox.LineLayer
            id="routeAhead"
            ref={aheadRef}
            aboveLayerID="routeDone"
            style={aheadStyle(fractionRef.current)}
          />
        </Mapbox.ShapeSource>
      ) : null}

      {stopsShape ? (
        <Mapbox.ShapeSource id="stops" shape={stopsShape}>
          <Mapbox.CircleLayer
            id="stopDots"
            aboveLayerID={route.isUsable ? 'routeAhead' : undefined}
            style={stopStyle}
          />
        </Mapbox.ShapeSource>
      ) : null}

      {shown ? (
        <Mapbox.ShapeSource
          id="bus"
          ref={busRef}
          shape={pointShape(shown.position, shown.heading)}
        >
          <Mapbox.CircleLayer
            key="ringA"
            id="ringA"
            aboveLayerID={below}
            style={ringStyle(ringsOut, !finished)}
          />
          <Mapbox.CircleLayer
            key="ringB"
            id="ringB"
            style={ringStyle(!ringsOut, !finished)}
          />
          {initial ? (
            <Mapbox.CircleLayer key="badge" id="badge" style={badgeStyle} />
          ) : null}
          <Mapbox.SymbolLayer
            key="busIcon"
            id="busIcon"
            style={busStyle(initial)}
          />
        </Mapbox.ShapeSource>
      ) : null}
    </>
  );
}
