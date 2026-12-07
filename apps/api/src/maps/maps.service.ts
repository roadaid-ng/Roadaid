import { BadGatewayException, BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ABUJA_CENTER, ABUJA_SERVICE_AREA, ABUJA_SERVICE_AREA_ERROR, isWithinAbujaServiceArea } from '@roadaid/shared';

type Coordinate = { lat: number; lng: number };

export type RoutePurpose = 'PRICE' | 'NAVIGATION';
/** While navigating, the shortest route is used unless it is this much slower than the fastest. */
export const NAVIGATION_MAX_EXTRA_SECONDS = 20 * 60;

type GoogleRoute = { distanceMeters?: number; duration?: string; polyline?: { encodedPolyline?: string } };
const seconds = (route: GoogleRoute) => (route.duration ? Number.parseFloat(route.duration.replace('s', '')) : Number.POSITIVE_INFINITY);
const meters = (route: GoogleRoute) => route.distanceMeters ?? Number.POSITIVE_INFINITY;

/** Picks one of Google's alternatives for the purpose (see `MapsService.route`). */
export function chooseRoute(routes: GoogleRoute[], purpose: RoutePurpose): GoogleRoute | undefined {
  if (!routes.length) return undefined;
  const shortest = routes.reduce((best, route) => (meters(route) < meters(best) ? route : best));
  if (purpose === 'PRICE') return shortest;
  const fastest = routes.reduce((best, route) => (seconds(route) < seconds(best) ? route : best));
  return seconds(shortest) - seconds(fastest) > NAVIGATION_MAX_EXTRA_SECONDS ? fastest : shortest;
}

@Injectable()
export class MapsService {
  private readonly key = process.env.GOOGLE_MAPS_SERVER_KEY;
  private readonly etaCache = new Map<string, { seconds: number; at: number }>();
  private readonly logger = new Logger(MapsService.name);
  private readonly lastFailureLog = new Map<string, number>();

  /**
   * Road travel time in seconds from each origin to the destination (Routes API computeRouteMatrix, SPEC §7).
   * Results are cached for 60 s by origin rounded to 3 decimals. An entry is null when Google has no answer,
   * so the caller can fall back to the straight-line estimate for that origin only.
   */
  async drivingEtas(origins: Coordinate[], destination: Coordinate, timeoutMs = 2_500): Promise<Array<number | null>> {
    const now = Date.now();
    const keyFor = (origin: Coordinate) => `${origin.lat.toFixed(3)},${origin.lng.toFixed(3)}>${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`;
    const result = origins.map((origin) => {
      const cached = this.etaCache.get(keyFor(origin));
      return cached && now - cached.at < 60_000 ? cached.seconds : null;
    });
    const missing = origins.map((origin, index) => ({ origin, index })).filter((item) => result[item.index] === null);
    if (!missing.length || !this.key) return result;
    try {
      const response = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.key,
          'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,condition',
        },
        body: JSON.stringify({
          origins: missing.map(({ origin }) => ({ waypoint: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } } })),
          destinations: [{ waypoint: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } } }],
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        await this.logGoogleFailure('Routes API (route matrix)', response);
        return result;
      }
      const elements = await response.json() as Array<{ originIndex?: number; duration?: string; condition?: string }>;
      for (const element of Array.isArray(elements) ? elements : []) {
        const item = missing[element.originIndex ?? 0];
        if (!item || element.condition !== 'ROUTE_EXISTS' || !element.duration) continue;
        const seconds = Math.max(60, Math.round(Number.parseFloat(element.duration.replace('s', ''))));
        if (!Number.isFinite(seconds)) continue;
        result[item.index] = seconds;
        this.etaCache.set(keyFor(item.origin), { seconds, at: now });
      }
      if (this.etaCache.size > 5_000) {
        for (const [key, value] of this.etaCache) if (now - value.at >= 60_000) this.etaCache.delete(key);
      }
    } catch (error) {
      // Timeouts and network errors fall back to the straight-line estimate.
      this.logFailure('Routes API (route matrix)', (error as Error).message);
    }
    return result;
  }

  async autocomplete(input: string, location?: Coordinate) {
    const query = input.trim();
    if (query.length < 3) return [];
    if (location) this.validateCoordinate(location, 'location');
    const key = this.requireKey();
    const response = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
      body: JSON.stringify({
        input: query,
        includedRegionCodes: ['ng'],
        locationRestriction: {
          rectangle: {
            low: { latitude: ABUJA_SERVICE_AREA.south, longitude: ABUJA_SERVICE_AREA.west },
            high: { latitude: ABUJA_SERVICE_AREA.north, longitude: ABUJA_SERVICE_AREA.east },
          },
        },
        origin: {
          latitude: location && isWithinAbujaServiceArea(location) ? location.lat : ABUJA_CENTER.latitude,
          longitude: location && isWithinAbujaServiceArea(location) ? location.lng : ABUJA_CENTER.longitude,
        },
      }),
      signal: AbortSignal.timeout(5_000),
    });
    const json = await this.readJson(response);
    const suggestions = (json.suggestions as Array<Record<string, unknown>> | undefined) ?? [];
    return suggestions.flatMap((item) => {
      const prediction = item.placePrediction as { placeId?: string; text?: { text?: string }; structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } } } | undefined;
      if (!prediction?.placeId || !prediction.text?.text) return [];
      return [{
        placeId: prediction.placeId,
        description: prediction.text.text,
        primaryText: prediction.structuredFormat?.mainText?.text ?? prediction.text.text,
        secondaryText: prediction.structuredFormat?.secondaryText?.text ?? '',
      }];
    });
  }

  async place(placeId: string) {
    if (!placeId?.trim()) throw new BadRequestException({ code: 'PLACE_ID_REQUIRED', message: 'Choose a location from the search results' });
    const key = this.requireKey();
    const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: {
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'id,formattedAddress,location,displayName',
      },
      signal: AbortSignal.timeout(5_000),
    });
    const json = await this.readJson(response) as { formattedAddress?: string; location?: { latitude?: number; longitude?: number }; displayName?: { text?: string } };
    if (!json.location || !Number.isFinite(json.location.latitude) || !Number.isFinite(json.location.longitude)) {
      throw new BadGatewayException({ code: 'PLACE_LOCATION_MISSING', message: 'The selected place has no usable location' });
    }
    const place = {
      placeId,
      address: json.formattedAddress ?? json.displayName?.text ?? 'Selected location',
      lat: json.location.latitude as number,
      lng: json.location.longitude as number,
    };
    this.assertInAbuja(place);
    return place;
  }

  async reverse(location: Coordinate) {
    this.validateCoordinate(location, 'location');
    this.assertInAbuja(location);
    const key = this.requireKey();
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('latlng', `${location.lat},${location.lng}`);
    url.searchParams.set('key', key);
    url.searchParams.set('region', 'ng');
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    const json = await this.readJson(response) as { status?: string; error_message?: string; results?: Array<{ formatted_address?: string; place_id?: string }> };
    if (json.status && json.status !== 'OK' && json.status !== 'ZERO_RESULTS') this.logFailure('Geocoding API', `${json.status}: ${json.error_message ?? ''}`);
    const first = json.results?.[0];
    return { lat: location.lat, lng: location.lng, address: first?.formatted_address ?? 'Dropped pin', placeId: first?.place_id ?? null };
  }

  /**
   * Road route between two points. Google returns up to three alternatives; which one is used depends on why:
   * - `PRICE` (towing quotes): the shortest distance, so traffic never makes a quote dearer.
   * - `NAVIGATION` (maps while driving): the shortest, unless it takes more than 20 minutes longer than the fastest.
   */
  async route(origin: Coordinate, destination: Coordinate, purpose: RoutePurpose = 'NAVIGATION') {
    this.validateCoordinate(origin, 'origin');
    this.validateCoordinate(destination, 'destination');
    const straight = (fallbackReason: string) => ({ distanceMeters: this.haversine(origin, destination), durationSeconds: null, points: [origin, destination], source: 'STRAIGHT_LINE', fallbackReason });
    const fallback = straight('NO_ROUTE');
    if (!this.key) {
      this.logFailure('Routes API (directions)', 'GOOGLE_MAPS_SERVER_KEY is not set');
      return straight('MAPS_KEY_MISSING');
    }
    try {
      const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.key,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
          travelMode: 'DRIVE',
          routingPreference: 'TRAFFIC_AWARE',
          computeAlternativeRoutes: true,
        }),
        signal: AbortSignal.timeout(6_000),
      });
      if (!response.ok) {
        const reason = await this.logGoogleFailure('Routes API (directions)', response);
        return straight(reason);
      }
      const json = await response.json() as { routes?: Array<{ distanceMeters?: number; duration?: string; polyline?: { encodedPolyline?: string } }> };
      const route = chooseRoute(json.routes ?? [], purpose);
      if (!route) return fallback;
      return {
        distanceMeters: route.distanceMeters ?? fallback.distanceMeters,
        durationSeconds: route.duration ? Math.round(Number.parseFloat(route.duration.replace('s', ''))) : null,
        points: route.polyline?.encodedPolyline ? this.decodePolyline(route.polyline.encodedPolyline) : fallback.points,
        source: 'GOOGLE_ROUTES',
      };
    } catch (error) {
      this.logFailure('Routes API (directions)', (error as Error).message);
      return straight('GOOGLE_UNREACHABLE');
    }
  }

  /** Reads Google's error body, logs why the call was refused, and returns a short reason code for the client. */
  private async logGoogleFailure(api: string, response: Response) {
    const body = await response.json().catch(() => ({})) as { error?: { status?: string; message?: string } };
    const status = body.error?.status ?? `HTTP_${response.status}`;
    this.logFailure(api, `${response.status} ${status}: ${body.error?.message ?? ''}`);
    return `GOOGLE_${status}`;
  }

  /**
   * Google failures fall back silently for the user (straight line, straight-line ETA), so the reason has to
   * reach the server log, or nobody notices that an API is not enabled for the key. At most once per 10 minutes
   * per API. Never logs the key.
   */
  private logFailure(api: string, detail: string) {
    const now = Date.now();
    if (now - (this.lastFailureLog.get(api) ?? 0) < 10 * 60_000) return;
    this.lastFailureLog.set(api, now);
    this.logger.warn(`${api} unavailable, using fallback: ${detail.slice(0, 300)}`);
  }

  private requireKey() {
    if (!this.key) throw new ServiceUnavailableException({ code: 'MAPS_NOT_CONFIGURED', message: 'Location search is temporarily unavailable. Use GPS or enter the address manually.' });
    return this.key;
  }

  private validateCoordinate(value: Coordinate | undefined, field: string) {
    if (!value || !Number.isFinite(value.lat) || !Number.isFinite(value.lng) || value.lat < -90 || value.lat > 90 || value.lng < -180 || value.lng > 180) {
      throw new BadRequestException({ code: 'INVALID_COORDINATE', message: `${field} must contain a valid latitude and longitude` });
    }
  }

  assertInAbuja(value: Coordinate) {
    if (!isWithinAbujaServiceArea(value)) {
      throw new BadRequestException({ code: 'OUTSIDE_ABUJA_SERVICE_AREA', message: ABUJA_SERVICE_AREA_ERROR });
    }
  }

  private async readJson(response: Response) {
    const json = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) throw new BadGatewayException({ code: 'MAPS_UPSTREAM_ERROR', message: 'Google Maps could not complete this location request' });
    return json;
  }

  private haversine(a: Coordinate, b: Coordinate) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return Math.round(6_371_000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)));
  }

  private decodePolyline(encoded: string) {
    const points: Coordinate[] = [];
    let index = 0;
    let lat = 0;
    let lng = 0;
    while (index < encoded.length) {
      const read = () => {
        let result = 0;
        let shift = 0;
        let byte: number;
        do {
          byte = encoded.charCodeAt(index++) - 63;
          result |= (byte & 0x1f) << shift;
          shift += 5;
        } while (byte >= 0x20 && index <= encoded.length);
        return result & 1 ? ~(result >> 1) : result >> 1;
      };
      lat += read();
      lng += read();
      points.push({ lat: lat / 1e5, lng: lng / 1e5 });
    }
    return points;
  }
}
