// The admin tools for trying how a quilt is finished. A quilting pattern chosen here is drawn on
// every quilt in place of the quilt's own, and each choice sews the quilting again so it can be
// watched. The flick chosen here is the wave that runs through the next finished quilt.
import { useSyncExternalStore } from 'react';
import type { QuiltingPattern } from './quilting.ts';

/**
 * How a finished quilt is flicked: `cloth` sends a smooth wave through thin slices of it, and
 * `tiles` lifts it a strip of blocks at a time.
 */
export type Flick = 'cloth' | 'tiles';
export const FLICKS: readonly Flick[] = ['cloth', 'tiles'];

export type PatternChoice = {
  /** The pattern to draw on every quilt, or null for each quilt's own. */
  pattern: QuiltingPattern | null;
  /** How many choices have been made; a quilt sews its quilting again when this changes. */
  count: number;
  flick: Flick;
};

let choice: PatternChoice = { pattern: null, count: 0, flick: 'cloth' };
const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Chooses the pattern for every quilt on screen, or gives each quilt its own back with null. */
export const choosePattern = (pattern: QuiltingPattern | null): void => {
  choice = { ...choice, pattern, count: choice.count + 1 };
  for (const listener of listeners) listener();
};

/** Chooses how the next finished quilt is flicked. */
export const chooseFlick = (flick: Flick): void => {
  choice = { ...choice, flick };
  for (const listener of listeners) listener();
};

/** What has been chosen with the admin tools. */
export const usePatternChoice = (): PatternChoice =>
  useSyncExternalStore(
    subscribe,
    () => choice,
    () => choice
  );
