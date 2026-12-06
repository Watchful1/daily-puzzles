import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  markWalkthroughDone,
  readWalkthroughDone,
  WALKTHROUGH_DONE_KEY,
} from './walkthroughDone.ts';

void test('the first-visit flag reads as unseen and ignores writes when storage is unavailable', () => {
  // Node has no localStorage, so every access throws and must be swallowed.
  assert.equal(readWalkthroughDone(), false);
  assert.doesNotThrow(() => markWalkthroughDone());
  assert.equal(WALKTHROUGH_DONE_KEY, 'tern.walkthroughDone');
});

void test('the first-visit flag round-trips through working storage', () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  });
  try {
    assert.equal(readWalkthroughDone(), false);
    markWalkthroughDone();
    assert.equal(readWalkthroughDone(), true);
    assert.equal(store.get(WALKTHROUGH_DONE_KEY), '1');
  } finally {
    Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
