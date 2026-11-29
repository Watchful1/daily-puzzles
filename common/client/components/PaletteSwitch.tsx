import { useId } from 'react';
import { PALETTES } from '../logic/palette.ts';
import { usePalette } from '../hooks/usePalette.ts';

/**
 * "Card colours": one radio per palette, each showing its three colours. The radios are native
 * inputs (arrow keys move the choice), drawn as 44 px tall tiles with the selected one outlined
 * and ticked.
 */
export const PaletteSwitch = () => {
  const { palette, choosePalette } = usePalette();
  const groupName = useId();
  const labelId = useId();
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      className="flex flex-col gap-1"
    >
      <span id={labelId} className="text-sm font-semibold">
        Card colours
      </span>
      <div className="grid grid-cols-2 gap-2">
        {PALETTES.map((option) => (
          <label
            key={option.id}
            className="group flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg border-2 border-line bg-panel px-3 py-1 text-sm font-semibold has-[:checked]:border-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
          >
            <input
              type="radio"
              name={groupName}
              value={option.id}
              checked={option.id === palette.id}
              onChange={() => choosePalette(option.id)}
              className="sr-only"
            />
            <span>
              <span
                aria-hidden="true"
                className="mr-1 hidden group-has-[:checked]:inline"
              >
                ✓
              </span>
              {option.name}
            </span>
            <span aria-hidden="true" className="flex gap-1">
              {option.hex.map((hex) => (
                <span
                  key={hex}
                  className="size-4 rounded-full border border-black/20"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
};
