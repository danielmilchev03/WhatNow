import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DECK_IDS, DECK_UNAVAILABLE_REASONS, ERROR_CODES } from '@whatnow/shared';
import bg from './bg.json';
import en from './en.json';

const SRC_DIR = join(import.meta.dirname, '..');

function hasKey(key: string): boolean {
  const parts = key.split('.');
  const last = parts.pop()!;
  let node: unknown = en;
  for (const part of parts) {
    if (typeof node !== 'object' || node === null) return false;
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== 'object' || node === null) return false;
  const obj = node as Record<string, unknown>;
  // Plural keys are stored as key_one / key_other.
  return typeof obj[last] === 'string' || typeof obj[`${last}_other`] === 'string';
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('en.json', () => {
  it('has every key used with a literal t() call', () => {
    const missing: string[] = [];
    for (const file of sourceFiles(SRC_DIR)) {
      const source = readFileSync(file, 'utf8');
      for (const [, key] of source.matchAll(/\bt\(\s*'([^'`$]+)'/g)) {
        if (key && !hasKey(key)) missing.push(`${key} (${file})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('has a message for every error code', () => {
    expect(ERROR_CODES.filter((code) => !hasKey(`errors.${code}`))).toEqual([]);
  });

  it('has a name for every deck', () => {
    expect(DECK_IDS.filter((id) => !hasKey(`decks.${id}`))).toEqual([]);
  });

  it('explains every reason a deck can be unavailable', () => {
    for (const reason of DECK_UNAVAILABLE_REASONS) {
      expect(hasKey(`home.deckUnavailable.${reason}`), reason).toBe(true);
    }
  });
});

/** Every leaf as [path, value]. */
function leaves(node: unknown, prefix = ''): [string, string][] {
  if (typeof node === 'string') return [[prefix, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
    leaves(v, prefix ? `${prefix}.${k}` : k),
  );
}

const placeholders = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe('bg.json', () => {
  const enLeaves = new Map(leaves(en));
  const bgLeaves = new Map(leaves(bg));

  it('has exactly the same keys as en.json', () => {
    expect([...bgLeaves.keys()].sort()).toEqual([...enLeaves.keys()].sort());
  });

  it('uses the same {{placeholders}} as English', () => {
    for (const [key, text] of enLeaves) {
      expect(placeholders(bgLeaves.get(key) ?? ''), key).toEqual(placeholders(text));
    }
  });
});
