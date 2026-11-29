import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { wrapFocusIndex } from '../logic/focusTrap.ts';

type ModalProps = {
  title: string;
  onClose: () => void;
  children: ReactNode;
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A centred dialog over a dimmed backdrop. While it is open the rest of the page is inert, Tab
 * wraps inside the dialog, and Escape or a backdrop click closes it. Focus returns to the
 * element that opened it.
 */
export const Modal = ({ title, onClose, children }: ModalProps) => {
  const titleId = useId();
  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const previous = document.activeElement;
    panelRef.current?.focus();

    // Everything on the page except the dialog's own backdrop becomes inert.
    const made: HTMLElement[] = [];
    for (const child of Array.from(document.body.children)) {
      if (
        child instanceof HTMLElement &&
        child !== backdropRef.current &&
        !child.inert
      ) {
        child.inert = true;
        made.push(child);
      }
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      for (const element of made) element.inert = false;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  const trapTab = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    if (panel === null) return;
    const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }
    const current = items.findIndex((el) => el === document.activeElement);
    const target = wrapFocusIndex(items.length, current, event.shiftKey);
    if (target === null) return;
    event.preventDefault();
    items[target]?.focus();
  };

  return createPortal(
    <div
      ref={backdropRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3"
      onClick={onClose}
      onKeyDown={trapTab}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-xl border border-line bg-panel p-3 text-ink shadow-xl outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="mb-2 shrink-0 text-lg font-bold">
          {title}
        </h2>
        {children}
      </div>
    </div>,
    document.body
  );
};
