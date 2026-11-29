import { useId } from 'react';
import { useLook } from '../hooks/useLook.ts';
import { useKit } from '../kit.ts';
import { PaletteSwitch } from './PaletteSwitch.tsx';

type LookSwitchProps = {
  /** Smaller previews, for a view with little height. */
  compact?: boolean;
  /** Show the card colours under the choice. */
  withPalette?: boolean;
};

/**
 * "Look": one radio per look the app offers, each with a tiny preview, the current one outlined
 * and ticked. The radios are native inputs (arrow keys move the choice) drawn as tiles at least
 * 44 px tall. An app with one look shows no radios. The Classic / Sunset colour choice sits
 * underneath for a look that draws in the chosen palette.
 */
export const LookSwitch = ({
  compact = false,
  withPalette = true,
}: LookSwitchProps) => {
  const { look, chooseLook } = useLook();
  const { looks } = useKit();
  const groupName = useId();
  const labelId = useId();
  const previewHeight = compact ? 20 : 28;
  return (
    <div className="flex flex-col gap-2">
      {looks.length > 1 && (
        <div
          role="radiogroup"
          aria-labelledby={labelId}
          className="flex flex-col gap-1"
        >
          <span id={labelId} className="text-sm font-semibold">
            Look
          </span>
          <div className="grid grid-cols-2 gap-2">
            {looks.map(({ look: option, Preview }) => (
              <label
                key={option.id}
                className="group relative flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-line bg-panel px-1 py-1 text-xs font-semibold has-[:checked]:border-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
              >
                <input
                  type="radio"
                  name={groupName}
                  value={option.id}
                  checked={option.id === look.id}
                  onChange={() => chooseLook(option.id)}
                  className="sr-only"
                />
                <Preview height={previewHeight} />
                <span>
                  <span
                    aria-hidden="true"
                    className="mr-0.5 hidden group-has-[:checked]:inline"
                  >
                    ✓
                  </span>
                  {option.name}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
      {withPalette && look.usesPalette && <PaletteSwitch />}
    </div>
  );
};
