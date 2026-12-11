import { describe, expect, it, vi } from 'vitest';

import { gmailMailer } from '../../src/utils/email/gmailMailer.js';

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
    expect(message).toContain('From: sender@example.com');
    expect(message).toContain('To: asha@example.com');
    expect(message).toContain('Subject: Hello');
  });

  it('fails clearly when Google refuses the refresh token', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 400 }));

    await expect(gmailMailer(config, request).send(mail)).rejects.toThrow('refresh token');
  });
});
