import { createContext, useContext } from 'react';
import type { Palette } from '../logic/palette.ts';
import { DEFAULT_PALETTE } from '../logic/palette.ts';

export type PaletteContextValue = {
  palette: Palette;
  /** Switches palette and remembers the choice in the browser. */
  choosePalette: (id: string) => void;
};

export const PaletteContext = createContext<PaletteContextValue>({
  palette: DEFAULT_PALETTE,
  choosePalette: () => undefined,
});

/** The active card palette and the function that changes it. */
export const usePalette = (): PaletteContextValue => useContext(PaletteContext);
