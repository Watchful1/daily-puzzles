import { useState } from 'react';
import { useApp } from '../hooks/useApp.ts';
import { useLook } from '../hooks/useLook.ts';
import { useViewport } from '../hooks/useViewport.ts';
import { lookKitById, useKit } from '../kit.ts';
import { rulesSummary } from '../logic/walkthrough.ts';
import { Button } from './Button.tsx';
import { LookSwitch } from './LookSwitch.tsx';
import { Marked } from './Marked.tsx';

type RulesProps = { onClose: () => void };

/**
 * The written rules in a dialog, as one short list. When there is a look or a colour to choose,
 * a button swaps the list for the look switch and back.
 */
export const Rules = ({ onClose }: RulesProps) => {
  const app = useApp();
  const { look } = useLook();
  const kit = useKit();
  const { height } = useViewport();
  const note = lookKitById(kit, look.id).rulesNote?.(app) ?? '';
  const hasChoices = kit.looks.length > 1 || look.usesPalette;
  const [choosing, setChoosing] = useState(false);
  const rules = rulesSummary({ app, look });
  return (
    <div className="flex min-h-0 flex-col gap-2 text-sm leading-snug">
      {choosing ? (
        <LookSwitch compact={height < 420} />
      ) : (
        <ul className="flex min-h-0 list-disc flex-col gap-1.5 pl-5 [@media(max-height:399px)]:gap-0 [@media(max-height:399px)]:text-[0.6875rem] [@media(max-height:399px)]:leading-tight">
          {[...rules, ...(note === '' ? [] : [note])].map((rule, i) => (
            // The last of the rules is about the timer, which the ready screen says too, so
            // the shortest views leave it out.
            <li
              key={rule}
              className={
                i === rules.length - 1
                  ? '[@media(max-height:399px)]:hidden'
                  : ''
              }
            >
              <Marked text={rule} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between gap-2">
        {hasChoices ? (
          <Button size="compact" onClick={() => setChoosing(!choosing)}>
            {choosing ? 'Back to the rules' : 'Choose a look'}
          </Button>
        ) : (
          <span />
        )}
        <Button size="compact" variant="primary" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
};
