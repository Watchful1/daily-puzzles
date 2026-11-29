// Tab wrapping for dialogs.

/**
 * Which focusable element to move to when Tab or Shift+Tab is pressed inside a dialog, or null
 * to let the browser move focus normally. `current` is the index of the focused element in the
 * dialog's focusable list, or -1 when focus is elsewhere (such as on the dialog itself).
 */
export const wrapFocusIndex = (
  count: number,
  current: number,
  backwards: boolean
): number | null => {
  if (count <= 0) return null;
  if (backwards) return current <= 0 ? count - 1 : null;
  return current < 0 || current >= count - 1 ? 0 : null;
};
