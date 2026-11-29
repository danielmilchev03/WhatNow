import type { ComboState } from '@whatnow/shared';

/** True once every combo deck has a pick: the plan for tonight is complete. */
export function isComboFinished(combo: ComboState | undefined): boolean {
  return combo !== undefined && combo.step >= combo.decks.length;
}
