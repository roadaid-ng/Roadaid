import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";
import * as Location from "expo-location";
import { OnboardingStatus } from "@roadaid/shared";
import { request } from "../api/client";
import { showDialog } from "../Dialog";
import { flushLocationBuffer, LOCATION_TASK } from "./locationTask";
import type { Act, AppMode, Job, MapPoint, Profile, TrackingState } from "./types";

/**
 * Background location tracking, the foreground heartbeat and on-screen position for a provider,
 * plus going online and offline.
 */
/** Resolves true when the provider chooses to continue to the system's location prompt. */
function explainBackgroundLocation() {
  return new Promise<boolean>((resolve) => {
    showDialog(
      "RoadAid uses your location in the background",
      "While you are online, RoadAid collects your location to send you nearby roadside requests and to show the customer where you are during a job, even when the app is closed or not in use. It stops when you go offline. On the next screen, choose " + (Platform.OS === "ios" ? "“Allow While Using App”, then “Change to Always Allow” when asked." : "“Allow all the time”."),
      [
        { text: "Not now", style: "cancel", onPress: () => resolve(false) },
        { text: "Continue", onPress: () => resolve(true) },
      ],
    );
  });
}

export function useProviderLocation({ token, mode, profile, job, act, load }: {
  token?: string;
  mode: AppMode;
  profile?: Profile;
  job: Job | null;
  act: Act;
  load: (accessToken: string) => Promise<void>;
}) {
  const [trackingState, setTrackingState] = useState<TrackingState>("OFF");
  const [providerPoint, setProviderPoint] = useState<MapPoint>();
  useEffect(() => {
    if (!token || profile?.onboardingStatus !== OnboardingStatus.APPROVED) return;
    const configure = async () => {
      const shouldTrack = Boolean(job || ["ONLINE", "RESERVED", "BUSY"].includes(profile.availability || ""));
      if (!shouldTrack) {
        if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
        setTrackingState("OFF");
        return;
      }
      const foreground = await Location.getForegroundPermissionsAsync();
      const background = await Location.getBackgroundPermissionsAsync();
      if (!foreground.granted || !background.granted) { setTrackingState("OFF"); return; }
      const lastPosition = await Location.getLastKnownPositionAsync();
      if (lastPosition) setProviderPoint({ latitude: lastPosition.coords.latitude, longitude: lastPosition.coords.longitude, accuracy: lastPosition.coords.accuracy, recordedAt: new Date(lastPosition.timestamp).toISOString() });
      const active = Boolean(job && ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"].includes(job.status));
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      await Location.startLocationUpdatesAsync(LOCATION_TASK, {
        accuracy: active ? Location.Accuracy.High : Location.Accuracy.Balanced,
        timeInterval: active ? 5000 : 30000,
        // A stationary online provider still needs a fresh server heartbeat. A
        // movement threshold lets the backend's 90-second stale-location guard
        // exclude an otherwise available provider while they wait for work.
        distanceInterval: 0,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: active,
        foregroundService: { notificationTitle: "RoadAid: You’re online", notificationBody: active ? "Sharing live location for your active job" : "Ready to receive nearby roadside requests", notificationColor: "#F4AE3E" },
      });
      setTrackingState(active ? "ACTIVE" : "IDLE");
      await flushLocationBuffer(token);
    };
    void configure().catch(() => setTrackingState("OFF"));
  }, [token, profile?.onboardingStatus, profile?.availability, job?.status]);
  useEffect(() => {
    if (!token || !["ONLINE", "RESERVED", "BUSY"].includes(profile?.availability || "")) return;
    let active = true;
    const heartbeat = async () => {
      if (AppState.currentState !== "active") return;
      try {
        const point = await Location.getCurrentPositionAsync({ accuracy: job ? Location.Accuracy.High : Location.Accuracy.Balanced });
        if (!active) return;
        const recordedAt = new Date(point.timestamp).toISOString();
        setProviderPoint({ latitude: point.coords.latitude, longitude: point.coords.longitude, accuracy: point.coords.accuracy, recordedAt });
        await request("/provider/location", {
          method: "POST",
          body: JSON.stringify({
            lat: point.coords.latitude,
            lng: point.coords.longitude,
            accuracy: point.coords.accuracy ?? 0,
            heading: point.coords.heading ?? undefined,
            speed: point.coords.speed ?? undefined,
            recordedAt,
          }),
        }, token);
      } catch {
        // The background task buffers delivery; this foreground heartbeat is a
        // supplementary freshness guarantee while the provider uses the app.
      }
    };
    void heartbeat();
    const timer = setInterval(() => void heartbeat(), 30_000);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void heartbeat(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [token, profile?.availability, job?.id]);
  useEffect(() => {
    if (!token || mode !== "PROVIDER" || !["ONLINE", "RESERVED", "BUSY"].includes(profile?.availability || "")) return;
    let subscription: Location.LocationSubscription | undefined;
    void Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: job ? 5000 : 15000, distanceInterval: job ? 10 : 50 },
      (location) => setProviderPoint({ latitude: location.coords.latitude, longitude: location.coords.longitude, accuracy: location.coords.accuracy, recordedAt: new Date(location.timestamp).toISOString() }),
    ).then((next) => { subscription = next; }).catch(() => undefined);
    return () => subscription?.remove();
  }, [token, mode, profile?.availability, job?.id]);

  async function goOnline() {
    if (!token) return;
    await act(async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted)
        throw new Error("Location permission is required to receive jobs.");
      // Google Play's prominent disclosure: explain background location in the app before the system prompt.
      if (!(await Location.getBackgroundPermissionsAsync()).granted && !(await explainBackgroundLocation()))
        throw new Error("You stay offline. RoadAid needs your location while you are online to send you jobs.");
      const background = await Location.requestBackgroundPermissionsAsync();
      if (!background.granted) throw new Error("Choose ‘Allow all the time’ in location settings so customers can track active jobs when your phone is locked.");
      const point = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setProviderPoint({ latitude: point.coords.latitude, longitude: point.coords.longitude, accuracy: point.coords.accuracy, recordedAt: new Date(point.timestamp).toISOString() });
      await request(
        "/provider/location",
        {
          method: "POST",
          body: JSON.stringify({
            lat: point.coords.latitude,
            lng: point.coords.longitude,
            accuracy: point.coords.accuracy ?? 0,
            heading: point.coords.heading ?? undefined,
            speed: point.coords.speed ?? undefined,
            recordedAt: new Date(point.timestamp).toISOString(),
          }),
        },
        token,
      );
      await request(
        "/provider/availability",
        { method: "POST", body: JSON.stringify({ state: "ONLINE" }) },
        token,
      );
      await load(token);
    });
  }
  async function goOffline() {
    if (!token || job) return;
    await act(async () => {
      await request("/provider/availability", { method: "POST", body: JSON.stringify({ state: "OFFLINE" }) }, token);
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      setTrackingState("OFF");
      await load(token);
    });
  }

  return { trackingState, providerPoint, goOnline, goOffline };
}
