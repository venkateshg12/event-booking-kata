export type Mail = { to: string; subject: string; text: string; html: string };

// A send that failed. `status` is the HTTP status the provider answered
// with, so the email job can tell "try again" (429, 5xx) from "never"
// (other 4xx). No status: nothing was answered, or the setup is broken.
export class MailerError extends Error {
  override name = 'MailerError';

  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

// An interface, so tests never send real email.
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

// Used when Gmail isn't set up: the link shows up in the terminal.
export const consoleMailer: Mailer = {
  async send({ to, subject, text }) {
    console.log(`\n[email to ${to}] ${subject}\n${text}\n`);
  },
};
