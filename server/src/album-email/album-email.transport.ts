import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

export interface AlbumMail {
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class AlbumEmailTransport {
  constructor(@Inject(ENV) private readonly env: Env) {}

  get origin(): string | undefined {
    return this.env.ALBUM_EMAIL_ORIGIN;
  }

  async send(message: AlbumMail, key: string): Promise<'sent' | 'retry' | 'failed'> {
    const { RESEND_API_KEY: token, ALBUM_EMAIL_FROM: from } = this.env;
    if (!token || !from) return 'retry';
    try {
      const result = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `album-email/${key}`,
        },
        body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text }),
        signal: AbortSignal.timeout(8_000),
      });
      await result.body?.cancel();
      if (result.ok) return 'sent';
      return result.status >= 500 || result.status === 429 || result.status === 409 ? 'retry' : 'failed';
    } catch {
      return 'retry';
    }
  }
}
