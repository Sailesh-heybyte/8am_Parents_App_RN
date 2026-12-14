import React, { useEffect, useRef, useState } from 'react';
import Mapbox from '@rnmapbox/maps';
import { colors } from '../../theme';

const busImage = require('../../assets/images/bus.png');

const FOLLOW_ZOOM = 15.5;
const PULSE_MS = 1200;
const DEG = Math.PI / 180;

function headingBetween(from, to) {
  const cosLat = Math.cos(((from[1] + to[1]) / 2) * DEG);
  const dx = (to[0] - from[0]) * cosLat;
  const dy = to[1] - from[1];
  return (Math.atan2(dx, dy) / DEG + 360) % 360;
}

function shifted(a, b, min) {
  return Math.abs(a[0] - b[0]) > min || Math.abs(a[1] - b[1]) > min;
}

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
const ringStyle = (expanded) => ({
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

export default function LiveBus({ stopsShape, fix, cameraRef, initial }) {
  const [marker, setMarker] = useState(null);
  const [ringsOut, setRingsOut] = useState(false);

  const busRef = useRef(null);
  const markerRef = useRef(null);
  const committedRef = useRef(null);
  const touchingRef = useRef(false);
  const zoomRef = useRef(FOLLOW_ZOOM);

  function follow(position, heading) {
    if (touchingRef.current) return;
    cameraRef.current?.setCamera({
      centerCoordinate: position,
      heading,
      zoomLevel: zoomRef.current,
      pitch: 0,
      animationDuration: 0,
    });
  }

  useEffect(() => {
    const point = fix?.point;
    if (!Array.isArray(point) || point.length < 2) return;
    const position = [point[0], point[1]];
    const prev = markerRef.current;
    const heading =
      prev && shifted(prev.position, position, 0.00002)
        ? headingBetween(prev.position, position)
        : (prev?.heading ?? 0);
    const next = { position, heading };
    markerRef.current = next;

    const anchor = committedRef.current;
    if (!anchor || shifted(anchor.position, position, 0.00015)) {
      committedRef.current = next;
      setMarker(next);
    }
    if (prev) {
      busRef.current?.setNativeProps({
        shape: pointShape(position, heading),
      });
    }
    follow(position, heading);
  }, [fix, cameraRef]);

  useEffect(() => {
    if (!marker) return undefined;
    const timer = setInterval(() => setRingsOut((out) => !out), PULSE_MS);
    return () => clearInterval(timer);
  }, [marker]);

  function handleCameraChanged(event) {
    const state = event.nativeEvent;
    if (!state.properties?.isUserInteraction) return;
    touchingRef.current = true;
    zoomRef.current = Math.min(18, Math.max(11, state.properties.zoom));
  }
  function handleMapSteady() {
    if (!touchingRef.current) return;
    touchingRef.current = false;
    const current = markerRef.current;
    if (current) follow(current.position, current.heading);
  }

  const shown = markerRef.current || marker;
  const below = stopsShape ? 'stopDots' : undefined;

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
            style={ringStyle(ringsOut)}
          />
          <Mapbox.CircleLayer
            key="ringB"
            id="ringB"
            style={ringStyle(!ringsOut)}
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
