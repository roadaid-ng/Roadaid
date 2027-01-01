import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import * as Location from "expo-location";
import { OnboardingStatus } from "@roadaid/shared";
import { request } from "../api/client";
import { showDialog } from "../Dialog";
import { flushLocationBuffer, LOCATION_TASK } from "./locationTask";
import type { Act, AppMode, Job, MapPoint, Profile, TrackingState } from "./types";

/**
 * Location tracking, the foreground heartbeat and on-screen position for a provider, plus going online and offline.
 *
 * Only "While using the app" permission is asked for (client decision, 8 Dec 2026). Tracking still continues with
 * the phone locked because it is started while the app is open: on Android as a foreground service with the
 * "You're online" notification, on iOS with the blue location indicator. Android does not allow that service to be
 * (re)started from the background, so a running tracker is never restarted while the app is in the background;
 * new settings wait until the app is opened. If the app is swiped away, tracking stops and the server's
 * stale-location guard stops offers until the provider opens RoadAid again.
 */
type TrackerMode = "IDLE" | "ACTIVE";

export function useProviderLocation({ token, mode, profile, job, act, load, onAvailability }: {
  token?: string;
  mode: AppMode;
  profile?: Profile;
  job: Job | null;
  act: Act;
  load: (accessToken: string) => Promise<void>;
  onAvailability: (availability: Profile["availability"]) => void;
}) {
  const [trackingState, setTrackingState] = useState<TrackingState>("OFF");
  const [providerPoint, setProviderPoint] = useState<MapPoint>();
  // Settings of the tracker this app session started; unknown after a relaunch, so it is restarted once on open.
  const trackerMode = useRef<TrackerMode | undefined>(undefined);
  useEffect(() => {
    if (!token || profile?.onboardingStatus !== OnboardingStatus.APPROVED) return;
    const configure = async () => {
      const shouldTrack = Boolean(job || ["ONLINE", "RESERVED", "BUSY"].includes(profile.availability || ""));
      if (!shouldTrack) {
        if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
        trackerMode.current = undefined;
        setTrackingState("OFF");
        return;
      }
      const foreground = await Location.getForegroundPermissionsAsync();
      if (!foreground.granted) { setTrackingState("OFF"); return; }
      const mode: TrackerMode = job && ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"].includes(job.status) ? "ACTIVE" : "IDLE";
      const running = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
      if (running && (trackerMode.current === mode || AppState.currentState !== "active")) {
        // Same settings, or the app is in the background: keep the running tracker (a restart would be refused).
        setTrackingState(trackerMode.current ?? mode);
        await flushLocationBuffer(token);
        return;
      }
      // Not running and in the background: it starts when the provider next opens the app.
      if (AppState.currentState !== "active") { setTrackingState("OFF"); return; }
      const lastPosition = await Location.getLastKnownPositionAsync();
      if (lastPosition) setProviderPoint({ latitude: lastPosition.coords.latitude, longitude: lastPosition.coords.longitude, accuracy: lastPosition.coords.accuracy, recordedAt: new Date(lastPosition.timestamp).toISOString() });
      const active = mode === "ACTIVE";
      if (running) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      await Location.startLocationUpdatesAsync(LOCATION_TASK, {
        accuracy: active ? Location.Accuracy.High : Location.Accuracy.Balanced,
        timeInterval: active ? 5000 : 30000,
        // timeInterval is Android only: this is how an iPhone groups updates while RoadAid is in the background.
        ...(Platform.OS === "ios" ? { deferredUpdatesInterval: active ? 5000 : 30000 } : {}),
        // A stationary online provider still needs a fresh server heartbeat. A
        // movement threshold lets the backend's 90-second stale-location guard
        // exclude an otherwise available provider while they wait for work.
        distanceInterval: 0,
        pausesUpdatesAutomatically: false,
        // Required on iOS for "While using" permission to keep delivering locations with the phone locked.
        showsBackgroundLocationIndicator: true,
        foregroundService: { notificationTitle: "RoadAid: You’re online", notificationBody: active ? "Sharing live location for your active job" : "Ready to receive nearby roadside requests", notificationColor: "#F4AE3E" },
      });
      trackerMode.current = mode;
      setTrackingState(mode);
      await flushLocationBuffer(token);
    };
    void configure().catch(() => setTrackingState("OFF"));
    // Apply settings that had to wait while the app was in the background.
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void configure().catch(() => setTrackingState("OFF")); });
    return () => subscription.remove();
  }, [token, profile?.onboardingStatus, profile?.availability, job?.status]);
  // Offline providers are not tracked, so read the position once on open to centre the map on them.
  // Only when location is already allowed: the permission prompt stays with "Go online". Nothing is sent to the server.
  useEffect(() => {
    if (!token || mode !== "PROVIDER" || profile?.onboardingStatus !== OnboardingStatus.APPROVED) return;
    let active = true;
    const locate = async () => {
      if (!(await Location.getForegroundPermissionsAsync()).granted) return;
      const last = await Location.getLastKnownPositionAsync();
      if (active && last) setProviderPoint((current) => current ?? { latitude: last.coords.latitude, longitude: last.coords.longitude, accuracy: last.coords.accuracy, recordedAt: new Date(last.timestamp).toISOString() });
      const fresh = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      if (active) setProviderPoint({ latitude: fresh.coords.latitude, longitude: fresh.coords.longitude, accuracy: fresh.coords.accuracy, recordedAt: new Date(fresh.timestamp).toISOString() });
    };
    void locate().catch(() => undefined);
    return () => { active = false; };
  }, [token, mode, profile?.onboardingStatus]);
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
            sentAt: new Date().toISOString(),
          }),
        }, token);
      } catch {
        // The background task buffers delivery; this foreground heartbeat is a
        // supplementary freshness guarantee while the provider uses the app.
      }
    };
    // The server can take a provider offline while their phone sleeps. Send the location first (it puts them back online),
    // but never wait long for GPS: the page must not keep saying ONLINE when the server says otherwise.
    const sync = async () => {
      if (AppState.currentState !== "active") return;
      await Promise.race([heartbeat(), new Promise((resolve) => setTimeout(resolve, 10_000))]);
      const latest = await request<Profile>("/provider/profile", {}, token).catch(() => undefined);
      if (active && latest) onAvailability(latest.availability);
    };
    void sync();
    const timer = setInterval(() => void sync(), 30_000);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void sync(); });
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
        throw new Error("Allow location “While using the app” to go online. RoadAid uses it to send you nearby jobs and show customers where you are.");
      const point = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setProviderPoint({ latitude: point.coords.latitude, longitude: point.coords.longitude, accuracy: point.coords.accuracy, recordedAt: new Date(point.timestamp).toISOString() });
      const sent = await request<{ clockSkewSeconds?: number }>(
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
            // This phone's clock now: the server corrects for a phone whose clock is wrong.
            sentAt: new Date().toISOString(),
          }),
        },
        token,
      );
      // RoadAid copes with a wrong clock, but other apps and the offer countdown are easier with the right time.
      if (Math.abs(sent?.clockSkewSeconds ?? 0) > 3600)
        showDialog("Your phone's clock is wrong", "Turn on automatic date and time in your phone's settings. RoadAid will keep working meanwhile.");
      await request(
        "/provider/availability",
        { method: "POST", body: JSON.stringify({ state: "ONLINE" }) },
        token,
      );
      await load(token);
    });
  }
  /** Resolves to true once the server has taken the provider offline. */
  async function goOffline() {
    if (!token || job) return false;
    let offline = false;
    await act(async () => {
      await request("/provider/availability", { method: "POST", body: JSON.stringify({ state: "OFFLINE" }) }, token);
      offline = true;
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      trackerMode.current = undefined;
      setTrackingState("OFF");
      await load(token);
    });
    return offline;
  }

  return { trackingState, providerPoint, goOnline, goOffline };
}
