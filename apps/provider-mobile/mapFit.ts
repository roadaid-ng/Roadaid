import { Dimensions } from "react-native";
import type MapView from "react-native-maps";

type Point = { latitude: number; longitude: number };

// Never zoom closer than about 700 m across: at street level GPS jitter makes markers look detached from the route.
const MIN_SPAN = 0.0065;
// Height of the floating top bar (status bar plus trip or status card) that also covers the map.
const TOP_CHROME = 110;

/** Fit a route into the part of the map left visible above the bottom sheet. */
export function fitRoute(map: MapView | null, points: Point[], sheetHeight: number, windowHeight: number) {
  if (!map || points.length === 0) return;
  const lats = points.map((point) => point.latitude);
  const lngs = points.map((point) => point.longitude);
  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lngSpan = Math.max(...lngs) - Math.min(...lngs);
  if (latSpan >= MIN_SPAN || lngSpan >= MIN_SPAN) {
    map.fitToCoordinates(points, { edgePadding: { top: TOP_CHROME + 10, right: 56, bottom: sheetHeight + 32, left: 56 }, animated: true });
    return;
  }
  // Short routes: centre them in the visible area with a fixed minimum span.
  // Match the region to the screen's shape. With equal deltas on a portrait screen Google zooms to fit the
  // width, the real north-south span is about twice latitudeDelta and the southward shift lands short.
  const longitudeDelta = MIN_SPAN * 2;
  const latitudeDelta = aspectLatitudeDelta(longitudeDelta, windowHeight);
  const centreLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const centreLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
  // Move the camera south so the route sits midway between the floating top bar and the sheet.
  const visibleBottom = Math.max(windowHeight - sheetHeight, TOP_CHROME + 40);
  const targetY = (TOP_CHROME + visibleBottom) / 2;
  const offset = latitudeDelta * (windowHeight / 2 - targetY) / windowHeight;
  map.animateToRegion({ latitude: centreLat - offset, longitude: centreLng, latitudeDelta, longitudeDelta }, 450);
}

/** North-south span that a full-screen map really shows for a given east-west span. */
export function aspectLatitudeDelta(longitudeDelta: number, windowHeight: number) {
  const { width } = Dimensions.get("window");
  return width > 0 ? longitudeDelta * (windowHeight / width) : longitudeDelta;
}
