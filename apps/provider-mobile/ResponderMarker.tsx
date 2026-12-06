import React, { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { MapMarker, Marker } from "react-native-maps";
import VehicleIcon from "./VehicleIcon";

type Point = { latitude: number; longitude: number };

// GPS headings are noise while parked, so only trust them above walking pace.
const MOVING_SPEED_MPS = 1;
// Ignore GPS jitter smaller than this when working out the direction from two fixes.
const MIN_BEARING_DISTANCE_M = 5;
// Turn the vehicle in steps: on Android each turn rebuilds the marker (see below).
const BEARING_STEP_DEGREES = 15;

/**
 * The responder's live vehicle. New positions glide from the previous one over about the time
 * between updates, and the top-down vehicle turns to the direction of travel, as in ride-hailing apps.
 *
 * Android (react-native-maps on the new architecture) reads a marker's rotation only when the marker
 * is created. A turn therefore rebuilds the marker (new key) at its previous point with the new
 * rotation, then glides it on to the new point.
 */
export default function ResponderMarker({ coordinate, heading, speed, serviceType, title }: {
  coordinate: Point;
  heading?: number | null;
  speed?: number | null;
  serviceType?: string | null;
  title: string;
}) {
  const markerRef = useRef<MapMarker>(null);
  const [view, setView] = useState(() => ({ key: 0, anchor: coordinate, rotation: snap(usableHeading(heading, speed)) ?? 0 }));
  // iOS has no native glide: the JS fallback animates this coordinate frame by frame.
  const [shown, setShown] = useState(coordinate);
  const shownRef = useRef(coordinate);
  const last = useRef<{ point: Point; at: number }>({ point: coordinate, at: Date.now() });
  const pendingGlide = useRef<{ to: Point; duration: number } | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);

  useEffect(() => {
    const previous = last.current;
    if (previous.point.latitude === coordinate.latitude && previous.point.longitude === coordinate.longitude) return;
    const now = Date.now();
    // Glide for about as long as the gap between updates, so the vehicle arrives as the next fix comes in.
    const duration = Math.min(6000, Math.max(800, now - previous.at));
    const moved = distanceMeters(previous.point, coordinate);
    const bearing = usableHeading(heading, speed) ?? (moved >= MIN_BEARING_DISTANCE_M ? bearingDegrees(previous.point, coordinate) : null);
    const rotation = snap(bearing);
    last.current = { point: coordinate, at: now };

    if (Platform.OS === "android") {
      if (rotation !== null && angleBetween(rotation, view.rotation) >= BEARING_STEP_DEGREES) {
        // Rebuild facing the new way at the point the vehicle is leaving, then glide once it exists.
        pendingGlide.current = { to: coordinate, duration };
        setView((current) => ({ key: current.key + 1, anchor: previous.point, rotation }));
        return;
      }
      markerRef.current?.animateMarkerToCoordinate(coordinate, duration);
      return;
    }

    if (rotation !== null && rotation !== view.rotation) setView((current) => ({ ...current, rotation }));
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    const from = shownRef.current;
    const step = () => {
      const t = Math.min(1, (Date.now() - now) / duration);
      const next = { latitude: from.latitude + (coordinate.latitude - from.latitude) * t, longitude: from.longitude + (coordinate.longitude - from.longitude) * t };
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [coordinate.latitude, coordinate.longitude]);

  // After an Android rebuild, start the glide once the new native marker exists.
  useEffect(() => {
    const glide = pendingGlide.current;
    if (!glide) return;
    pendingGlide.current = undefined;
    const timer = setTimeout(() => markerRef.current?.animateMarkerToCoordinate(glide.to, Math.max(400, glide.duration - 100)), 100);
    return () => clearTimeout(timer);
  }, [view.key]);

  useEffect(() => () => { if (frame.current !== undefined) cancelAnimationFrame(frame.current); }, []);

  return (
    <Marker
      key={`${serviceType ?? "vehicle"}-${view.key}`}
      ref={markerRef}
      coordinate={Platform.OS === "android" ? view.anchor : shown}
      title={title}
      anchor={{ x: 0.5, y: 0.5 }}
      flat
      rotation={view.rotation}
    >
      <VehicleIcon serviceType={serviceType} />
    </Marker>
  );
}

function usableHeading(heading?: number | null, speed?: number | null) {
  // Android reports -1 or 0 when the heading is unknown; 0 is treated as unknown too, and the bearing
  // between fixes corrects a true north heading on the next update.
  if (heading == null || !Number.isFinite(heading) || heading <= 0 || heading > 360) return null;
  return speed != null && speed < MOVING_SPEED_MPS ? null : heading;
}

function snap(bearing: number | null) {
  return bearing === null ? null : (Math.round(bearing / BEARING_STEP_DEGREES) * BEARING_STEP_DEGREES) % 360;
}

function angleBetween(a: number, b: number) {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function bearingDegrees(from: Point, to: Point) {
  const rad = Math.PI / 180;
  const y = Math.sin((to.longitude - from.longitude) * rad) * Math.cos(to.latitude * rad);
  const x = Math.cos(from.latitude * rad) * Math.sin(to.latitude * rad) - Math.sin(from.latitude * rad) * Math.cos(to.latitude * rad) * Math.cos((to.longitude - from.longitude) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

export function distanceMeters(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
