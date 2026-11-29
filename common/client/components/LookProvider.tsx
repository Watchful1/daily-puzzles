import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { LookContextValue } from '../hooks/useLook.ts';
import { LookContext } from '../hooks/useLook.ts';
import type { Look } from '../logic/looks.ts';
import { readStoredLookId, storeLookId } from '../logic/looks.ts';
import { lookKitById, useKit } from '../kit.ts';

/**
 * Holds the active look, one of the app's looks, starting from the one stored in the browser (or
 * the app's first look when nothing usable is stored). A change applies at once
 * and touches no game state. When the view becomes visible or focused again it re-reads the stored
 * choice, so a change made in another open copy of the post shows up.
 */
export const LookProvider = ({ children }: { children: ReactNode }) => {
  const kit = useKit();
  const [look, setLook] = useState<Look>(
    () => lookKitById(kit, readStoredLookId()).look
  );

  useEffect(() => {
    const resync = () => {
      if (document.visibilityState !== 'visible') return;
      const stored = readStoredLookId();
      if (stored !== null) setLook(lookKitById(kit, stored).look);
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    window.addEventListener('storage', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('focus', resync);
      window.removeEventListener('storage', resync);
    };
  }, [kit]);

  const value = useMemo<LookContextValue>(
    () => ({
      look,
      chooseLook: (id) => {
        const next = lookKitById(kit, id).look;
        storeLookId(next.id);
        setLook(next);
      },
    }),
    [look, kit]
  );

  return <LookContext value={value}>{children}</LookContext>;
};
