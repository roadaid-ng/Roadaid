declare const process: { env: { EXPO_PUBLIC_API_URL?: string } };

function apiBaseUrl(value?: string) {
  const base = (value ?? "http://10.0.2.2:3000").replace(/\/+$/, "");
  return base.endsWith("/v1") ? base : `${base}/v1`;
}

/** RoadAid REST base URL, always ending in /v1. */
export const API = apiBaseUrl(process.env.EXPO_PUBLIC_API_URL);
