import { useState } from 'react';
import {
  adminAddSampleHistory,
  adminClearSampleHistory,
  adminReset,
  errorMessage,
} from '../api.ts';
import { useLook } from '../hooks/useLook.ts';
import { lookKitById, useKit } from '../kit.ts';

type AdminPanelProps = {
  /** Finds the rows still missing, one after another; null when no game is being played. */
  onSolve: (() => void) | null;
  /** Loads everything again from the server, after a tool changed what it holds. */
  onRestart: () => void;
};

const TOOL =
  'min-h-9 cursor-pointer rounded-md border border-line bg-panel px-2 text-left text-xs font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-50';

/**
 * The in-app admin tools, for the few players the server names as admins: a small button in the
 * corner that opens a panel over the game without covering it, so what a tool does can be
 * watched. The server checks every tool that changes data.
 */
export const AdminPanel = ({ onSolve, onRestart }: AdminPanelProps) => {
  const { look } = useLook();
  const { AdminTools } = lookKitById(useKit(), look.id);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const run = async (what: string, act: () => Promise<unknown>) => {
    setBusy(true);
    setNote(null);
    try {
      await act();
      onRestart();
    } catch (error) {
      setNote(`${what} failed: ${errorMessage(error)}`);
      setBusy(false);
    }
  };

  return (
    <div className="fixed bottom-1 left-1 z-40 flex flex-col items-start gap-1">
      {open && (
        <section
          aria-label="Admin tools"
          className="flex w-44 flex-col gap-1 rounded-lg border border-line bg-page p-1.5 shadow-xl"
        >
          <button
            type="button"
            className={TOOL}
            disabled={busy}
            onClick={() => void run('Reset', adminReset)}
          >
            Reset my attempt
          </button>
          <button
            type="button"
            className={TOOL}
            disabled={busy || onSolve === null}
            onClick={() => onSolve?.()}
          >
            {onSolve === null ? 'Solve (press Play first)' : 'Solve the puzzle'}
          </button>
          <button
            type="button"
            className={TOOL}
            disabled={busy}
            onClick={() => void run('Adding history', adminAddSampleHistory)}
          >
            Add sample history
          </button>
          <button
            type="button"
            className={TOOL}
            disabled={busy}
            onClick={() =>
              void run('Clearing history', adminClearSampleHistory)
            }
          >
            Clear sample history
          </button>
          {AdminTools !== undefined && <AdminTools />}
          {note !== null && (
            <p role="alert" className="text-xs text-bad">
              {note}
            </p>
          )}
        </section>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-label="Admin tools"
        onClick={() => setOpen((was) => !was)}
        className="h-7 w-7 cursor-pointer rounded-full border border-line bg-panel text-sm leading-none text-muted opacity-80 shadow"
      >
        <span aria-hidden="true">{open ? '×' : '⚙'}</span>
      </button>
    </div>
  );
};
