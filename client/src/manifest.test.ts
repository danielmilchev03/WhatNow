import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const CLIENT_DIR = join(import.meta.dirname, '..');
const manifest = JSON.parse(
  readFileSync(join(CLIENT_DIR, 'public', 'manifest.webmanifest'), 'utf8'),
) as {
  name: string;
  start_url: string;
  display: string;
  icons: { src: string; purpose?: string }[];
};
const html = readFileSync(join(CLIENT_DIR, 'index.html'), 'utf8');

describe('web app manifest', () => {
  it('describes an installable standalone app', () => {
    expect(manifest.name).toBe('WhatNow?');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
  });

  it('has an icon for any shape and a maskable one, and every icon file exists', () => {
    expect(manifest.icons.some((i) => (i.purpose ?? 'any') === 'any')).toBe(true);
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      expect(existsSync(join(CLIENT_DIR, 'public', icon.src)), icon.src).toBe(true);
    }
  });

  it('has the PNG sizes Android and iOS need', () => {
    const sizes = manifest.icons.map((i) => (i as { sizes?: string }).sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(existsSync(join(CLIENT_DIR, 'public', 'apple-touch-icon.png'))).toBe(true);
    expect(html).toContain('href="/apple-touch-icon.png"');
  });

  it('is linked from index.html', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
  });
});

describe('attribution assets', () => {
  it('ships the TMDB logo the About screen shows', () => {
    expect(existsSync(join(CLIENT_DIR, 'public', 'tmdb-logo.svg'))).toBe(true);
  });
});
