import { fetch as expoFetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { Role } from "@roadaid/shared";
import { io } from "socket.io-client";
import { API } from "./config";

export type Session = { accessToken: string; refreshToken: string };

export const ACCESS_TOKEN_KEY = "provider-access-token";
export const REFRESH_TOKEN_KEY = "provider-refresh-token";
/**
 * iPhones hide saved values while the phone is locked unless told otherwise. An online provider's location is sent
 * with the phone locked, which needs the session. Still unreadable until the first unlock after a restart.
 */
export const READABLE_WHEN_LOCKED: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const REQUEST_TIMEOUT_MS = 15000;

let currentSession: Session | undefined;
let refreshInFlight: Promise<Session> | undefined;
// Bumped on every sign-out, so a refresh that was already on its way cannot write the session back.
let sessionGeneration = 0;

/** Adopt a session restored from secure storage without writing it back. */
export function setCurrentSession(session: Session | undefined) {
  currentSession = session;
}

function tokenClaims(token: string): { role?: Role; exp?: number } | undefined {
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")));
  } catch {
    return undefined;
  }
}

/** True when an access token's expiry has passed (with a 30-second margin for clock drift). */
function isExpired(token: string) {
  const exp = tokenClaims(token)?.exp;
  return typeof exp === "number" && exp * 1000 < Date.now() + 30_000;
}

export function roleFromToken(token: string): Role | undefined {
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="))).role as Role;
  } catch {
    return undefined;
  }
}

export async function saveSession(session: Session) {
  currentSession = session;
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, session.accessToken, READABLE_WHEN_LOCKED),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, session.refreshToken, READABLE_WHEN_LOCKED),
  ]);
}

export async function clearSession() {
  sessionGeneration += 1;
  currentSession = undefined;
  refreshInFlight = undefined;
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}

const PUSH_TOKEN_KEY = "roadaid-push-token";

/** The Expo push token this phone registered, so sign-out can ask the API to stop pushes to it. */
export async function rememberPushToken(token: string) {
  await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token).catch(() => undefined);
}

/**
 * Tell the API to revoke a refresh token and, when given, to stop sending this account's pushes to this
 * phone. Best effort: the local session is already gone either way.
 */
function revokeOnServer(refreshToken: string | null | undefined, pushToken?: string | null) {
  if (!refreshToken) return;
  void fetchWithTimeout(`${API}/auth/logout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(pushToken ? { refreshToken, pushToken } : { refreshToken }),
  }).catch(() => undefined);
}

/**
 * Sign out on this phone: forget the session locally first, then revoke it on the server, so neither a
 * refresh still in flight nor a later app launch can bring the signed-out account back.
 */
export async function signOutSession() {
  const [stored, pushToken] = await Promise.all([
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY).catch(() => null),
    SecureStore.getItemAsync(PUSH_TOKEN_KEY).catch(() => null),
  ]);
  const refreshToken = currentSession?.refreshToken ?? stored;
  await clearSession();
  await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY).catch(() => undefined);
  // The push token goes with sign-out, so a signed-out phone stops getting this account's notifications.
  revokeOnServer(refreshToken, pushToken);
  if (stored && stored !== refreshToken) revokeOnServer(stored, pushToken);
}

const TRUSTED_PHONE_KEY = "roadaid-trusted-phone";
const DEVICE_KEY_KEY = "roadaid-device-key";
const INSTALL_ID_KEY = "roadaid-install-id";

/**
 * A random ID made once per install and sent with SMS code requests, so the API can limit codes per phone
 * (someone swapping SIM cards in one phone) as well as per number. It identifies nothing about the person.
 */
export async function getInstallId(): Promise<string> {
  const saved = await SecureStore.getItemAsync(INSTALL_ID_KEY).catch(() => null);
  if (saved) return saved;
  const random = () => Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, "0");
  const id = `${Date.now().toString(16)}-${random()}-${random()}-${random()}`;
  await SecureStore.setItemAsync(INSTALL_ID_KEY, id).catch(() => undefined);
  return id;
}
export type TrustedDevice = { phone: string; deviceKey: string };

/**
 * The number this phone signs in with by PIN, and the key the API gave it after an SMS code.
 * Kept on sign-out (that is what makes the next sign-in free of SMS); cleared by "Use a different number".
 */
export async function loadTrustedDevice(): Promise<TrustedDevice | undefined> {
  const [phone, deviceKey] = await Promise.all([
    SecureStore.getItemAsync(TRUSTED_PHONE_KEY),
    SecureStore.getItemAsync(DEVICE_KEY_KEY),
  ]);
  return phone && deviceKey ? { phone, deviceKey } : undefined;
}

export async function saveTrustedDevice(device: TrustedDevice) {
  await Promise.all([
    SecureStore.setItemAsync(TRUSTED_PHONE_KEY, device.phone),
    SecureStore.setItemAsync(DEVICE_KEY_KEY, device.deviceKey),
  ]);
}

export async function forgetTrustedDevice() {
  await Promise.all([
    SecureStore.deleteItemAsync(TRUSTED_PHONE_KEY),
    SecureStore.deleteItemAsync(DEVICE_KEY_KEY),
  ]);
}

async function fetchWithTimeout(url: string, options: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await expoFetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(
        "The request timed out. Check your connection and try again.",
      );
    }
    // Never show raw transport errors (e.g. java.net.ConnectException) to users.
    throw new Error("RoadAid can't be reached right now. Check your internet connection and try again.");
  } finally {
    clearTimeout(timeout);
  }
}

export async function refreshSession(): Promise<Session> {
  // The background location task can run without the React tree having restored the session,
  // and the foreground may already have rotated the refresh token: always use the stored pair.
  const [storedAccess, storedRefresh] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  ]);
  if (storedRefresh && storedRefresh !== currentSession?.refreshToken)
    currentSession = { accessToken: storedAccess ?? "", refreshToken: storedRefresh };
  if (!currentSession?.refreshToken)
    throw new Error("Your session has expired. Please sign in again.");
  if (!refreshInFlight) {
    const generation = sessionGeneration;
    const inFlight: Promise<Session> = (async () => {
      const response = await fetchWithTimeout(`${API}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: currentSession?.refreshToken }),
      });
      const data = await response.json().catch(() => ({}));
      // Only a refusal of the token itself ends the session. While the API restarts (a redeploy returns
      // 502/503) or is unreachable, keep the session and let the next request try again.
      if (response.status === 401 || response.status === 403) {
        await clearSession();
        throw new Error("Your session has expired. Please sign in again.");
      }
      if (!response.ok || !data.accessToken || !data.refreshToken)
        throw new ApiError("RoadAid is briefly unavailable. Please try again in a moment.", "SERVICE_UNAVAILABLE");
      const session = data as Session;
      // Signed out while this refresh was on its way: drop the new session and revoke it, never save it.
      if (generation !== sessionGeneration) {
        revokeOnServer(session.refreshToken);
        throw new ApiError("Your session has expired. Please sign in again.", "SESSION_EXPIRED");
      }
      await saveSession(session);
      return session;
    })().finally(() => {
      if (refreshInFlight === inFlight) refreshInFlight = undefined;
    });
    refreshInFlight = inFlight;
  }
  return refreshInFlight;
}

/**
 * Realtime connection whose credentials are read on every (re)connect, so a socket that drops after
 * the 15-minute access token expires comes back authenticated instead of silently anonymous.
 */
export function connectRealtime(fallbackToken: string) {
  const socket = io(API.replace(/\/v1$/, ""), {
    auth: (callback) => callback({ token: currentSession?.accessToken || fallbackToken }),
    transports: ["websocket", "polling"],
  });
  socket.on("disconnect", (reason) => {
    if (reason !== "io server disconnect") return;
    // The API drops sockets with an expired token; refresh once, then reconnect after a short pause.
    void refreshSession()
      .then(() => setTimeout(() => socket.connect(), 1000))
      .catch(() => undefined);
  });
  return socket;
}

/** An error response from the RoadAid API, keeping its machine-readable code for screens that react to it. */
export class ApiError extends Error {
  constructor(message: string, readonly code?: string, readonly details?: unknown) {
    super(message);
  }
}

export async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
  canRefresh = true,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  // Screens keep the token they were given at sign-in; after a background refresh that copy has expired.
  // Use the live session's token then, instead of sending a dead one and refreshing again on every call.
  const accessToken = token && isExpired(token) && currentSession?.accessToken && !isExpired(currentSession.accessToken)
    ? currentSession.accessToken
    : token ?? currentSession?.accessToken;
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  const response = await fetchWithTimeout(`${API}${path}`, {
    ...options,
    headers,
  });
  if (
    response.status === 401 &&
    canRefresh &&
    path !== "/auth/refresh" &&
    // The in-memory session can be empty while the screens still hold a token (a reload of this module,
    // or the background task): fall back to the refresh token in secure storage.
    (currentSession?.refreshToken || (await SecureStore.getItemAsync(REFRESH_TOKEN_KEY)))
  ) {
    const refreshed = await refreshSession();
    return request<T>(path, options, refreshed.accessToken, false);
  }
  // A signed-in call was refused and there is nothing to refresh with (the session was cleared elsewhere):
  // say the session expired, so the screens sign out instead of showing the raw token error.
  if (response.status === 401 && canRefresh && accessToken && path !== "/auth/refresh")
    throw new ApiError("Your session has expired. Please sign in again.", "SESSION_EXPIRED");
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new ApiError(
      data.code === "VALIDATION_ERROR" ? "Some details are missing or not right. Check them and try again." : data.message ?? "Please check your connection and try again.",
      typeof data.code === "string" ? data.code : undefined,
      data.details,
    );
  return data as T;
}
