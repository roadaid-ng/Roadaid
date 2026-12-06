import * as Location from "expo-location";

export const PINNED_LOCATION = "Pinned roadside location";

/** Street-level label from the phone's own geocoder (no API key needed). */
async function deviceAddress(point: { lat: number; lng: number }) {
  try {
    const [place] = await Location.reverseGeocodeAsync({ latitude: point.lat, longitude: point.lng });
    if (!place) return undefined;
    const parts = [place.name, place.street, place.district ?? place.subregion, place.city]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part) && !/^\d+$/.test(part!) && !/^[A-Z0-9]{4}\+[A-Z0-9]{2,}/.test(part!));
    const label = [...new Set(parts)].slice(0, 3).join(", ");
    return label || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolve a readable pickup address: the server geocoder first, then the device geocoder,
 * and only then the generic "pinned location" label, so customers can confirm where help goes.
 */
export async function resolveAddress<T extends { lat: number; lng: number; address: string }>(
  point: { lat: number; lng: number },
  serverLookup: () => Promise<T>,
): Promise<{ lat: number; lng: number; address: string }> {
  const server = await serverLookup().catch(() => undefined);
  if (server && server.address && server.address !== "Dropped pin") return server;
  const address = await deviceAddress(point);
  return { ...point, ...(server ?? {}), address: address ?? PINNED_LOCATION };
}
