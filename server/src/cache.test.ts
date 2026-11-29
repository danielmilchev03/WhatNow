import { describe, expect, it, vi } from 'vitest';
import { TtlCache } from './cache';

describe('TtlCache', () => {
  it('reuses a value until it expires', async () => {
    let now = 0;
    const cache = new TtlCache<number>(1000, () => now);
    const load = vi.fn(async () => now);

    expect(await cache.getOrLoad('k', load)).toBe(0);
    now = 999;
    expect(await cache.getOrLoad('k', load)).toBe(0);
    expect(load).toHaveBeenCalledTimes(1);

    now = 1000;
    expect(await cache.getOrLoad('k', load)).toBe(1000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight request between concurrent callers', async () => {
    const cache = new TtlCache<string>(1000);
    const load = vi.fn(async () => 'v');
    await Promise.all([cache.getOrLoad('k', load), cache.getOrLoad('k', load)]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('does not cache failures', async () => {
    const cache = new TtlCache<string>(1000);
    await expect(cache.getOrLoad('k', () => Promise.reject(new Error('down')))).rejects.toThrow();
    expect(await cache.getOrLoad('k', async () => 'ok')).toBe('ok');
  });

  it('keeps keys apart', async () => {
    const cache = new TtlCache<string>(1000);
    expect(await cache.getOrLoad('a', async () => 'A')).toBe('A');
    expect(await cache.getOrLoad('b', async () => 'B')).toBe('B');
  });
});
