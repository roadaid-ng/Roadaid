import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { chooseRoute, MapsService } from '../src/maps/maps.service';

describe('MapsService', () => {
  const previousKey = process.env.GOOGLE_MAPS_SERVER_KEY;
  afterEach(() => { process.env.GOOGLE_MAPS_SERVER_KEY = previousKey; });

  it('returns no suggestions for a query shorter than three characters without calling Google', async () => {
    delete process.env.GOOGLE_MAPS_SERVER_KEY;
    const service = new MapsService();
    await expect(service.autocomplete('ab')).resolves.toEqual([]);
  });

  it('fails clearly when search is requested without a server key', async () => {
    delete process.env.GOOGLE_MAPS_SERVER_KEY;
    const service = new MapsService();
    await expect(service.autocomplete('Wuse')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('uses a deterministic straight-line route when Google Routes is not configured', async () => {
    delete process.env.GOOGLE_MAPS_SERVER_KEY;
    const service = new MapsService();
    const route = await service.route({ lat: 9.0765, lng: 7.3986 }, { lat: 9.0865, lng: 7.3986 });
    expect(route.source).toBe('STRAIGHT_LINE');
    expect(route.distanceMeters).toBeGreaterThan(1_000);
    expect(route.points).toHaveLength(2);
  });

  it('says why the route is a straight line when Google refuses, and logs it without the key', async () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = 'secret-test-key';
    jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ error: { status: 'PERMISSION_DENIED', message: 'Routes API has not been used in project 123 or it is disabled.' } }),
    } as Response);
    const service = new MapsService();
    const warn = jest.spyOn((service as unknown as { logger: { warn: (m: string) => void } }).logger, 'warn').mockImplementation(() => undefined);
    const route = await service.route({ lat: 9.0765, lng: 7.3986 }, { lat: 9.0865, lng: 7.3986 });
    expect(route).toMatchObject({ source: 'STRAIGHT_LINE', fallbackReason: 'GOOGLE_PERMISSION_DENIED' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Routes API has not been used'));
    expect(warn.mock.calls[0][0]).not.toContain('secret-test-key');
    jest.restoreAllMocks();
  });

  describe('choosing between Google route alternatives', () => {
    const fast = { distanceMeters: 17_800, duration: '1500s' };
    const shortTenMinSlower = { distanceMeters: 11_000, duration: '2100s' };
    const shortHalfHourSlower = { distanceMeters: 10_000, duration: '3400s' };

    it('prices with the shortest route even when it is much slower', () => {
      expect(chooseRoute([fast, shortHalfHourSlower], 'PRICE')).toBe(shortHalfHourSlower);
    });

    it('navigates on the shortest route when it is up to 20 minutes slower', () => {
      expect(chooseRoute([fast, shortTenMinSlower], 'NAVIGATION')).toBe(shortTenMinSlower);
      expect(chooseRoute([fast, { distanceMeters: 11_000, duration: '2700s' }], 'NAVIGATION')).toMatchObject({ duration: '2700s' });
    });

    it('navigates on the fastest route when the shortest is more than 20 minutes slower', () => {
      expect(chooseRoute([fast, shortHalfHourSlower], 'NAVIGATION')).toBe(fast);
    });

    it('asks Google for alternatives and returns the chosen route', async () => {
      process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
      const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: true, json: async () => ({ routes: [fast, shortHalfHourSlower] }) } as Response);
      const route = await new MapsService().route({ lat: 9.013, lng: 7.463 }, { lat: 9.087, lng: 7.425 }, 'PRICE');
      expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toMatchObject({ computeAlternativeRoutes: true });
      expect(route).toMatchObject({ distanceMeters: 10_000, durationSeconds: 3400, source: 'GOOGLE_ROUTES' });
      jest.restoreAllMocks();
    });
  });

  it('ranks with road travel times from the Routes matrix and caches them for a minute', async () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { originIndex: 1, destinationIndex: 0, duration: '412s', condition: 'ROUTE_EXISTS' },
        { originIndex: 0, destinationIndex: 0, condition: 'ROUTE_NOT_FOUND' },
      ],
    } as Response);
    const service = new MapsService();
    const pickup = { lat: 9.07, lng: 7.48 };
    const origins = [{ lat: 9.06, lng: 7.47 }, { lat: 9.09, lng: 7.49 }];
    await expect(service.drivingEtas(origins, pickup)).resolves.toEqual([null, 412]);
    expect(fetchMock.mock.calls[0][0]).toBe('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix');
    // The cached origin is not requested again; only the unanswered one is.
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) } as Response);
    await expect(service.drivingEtas(origins, pickup)).resolves.toEqual([null, 412]);
    expect(JSON.parse(fetchMock.mock.calls[1][1]?.body as string).origins).toHaveLength(1);
    fetchMock.mockRestore();
  });

  it('returns no road ETAs without a server key so dispatch uses the straight-line fallback', async () => {
    delete process.env.GOOGLE_MAPS_SERVER_KEY;
    const fetchMock = jest.spyOn(global, 'fetch');
    await expect(new MapsService().drivingEtas([{ lat: 9.06, lng: 7.47 }], { lat: 9.07, lng: 7.48 })).resolves.toEqual([null]);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockRestore();
  });

  it('sends a hard Abuja rectangle restriction to Places autocomplete', async () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ suggestions: [] }),
    } as Response);
    const service = new MapsService();
    await service.autocomplete('Wuse');
    const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
    expect(body.locationRestriction.rectangle).toEqual({
      low: { latitude: 8.88, longitude: 7.2 },
      high: { latitude: 9.25, longitude: 7.62 },
    });
    expect(body.locationBias).toBeUndefined();
    fetchMock.mockRestore();
  });

  it('rejects reverse geocoding outside the Abuja service area before calling Google', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');
    const service = new MapsService();
    await expect(service.reverse({ lat: 6.5244, lng: 3.3792 })).rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockRestore();
  });

  it('rejects a resolved Google place outside the Abuja service area', async () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ formattedAddress: 'Lagos', location: { latitude: 6.5244, longitude: 3.3792 } }),
    } as Response);
    const service = new MapsService();
    await expect(service.place('outside-place')).rejects.toBeInstanceOf(BadRequestException);
    fetchMock.mockRestore();
  });
});
