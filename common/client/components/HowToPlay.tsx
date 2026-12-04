import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { AppInfo } from '../../shared/apps.ts';
import { useApp } from '../hooks/useApp.ts';
import { useLook } from '../hooks/useLook.ts';
import { useViewport } from '../hooks/useViewport.ts';
import { lookKitById, useKit } from '../kit.ts';
import type { Look } from '../logic/looks.ts';
import {
  propertyCountWord,
  propertyWord,
  shownProperties,
} from '../logic/looks.ts';
import { Button } from './Button.tsx';
import { LookSwitch } from './LookSwitch.tsx';
import { TutorialPlayer } from './TutorialPlayer.tsx';

/** One short page of the written rules; the dialog shows one at a time so nothing needs scrolling. */
type RulesPage = {
  heading: (app: AppInfo) => string;
  body: (look: Look, app: AppInfo, note: string) => ReactNode;
};

/** The names of the properties that decide a match, as a list: "shape, colour, number and fill". */
const propertyList = (look: Look, app: AppInfo): ReactNode => {
  const names = shownProperties(app).map((property) =>
    propertyWord(look, property)
  );
  return names.map((name, i) => (
    <span key={name}>
      <strong>{name}</strong>
      {i < names.length - 2 ? ', ' : i === names.length - 2 ? ' and ' : ''}
    </span>
  ));
};

const RULES_PAGES: readonly RulesPage[] = [
  {
    heading: () => 'The goal',
    body: (look, app) => (
      <p>
        Twelve {look.nouns} hide <strong>six {app.matches}</strong>. Find them
        all as fast as you can. Your time starts when you press Play.
      </p>
    ),
  },
  {
    heading: (app) => `What is a ${app.match}?`,
    body: (look, app) => (
      <p>
        A {app.match} is three {look.nouns} where, for each of the{' '}
        {propertyCountWord(app)} properties ({propertyList(look, app)}), the
        three {look.nouns} are either <strong>all the same</strong> or{' '}
        <strong>all different</strong>. Two the same and one different is never
        a {app.match}.
      </p>
    ),
  },
  {
    heading: () => 'Playing',
    body: (look, app, note) => (
      <p>
        Tap three {look.nouns} to guess. A wrong guess costs nothing: the{' '}
        {look.nouns} just shake. The same {look.noun} can be in more than one{' '}
        {app.match}.{note === '' ? '' : ` ${note}`} Your time runs until you
        find the sixth.
      </p>
    ),
  },
  { heading: () => 'Choose a look', body: () => <LookPageBody /> },
];

/** The look switch, with smaller previews when the view is short. */
const LookPageBody = () => {
  const { height } = useViewport();
  return <LookSwitch compact={height < 420} />;
};

type HowToPlayProps = { onClose: () => void };

/**
 * The rules in a dialog: the animated tutorial first, then the written rules one page at a time
 * with Back and Next, and the look switch last when there is a look or a colour to choose.
 */
export const HowToPlay = ({ onClose }: HowToPlayProps) => {
  const app = useApp();
  const { look } = useLook();
  const kit = useKit();
  const note = lookKitById(kit, look.id).rulesNote?.(app) ?? '';
  const hasChoices = kit.looks.length > 1 || look.usesPalette;
  const pages = hasChoices ? RULES_PAGES : RULES_PAGES.slice(0, -1);
  const [index, setIndex] = useState(0);
  // Turning a page replaces the button that was pressed, so the new page's heading takes focus.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (index > 0) headingRef.current?.focus();
  }, [index]);
  if (index === 0) {
    return (
      <TutorialPlayer
        exitLabel="Close"
        onExit={onClose}
        doneLabel="Got it"
        onDone={onClose}
        more={{
          label: 'Written rules',
          short: 'Rules',
          onClick: () => setIndex(1),
        }}
      />
    );
  }
  const page = pages[index - 1];
  const last = index === pages.length;
  return (
    <div className="flex min-h-0 flex-col gap-2 text-sm leading-snug">
      <div className="flex min-h-0 flex-col gap-1.5" aria-live="polite">
        <h3
          ref={headingRef}
          tabIndex={-1}
          className="text-base font-bold outline-none"
        >
          {page?.heading(app)}{' '}
          <span className="text-xs font-normal text-muted">
            ({index} of {pages.length})
          </span>
        </h3>
        {page?.body(look, app, note)}
      </div>
      <div className="flex justify-between gap-2">
        <Button size="compact" onClick={() => setIndex(index - 1)}>
          Back
        </Button>
        <Button size="compact" onClick={onClose}>
          Close
        </Button>
        <Button
          size="compact"
          variant="primary"
          disabled={last}
          onClick={() => setIndex(index + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
};
