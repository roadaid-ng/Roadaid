import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";
import { ACCESS_TOKEN_KEY, READABLE_WHEN_LOCKED, refreshSession } from "../api/client";
import { API } from "../api/config";

export const LOCATION_TASK = "roadaid-provider-location";
const LOCATION_BUFFER_KEY = "provider-location-buffer";
type LocationPoint = { lat: number; lng: number; accuracy: number; heading?: number; speed?: number; recordedAt: string };

async function readLocationBuffer(): Promise<LocationPoint[]> {
  try { return JSON.parse(await SecureStore.getItemAsync(LOCATION_BUFFER_KEY) || "[]") as LocationPoint[]; }
  catch { return []; }
}
async function writeLocationBuffer(points: LocationPoint[]) { await SecureStore.setItemAsync(LOCATION_BUFFER_KEY, JSON.stringify(points.slice(-200)), READABLE_WHEN_LOCKED); }

// The background task and the foreground flush both read, change and save the buffer. Running them one at a
// time stops one save from overwriting points the other just added (M3).
let bufferQueue: Promise<unknown> = Promise.resolve();
function withBuffer<T>(work: () => Promise<T>): Promise<T> {
  const next = bufferQueue.then(work, work);
  bufferQueue = next.catch(() => undefined);
  return next;
}

/** Sign-out: drop unsent points, so they are never uploaded under the next account on this phone (M2). */
export function clearLocationBuffer() {
  return withBuffer(() => SecureStore.deleteItemAsync(LOCATION_BUFFER_KEY).catch(() => undefined));
}

async function postLocationPoints(points: LocationPoint[], accessToken: string) {
  // sentAt is this phone's clock at sending: the server uses it to correct a phone whose clock is wrong (M1).
  const send = (bearer: string) => fetch(`${API}/provider/location/batch`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` }, body: JSON.stringify({ points, sentAt: new Date().toISOString() }) });
  let response = await send(accessToken);
  if (response.status === 401) {
    // Access tokens live ~15 minutes. A provider driving with RoadAid in the background would
    // otherwise stop reaching the server after expiry, go stale and drop out of dispatch/tracking.
    const stored = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
    const bearer = stored && stored !== accessToken ? stored : (await refreshSession()).accessToken;
    response = await send(bearer);
  }
  if (!response.ok) throw new Error(`Location delivery failed (${response.status})`);
}
export function flushLocationBuffer(accessToken: string, additions: LocationPoint[] = []) {
  return withBuffer(async () => {
    const cutoff = Date.now() - 5 * 60_000;
    const points = [...await readLocationBuffer(), ...additions].filter((point) => Date.parse(point.recordedAt) >= cutoff).sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt)).slice(-200);
    if (!points.length) return;
    try { await postLocationPoints(points, accessToken); await writeLocationBuffer([]); }
    catch { await writeLocationBuffer(points); }
  });
}
// iPhones ignore timeInterval and report about once a second while moving; the server accepts one update a second.
const IOS_MIN_SEND_MS = 4000;
let lastIosSendAt = 0;

// Registered at module load: the background task must exist before the OS delivers locations.
TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  if (Platform.OS === "ios") {
    if (Date.now() - lastIosSendAt < IOS_MIN_SEND_MS) return;
    lastIosSendAt = Date.now();
  }
  const accessToken = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  const locations = (data as { locations?: Location.LocationObject[] }).locations || [];
  const points = locations.map((location) => ({ lat: location.coords.latitude, lng: location.coords.longitude, accuracy: location.coords.accuracy ?? 0, heading: location.coords.heading ?? undefined, speed: location.coords.speed ?? undefined, recordedAt: new Date(location.timestamp).toISOString() }));
  if (accessToken) await flushLocationBuffer(accessToken, points);
  else await withBuffer(async () => writeLocationBuffer([...await readLocationBuffer(), ...points]));
});
