// Rules for applying a GET /api/init refresh without losing terns the server already confirmed.
import type { TernIds } from '../../shared/api.ts';
import { ternKey } from '../../shared/cards.ts';
import type { FoundList } from './gameState.ts';

/**
 * Adds the terns in `incoming` that `confirmed` does not have yet, keeping order and each tern's
 * split time from the list it first appeared in.
 */
export const addConfirmed = (
  confirmed: FoundList,
  incoming: FoundList
): { found: TernIds[]; foundAtMs: (number | null)[] } => {
  const found = [...confirmed.found];
  const foundAtMs = found.map((_, i) => confirmed.foundAtMs[i] ?? null);
  const seen = new Set(found.map(ternKey));
  incoming.found.forEach((tern, i) => {
    const key = ternKey(tern);
    if (seen.has(key)) return;
    found.push(tern);
    foundAtMs.push(incoming.foundAtMs[i] ?? null);
    seen.add(key);
  });
  return { found, foundAtMs };
};

export type RefreshInput = {
  /** The count of applied guess responses when the refresh request started. */
  appliedAtStart: number;
  /** The count of applied guess responses now. */
  appliedNow: number;
  /** The terns the refresh response reported, with their split times. */
  refresh: FoundList;
  /** Every tern a guess response has confirmed so far, with its split time. */
  confirmed: FoundList;
};

export type RefreshDecision =
  { kind: 'discard' } | { kind: 'apply'; server: FoundList };

/**
 * A refresh is stale if a guess response was applied after it started, because the guess response
 * is newer. Otherwise it is applied, but it never drops a tern a guess response confirmed.
 */
export const decideRefresh = (input: RefreshInput): RefreshDecision =>
  input.appliedNow !== input.appliedAtStart
    ? { kind: 'discard' }
    : {
        kind: 'apply',
        server: addConfirmed(input.refresh, input.confirmed),
      };
