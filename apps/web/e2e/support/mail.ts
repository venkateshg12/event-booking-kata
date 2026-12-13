import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect } from '@playwright/test';

import { MAIL_DIR } from './env';

type Mail = { to: string; subject: string; text: string };

const emailsTo = (address: string): Mail[] => {
  try {
    return readdirSync(MAIL_DIR)
      .sort()
      .map((file) => JSON.parse(readFileSync(join(MAIL_DIR, file), 'utf8')) as Mail)
      .filter((mail) => mail.to === address);
  } catch {
    return []; // the folder does not exist until the first email
  }
};

// The link in the newest email to `address` (activation or reset). Waits for
// it to arrive: the API sends it a moment after the page shows its message.
export async function linkFromEmail(address: string) {
  await expect
    .poll(() => emailsTo(address).length, { message: `an email to ${address}` })
    .toBeGreaterThan(0);
  const mail = emailsTo(address).at(-1)!;
  const link = /https?:\/\/\S+/.exec(mail.text)?.[0];
  if (!link) throw new Error(`No link in the email to ${address}`);
  return link;
}

// The newest email to `address` whose subject is `subject`. Waits for it:
// booking emails go out from the background jobs, a moment after the reply.
export async function emailWithSubject(address: string, subject: string) {
  await expect
    .poll(() => emailsTo(address).some((mail) => mail.subject === subject), {
      message: `an email "${subject}" to ${address}`,
      timeout: 15_000,
    })
    .toBe(true);
  return emailsTo(address)
    .filter((mail) => mail.subject === subject)
    .at(-1)!;
}
