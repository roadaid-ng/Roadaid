import { Dimensions, Platform } from "react-native";
import type MapView from "react-native-maps";

type Point = { latitude: number; longitude: number };

/**
 * Whether pins may be drawn. On iPhone, react-native-maps drops markers that are already there when the map is first
 * created, so they are added once the map is ready.
 */
export const canDrawPins = (mapReady: boolean) => Platform.OS !== "ios" || mapReady;

/** What POST /maps/route returns. STRAIGHT_LINE means the server could not get a road route from Google. */
export type RouteResponse = { points: Array<{ lat: number; lng: number }>; source?: "GOOGLE_ROUTES" | "STRAIGHT_LINE"; fallbackReason?: string };
/** How often to ask again for a road route while only a straight line is available. */
export const ROUTE_RETRY_MS = 45_000;

// Never zoom closer than about 700 m across: at street level GPS jitter makes markers look detached from the route.
const MIN_SPAN = 0.0065;
// Height of the floating top bar (status bar plus trip or status card) that also covers the map.
const TOP_CHROME = 110;
// Breathing room around the route inside the visible band, in dp.
const MARGIN_Y = 28;
const MARGIN_X = 48;

/**
 * Fit a route into the band of map between the floating top bar and the bottom sheet.
 *
 * The region is computed here instead of with fitToCoordinates: with a tall sheet, Google's padding
 * handling zoomed in on one end of the route and left the responder off-screen. The deltas follow
 * the screen's shape, because with equal deltas on a portrait screen Google zooms to fit the width
 * and the real north-south span is about twice latitudeDelta.
 */
export function fitRoute(map: MapView | null, points: Point[], sheetHeight: number, windowHeight: number) {
  if (!map || points.length === 0) return;
  const { width } = Dimensions.get("window");
  if (!(width > 0) || !(windowHeight > 0)) return;
  const lats = points.map((point) => point.latitude);
  const lngs = points.map((point) => point.longitude);
  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lngSpan = Math.max(...lngs) - Math.min(...lngs);
  const visibleBottom = Math.max(windowHeight - sheetHeight, TOP_CHROME + 80);
  const bandHeight = Math.max(40, visibleBottom - TOP_CHROME - MARGIN_Y * 2);
  const bandWidth = Math.max(40, width - MARGIN_X * 2);
  // East-west span the screen must show so the route fits the band both ways (1° lat ≈ 1° lng near Abuja).
  const longitudeDelta = Math.max(
    MIN_SPAN * 2,
    lngSpan * (width / bandWidth),
    latSpan * (windowHeight / bandHeight) * (width / windowHeight),
  );
  const latitudeDelta = aspectLatitudeDelta(longitudeDelta, windowHeight);
  const centreLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const centreLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
  // Move the camera south so the route sits midway between the top bar and the sheet.
  const targetY = (TOP_CHROME + visibleBottom) / 2;
  const offset = latitudeDelta * (windowHeight / 2 - targetY) / windowHeight;
  map.animateToRegion({ latitude: centreLat - offset, longitude: centreLng, latitudeDelta, longitudeDelta }, 450);
}

/** North-south span that a full-screen map really shows for a given east-west span. */
export function aspectLatitudeDelta(longitudeDelta: number, windowHeight: number) {
  const { width } = Dimensions.get("window");
  return width > 0 ? longitudeDelta * (windowHeight / width) : longitudeDelta;
}
