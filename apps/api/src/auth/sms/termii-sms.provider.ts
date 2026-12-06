import { Injectable, Logger } from '@nestjs/common';
import { SmsProvider } from './sms.interface';

/**
 * Termii Messaging API (https://developers.termii.com/messaging-api).
 *
 * - Base URL is per account and shown on the Termii dashboard (TERMII_BASE_URL).
 * - OTPs MUST use the `dnd` channel: `generic` is promotional, is not delivered to
 *   DND numbers, is time-restricted on MTN (8PM-8AM WAT) and can get the sender ID blocked.
 * - `to` is international format without `+`, spaces or symbols (e.g. 2348012345678).
 * - Success is `{ "code": "ok", ... }` in the response body, not just HTTP 200.
 */
export const TERMII_DEFAULT_BASE_URL = 'https://api.ng.termii.com';
const REQUEST_TIMEOUT_MS = 10_000;

export function toTermiiNumber(phone: string): string {
  return phone.replace(/\D/g, '');
}

@Injectable()
export class TermiiSmsProvider implements SmsProvider {
  private readonly logger = new Logger(TermiiSmsProvider.name);

  async sendOtp(phone: string, code: string): Promise<boolean> {
    const apiKey = process.env.TERMII_API_KEY;
    const senderId = process.env.TERMII_SENDER_ID || 'RoadAid';
    const baseUrl = (process.env.TERMII_BASE_URL || TERMII_DEFAULT_BASE_URL).replace(/\/+$/, '');
    const ttlMinutes = Math.max(1, Math.round(Number(process.env.OTP_TTL_SECONDS || 600) / 60));

    if (!apiKey) {
      this.logger.warn('TERMII_API_KEY is not set. Termii SMS skipped.');
      return false;
    }

    const to = toTermiiNumber(phone);
    const maskedPhone = to.length > 7 ? `${to.slice(0, 5)}****${to.slice(-4)}` : '***';

    try {
      this.logger.log(`Sending Termii OTP to ${maskedPhone}...`);

      const response = await fetch(`${baseUrl}/api/sms/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          to,
          from: senderId,
          sms: `Your RoadAid verification code is: ${code}. Valid for ${ttlMinutes} minutes. Do not share this code.`,
          type: 'plain',
          channel: 'dnd',
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const text = await response.text();
      let body: { code?: string; message?: string; message_id?: string } = {};
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        // Non-JSON body; handled below as a failure.
      }

      if (!response.ok || body.code !== 'ok') {
        this.logger.error(
          `Termii SMS to ${maskedPhone} failed (HTTP ${response.status}): ${body.message ?? text.slice(0, 200)}`,
        );
        return false;
      }

      this.logger.log(`Termii OTP accepted for ${maskedPhone} (message_id ${body.message_id ?? 'n/a'})`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to send SMS via Termii to ${maskedPhone}`, error as Error);
      return false;
    }
  }
}
