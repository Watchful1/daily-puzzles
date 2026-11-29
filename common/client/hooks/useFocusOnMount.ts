import { useEffect, useRef } from 'react';

/**
 * Moves keyboard and screen-reader focus to an element when it mounts. Attach the returned ref to
 * a heading with `tabIndex={-1}` so a screen change does not leave focus on the page body.
 */
export const useFocusOnMount = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
};
