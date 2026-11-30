// The admin tool for trying the quilting patterns: a pattern chosen here is drawn on every quilt
// in place of the quilt's own, and each choice sews the quilting again so it can be watched.
import { useSyncExternalStore } from 'react';
import type { QuiltingPattern } from './quilting.ts';

export type PatternChoice = {
  /** The pattern to draw on every quilt, or null for each quilt's own. */
  pattern: QuiltingPattern | null;
  /** How many choices have been made; a quilt sews its quilting again when this changes. */
  count: number;
};

let choice: PatternChoice = { pattern: null, count: 0 };
const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Chooses the pattern for every quilt on screen, or gives each quilt its own back with null. */
export const choosePattern = (pattern: QuiltingPattern | null): void => {
  choice = { pattern, count: choice.count + 1 };
  for (const listener of listeners) listener();
};

/** The pattern chosen with the admin tool. */
export const usePatternChoice = (): PatternChoice =>
  useSyncExternalStore(
    subscribe,
    () => choice,
    () => choice
  );
