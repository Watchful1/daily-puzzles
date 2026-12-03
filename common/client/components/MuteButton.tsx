import { saveSoundChoice } from '../api.ts';
import { useMuted } from '../hooks/useMuted.ts';
import { setMuted } from '../sound.ts';
import { Button } from './Button.tsx';

/**
 * Turns the game's sounds on and off. The choice is remembered on the device and, for a
 * logged-in player, on the server, so it follows them to their other devices.
 */
export const MuteButton = () => {
  const muted = useMuted();
  return (
    <Button
      size="compact"
      aria-label="Sound"
      aria-pressed={!muted}
      title={muted ? 'Sound is off' : 'Sound is on'}
      onClick={() => {
        setMuted(!muted);
        // The server refuses a logged-out visitor; the device still remembers.
        saveSoundChoice(!muted).catch(() => undefined);
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="mx-auto block"
      >
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.5z" fill="currentColor" />
        {muted ? (
          <path d="M16 9.500l5 5m0-5l-5 5" />
        ) : (
          <path d="M15.500 9a4.200 4.200 0 0 1 0 6m2.700-8.500a8 8 0 0 1 0 11" />
        )}
      </svg>
    </Button>
  );
};
