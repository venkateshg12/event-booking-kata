import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Audit problem 16: the build warned that its one JavaScript file was over
// 500 kB. A guest downloaded all of it, every library included, before
// seeing an event, and any change to the app's own code made every browser
// download all of it again. This builds the app for real and checks the files.
const KB = 1000; // Vite's chunkSizeWarningLimit counts in kB of 1,000 bytes
const VITE_WARNING_LIMIT = 500 * KB;
// The app's own entry file: small, so a deploy changes little.
const ENTRY_LIMIT = 100 * KB;
// What a guest downloads before the events page shows (gzip). It was 222 kB:
// this stops it growing unnoticed.
const FIRST_LOAD_GZIP_LIMIT = 230 * 1024;

const root = join(import.meta.dirname, '..');
let outDir: string;
let assets: string;
let entry: string;

const js = () => readdirSync(assets).filter((file) => file.endsWith('.js'));
const size = (file: string) => readFileSync(join(assets, file)).length;

// The entry and every file it imports statically: what the first page needs.
const firstLoad = () => {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const code = readFileSync(join(assets, file), 'utf8');
    for (const [, imported] of code.matchAll(
      /import\s*(?:[\w${}\s,*]+from\s*)?["']\.\/([^"']+\.js)["']/g,
    )) {
      visit(imported!);
    }
  };
  visit(entry);
  return [...seen];
};

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'web-bundle-'));
  // Vitest sets NODE_ENV=test, which would build React's development code:
  // build as `pnpm build` does.
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await build({
      root,
      mode: 'production',
      logLevel: 'silent',
      build: { outDir, emptyOutDir: true },
    });
  } finally {
    process.env.NODE_ENV = nodeEnv;
  }
  assets = join(outDir, 'assets');
  const html = readFileSync(join(outDir, 'index.html'), 'utf8');
  entry = /<script[^>]+src="\/assets\/([^"]+\.js)"/.exec(html)![1]!;
}, 120_000);

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

describe('the production bundle', () => {
  it(`has no JavaScript file over Vite's ${VITE_WARNING_LIMIT / KB} kB warning`, () => {
    const big = js()
      .filter((file) => size(file) > VITE_WARNING_LIMIT)
      .map((file) => `${file}: ${Math.round(size(file) / KB)} kB`);

    expect(big).toEqual([]);
  });

  it('keeps the libraries out of the entry file, so a deploy changes a small file', () => {
    expect(size(entry)).toBeLessThan(ENTRY_LIMIT);
    expect(firstLoad().length).toBeGreaterThan(1);
  });

  it(`asks a guest for at most ${FIRST_LOAD_GZIP_LIMIT / 1024} kB (gzip) before the events page`, () => {
    const gzip = firstLoad().reduce(
      (total, file) => total + gzipSync(readFileSync(join(assets, file))).length,
      0,
    );

    expect(gzip).toBeLessThan(FIRST_LOAD_GZIP_LIMIT);
  });

  it('still loads the admin and login pages only when they are opened', () => {
    const first = firstLoad().join(' ');

    expect(first).not.toMatch(/ManageEventsPage|LoginPage|RegisterPage/);
    expect(js().some((file) => file.startsWith('ManageEventsPage'))).toBe(true);
  });
});
