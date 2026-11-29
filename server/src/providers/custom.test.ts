import { describe, expect, it } from 'vitest';
import { CustomDeckProvider } from './custom';

describe('CustomDeckProvider', () => {
  it("turns the host's titles into cards", async () => {
    const cards = await new CustomDeckProvider().getCards({ customCards: ['Pizza', 'Walk'] });
    expect(cards).toEqual([
      { id: 'custom-0', title: 'Pizza', emoji: '✏️', tags: [], source: 'custom' },
      { id: 'custom-1', title: 'Walk', emoji: '✏️', tags: [], source: 'custom' },
    ]);
  });

  it('is empty until the host adds cards', async () => {
    expect(await new CustomDeckProvider().getCards({})).toEqual([]);
  });
});
