import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { PaletteContextValue } from '../hooks/usePalette.ts';
import { PaletteContext } from '../hooks/usePalette.ts';
import type { Palette } from '../logic/palette.ts';
import {
  paletteById,
  readStoredPaletteId,
  storePaletteId,
} from '../logic/palette.ts';

/**
 * Holds the active card palette, starting from the one stored in the browser. When the view
 * becomes visible or focused again it re-reads the stored choice, so a change made in another open
 * copy of the post shows up.
 */
export const PaletteProvider = ({ children }: { children: ReactNode }) => {
  const [palette, setPalette] = useState<Palette>(() =>
    paletteById(readStoredPaletteId())
  );

  useEffect(() => {
    const resync = () => {
      if (document.visibilityState !== 'visible') return;
      const stored = readStoredPaletteId();
      if (stored !== null) setPalette(paletteById(stored));
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    window.addEventListener('storage', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
      window.removeEventListener('storage', resync);
    };
  }, []);

  const value = useMemo<PaletteContextValue>(
    () => ({
      palette,
      choosePalette: (id) => {
        const next = paletteById(id);
        storePaletteId(next.id);
        setPalette(next);
      },
    }),
    [palette]
  );

  return <PaletteContext value={value}>{children}</PaletteContext>;
};
