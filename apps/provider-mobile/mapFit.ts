import type MapView from "react-native-maps";

type Point = { latitude: number; longitude: number };

// Never zoom closer than about 700 m across: at street level GPS jitter makes markers look detached from the route.
const MIN_SPAN = 0.0065;

/** Fit a route into the part of the map left visible above the bottom sheet. */
export function fitRoute(map: MapView | null, points: Point[], sheetHeight: number, windowHeight: number) {
  if (!map || points.length === 0) return;
  const lats = points.map((point) => point.latitude);
  const lngs = points.map((point) => point.longitude);
  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lngSpan = Math.max(...lngs) - Math.min(...lngs);
  if (latSpan >= MIN_SPAN || lngSpan >= MIN_SPAN) {
    map.fitToCoordinates(points, { edgePadding: { top: 120, right: 56, bottom: sheetHeight + 32, left: 56 }, animated: true });
    return;
  }
  // Short routes: centre them in the visible area with a fixed minimum span.
  const latitudeDelta = MIN_SPAN * 2;
  const visibleFraction = Math.max(0.25, (windowHeight - sheetHeight) / windowHeight);
  const centreLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const centreLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
  // Move the camera south so the route sits in the middle of the map above the sheet.
  const offset = latitudeDelta * (1 - visibleFraction) / 2;
  map.animateToRegion({ latitude: centreLat - offset, longitude: centreLng, latitudeDelta, longitudeDelta: latitudeDelta }, 450);
}
