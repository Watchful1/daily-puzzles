import type { KeyboardEvent, ReactNode } from 'react';
import { useId } from 'react';

export type Tab<T extends string> = { id: T; label: string };

type TabsProps<T extends string> = {
  tabs: readonly Tab<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  /** Shorter tabs (36 px instead of 44 px) for a view with little height. */
  dense?: boolean;
  children: ReactNode;
};

/**
 * A row of tabs over one panel. The selected tab is the only one in the Tab order; the arrow keys,
 * Home and End move between tabs. The panel fills the rest of the space and clips, never scrolls.
 */
export const Tabs = <T extends string>({
  tabs,
  value,
  onChange,
  label,
  dense = false,
  children,
}: TabsProps<T>) => {
  const base = useId();
  const tabId = (id: T) => `${base}-tab-${id}`;
  const panelId = `${base}-panel`;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === value);
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') {
      next = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    const target = tabs[next];
    if (target === undefined) return;
    onChange(target.id);
    document.getElementById(tabId(target.id))?.focus();
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5">
      <div
        role="tablist"
        aria-label={label}
        className="grid shrink-0 gap-1"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab) => {
          const selected = tab.id === value;
          return (
            <button
              key={tab.id}
              id={tabId(tab.id)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              className={`${dense ? 'min-h-9' : 'min-h-11'} cursor-pointer rounded-lg border px-1 text-sm font-semibold ${selected ? 'border-ink bg-panel text-ink' : 'border-transparent text-muted'}`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId(value)}
        className="min-h-0 flex-1 overflow-hidden rounded-xl border border-line bg-panel"
      >
        {children}
      </div>
    </div>
  );
};
