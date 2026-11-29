import { useMemo, useSyncExternalStore } from 'react';
import type { Size } from './useElementSize.ts';

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
};

// A string snapshot, so the store value is stable between renders until the size changes.
const snapshot = (): string => `${window.innerWidth}x${window.innerHeight}`;

/** The size of the post's web view (the window this page runs in), updated on resize. */
export const useViewport = (): Size => {
  const key = useSyncExternalStore(subscribe, snapshot);
  return useMemo(() => {
    const [width = '0', height = '0'] = key.split('x');
    return { width: Number(width), height: Number(height) };
  }, [key]);
};
