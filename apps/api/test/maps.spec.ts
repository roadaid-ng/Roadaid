import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { MapsService } from '../src/maps/maps.service';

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
