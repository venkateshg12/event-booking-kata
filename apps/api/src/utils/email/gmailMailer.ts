import { MailerError, type Mail, type Mailer } from './mailer.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

type GmailConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  sender: string;
};

const base64 = (value: string) => Buffer.from(value, 'utf8').toString('base64');

// Email lines must stay short, so the encoded body is wrapped at 76 characters.
const part = (type: string, content: string) =>
  [
    `Content-Type: ${type}; charset="UTF-8"`,
    'Content-Transfer-Encoding: base64',
    '',
    base64(content).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');

// A header is one line: a line break in a value would start a header of its
// own (such as "Bcc:"), so each one becomes a space.
const headerValue = (value: string) => value.replace(/[\r\n]+/g, ' ');

// A subject with anything but plain ASCII (an event name in Hindi, "₹") is
// sent as an RFC 2047 encoded word.
const subjectHeader = (subject: string) => {
  const line = headerValue(subject);
  return /^[\x20-\x7e]*$/.test(line) ? line : `=?UTF-8?B?${base64(line)}?=`;
};

// Gmail wants the whole email as one base64url string.
export const toRawMessage = (from: string, { to, subject, text, html }: Mail) => {
  const boundary = 'mail-part';
  const message = [
    `From: Seatwise <${headerValue(from)}>`,
    `To: ${headerValue(to)}`,
    `Subject: ${subjectHeader(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    part('text/plain', text),
    `--${boundary}`,
    part('text/html', html),
    `--${boundary}--`,
  ].join('\r\n');

  return Buffer.from(message, 'utf8').toString('base64url');
};

// Sends through the Gmail API over HTTPS. `request` is replaced in tests.
export const gmailMailer = (config: GmailConfig, request: typeof fetch = fetch): Mailer => {
  // The refresh token is long-lived. Google swaps it for a short access token.
  const getAccessToken = async () => {
    const res = await request(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
      }),
    });
    // No status: a broken setup is tried again while it is fixed.
    if (!res.ok) throw new MailerError(`Gmail refused the refresh token (${res.status})`);
    const { access_token } = (await res.json()) as { access_token: string };
    return access_token;
  };

  return {
    async send(mail) {
      const res = await request(SEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await getAccessToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: toRawMessage(config.sender, mail) }),
      });
      if (!res.ok) {
        throw new MailerError(`Gmail could not send the email (${res.status})`, res.status);
      }
    },
  };
};
