import { Logger } from '@nestjs/common';
import { TermiiSmsProvider, toTermiiNumber } from '../src/auth/sms/termii-sms.provider';

describe('TermiiSmsProvider', () => {
  const originalEnv = { ...process.env };
  let fetchMock: jest.Mock;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    process.env.TERMII_API_KEY = 'termii-test-key';
    process.env.TERMII_SENDER_ID = 'RoadAid';
    process.env.TERMII_BASE_URL = 'https://termii.example.test/';
    process.env.OTP_TTL_SECONDS = '600';
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  const reply = (status: number, body: unknown) =>
    ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) }) as Response;

  it('normalises E.164 numbers to Termii international format', () => {
    expect(toTermiiNumber('+2348012345678')).toBe('2348012345678');
  });

  it('sends a documented dnd-channel request to the configured base URL', async () => {
    fetchMock.mockResolvedValue(reply(200, { code: 'ok', message_id: '1', message: 'Successfully Sent' }));

    await expect(new TermiiSmsProvider().sendOtp('+2348012345678', '123456')).resolves.toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://termii.example.test/api/sms/send');
    expect(JSON.parse(init.body)).toEqual({
      api_key: 'termii-test-key',
      to: '2348012345678',
      from: 'RoadAid',
      sms: 'Your RoadAid verification code is: 123456. Valid for 10 minutes. Do not share this code.',
      type: 'plain',
      channel: 'dnd',
    });
  });

  it('treats an HTTP 200 without code "ok" as a failure', async () => {
    fetchMock.mockResolvedValue(reply(200, { code: 'error', message: 'Insufficient balance' }));
    await expect(new TermiiSmsProvider().sendOtp('+2348012345678', '123456')).resolves.toBe(false);
  });

  it('returns false on HTTP errors and network failures', async () => {
    fetchMock.mockResolvedValueOnce(reply(401, { message: 'Invalid API key' }));
    await expect(new TermiiSmsProvider().sendOtp('+2348012345678', '123456')).resolves.toBe(false);

    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    await expect(new TermiiSmsProvider().sendOtp('+2348012345678', '123456')).resolves.toBe(false);
  });

  it('skips sending when the API key is missing', async () => {
    delete process.env.TERMII_API_KEY;
    await expect(new TermiiSmsProvider().sendOtp('+2348012345678', '123456')).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
