import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fileMailer } from './mail.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'e2e-mail-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const mail = (to: string, text = 'hello') => ({
  to,
  subject: 'Activate your account',
  text,
  html: `<p>${text}</p>`,
});

// The browser tests cannot read an inbox, so the end-to-end API writes each
// email to a file instead of sending it, and the tests read the link from there.
describe('fileMailer', () => {
  it('writes each email to its own JSON file, with the recipient, subject and text', async () => {
    await fileMailer(dir).send(
      mail('newbie@example.com', 'Open http://localhost:4173/auth/verify/abc'),
    );

    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    const saved = JSON.parse(await readFile(join(dir, files[0]!), 'utf8'));
    expect(saved).toMatchObject({
      to: 'newbie@example.com',
      subject: 'Activate your account',
      text: 'Open http://localhost:4173/auth/verify/abc',
    });
  });

  it('keeps every email: two to the same address are two files, in the order they were sent', async () => {
    const mailer = fileMailer(dir);

    await mailer.send(mail('newbie@example.com', 'first'));
    await mailer.send(mail('newbie@example.com', 'second'));

    const files = (await readdir(dir)).sort();
    expect(files).toHaveLength(2);
    const texts = await Promise.all(
      files.map(async (file) => JSON.parse(await readFile(join(dir, file), 'utf8')).text),
    );
    expect(texts).toEqual(['first', 'second']);
  });

  it('creates the folder if it is missing, and never writes outside it for odd addresses', async () => {
    const inner = join(dir, 'not-yet');

    await fileMailer(inner).send(mail('../../evil@example.com'));

    const files = await readdir(inner);
    expect(files).toHaveLength(1);
    expect(files[0]).not.toContain('/');
    expect(files[0]).not.toContain('..');
  });
});
