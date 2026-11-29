import { createContext, useContext } from 'react';
import type { Look, LookId } from '../logic/looks.ts';
import { DEFAULT_LOOK } from '../logic/looks.ts';

export type LookContextValue = {
  look: Look;
  /** Switches look and remembers the choice in the browser. */
  chooseLook: (id: LookId) => void;
};

export const LookContext = createContext<LookContextValue>({
  look: DEFAULT_LOOK,
  chooseLook: () => undefined,
});

/** The active look and the function that changes it. */
export const useLook = (): LookContextValue => useContext(LookContext);
