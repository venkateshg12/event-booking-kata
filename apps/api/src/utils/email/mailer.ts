export type Mail = { to: string; subject: string; text: string; html: string };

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
