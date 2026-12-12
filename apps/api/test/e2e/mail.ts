import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Mail, Mailer } from '../../src/utils/email/mailer.js';

let counter = 0;

// A mailer for the browser tests: instead of sending, it saves every email as
// a JSON file in `dir`, where the tests read the activation link from.
// File names sort in sending order.
export function fileMailer(dir: string): Mailer {
  return {
    async send(mail: Mail) {
      await mkdir(dir, { recursive: true });
      counter += 1;
      // Dots and slashes in an address never reach the file name.
      const safe = mail.to.replace(/[^a-z0-9@-]/gi, '_');
      const name = `${String(Date.now())}-${String(counter).padStart(6, '0')}-${safe}.json`;
      await writeFile(join(dir, name), JSON.stringify(mail, null, 2));
    },
  };
}
