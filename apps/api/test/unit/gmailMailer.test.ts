import { describe, expect, it, vi } from 'vitest';

import { gmailMailer } from '../../src/utils/email/gmailMailer.js';
import { MailerError } from '../../src/utils/email/mailer.js';

const config = {
  clientId: 'id',
  clientSecret: 'secret',
  refreshToken: 'refresh',
  sender: 'sender@example.com',
};
const mail = { to: 'asha@example.com', subject: 'Hello', text: 'Hi', html: '<p>Hi</p>' };

describe('gmailMailer', () => {
  it('gets an access token, then sends the email with it', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'access' }))
      .mockResolvedValueOnce(Response.json({ id: '1' }));

    await gmailMailer(config, request).send(mail);

    const [url, options] = request.mock.calls[1]!;
    expect(url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer access' });

    const { raw } = JSON.parse(String(options?.body));
    const message = Buffer.from(raw, 'base64url').toString();
    expect(message).toContain('From: Seatwise <sender@example.com>');
    expect(message).toContain('To: asha@example.com');
    expect(message).toContain('Subject: Hello');
  });

  it('fails clearly when Google refuses the refresh token', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 400 }));

    await expect(gmailMailer(config, request).send(mail)).rejects.toThrow('refresh token');
  });
});

// backend/background-jobs §5: the email worker tells a failure to retry (429, 5xx) from
// one that never will work (400) by the status Gmail answered with.
describe('gmailMailer: failures carry the status', () => {
  const sending = (status: number) =>
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'access' }))
      .mockResolvedValueOnce(new Response('', { status }));

  it.each([400, 429, 503])(
    'throws a MailerError with status %i when Gmail refuses',
    async (status) => {
      const error = await gmailMailer(config, sending(status))
        .send(mail)
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(MailerError);
      expect(error).toMatchObject({ status });
    },
  );

  // A broken refresh token is a setup problem: retried while it is fixed,
  // never dropped as if the address were bad.
  it('gives no send status when the refresh token is refused', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 400 }));

    const error = await gmailMailer(config, request)
      .send(mail)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MailerError);
    expect((error as MailerError).status).toBeUndefined();
  });
});

describe('gmailMailer: the subject header', () => {
  const sentMessage = async (subject: string) => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'access' }))
      .mockResolvedValueOnce(Response.json({ id: '1' }));
    await gmailMailer(config, request).send({ ...mail, subject });
    const { raw } = JSON.parse(String(request.mock.calls[1]![1]?.body));
    return Buffer.from(raw, 'base64url').toString();
  };

  it('encodes a subject that is not plain ASCII (RFC 2047)', async () => {
    const message = await sentMessage('Booking confirmed: Café ₹');

    const encoded = /^Subject: =\?UTF-8\?B\?([^?]+)\?=$/m.exec(message)?.[1];
    expect(encoded).toBeDefined();
    expect(Buffer.from(encoded!, 'base64').toString('utf8')).toBe('Booking confirmed: Café ₹');
  });

  it('never lets a line break in the subject start another header', async () => {
    const message = await sentMessage('Hello\r\nBcc: everyone@example.com');

    expect(message).not.toMatch(/^Bcc:/m);
  });
});
