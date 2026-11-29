import { describe, expect, it } from 'vitest';
import { toggleTag } from './tags';

describe('toggleTag', () => {
  it('adds a tag that is not selected', () => {
    expect(toggleTag(['drama'], 'comedy')).toEqual(['drama', 'comedy']);
  });

  it('removes a tag that is selected', () => {
    expect(toggleTag(['drama', 'comedy'], 'drama')).toEqual(['comedy']);
  });
});
