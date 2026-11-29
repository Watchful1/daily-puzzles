import { createContext, useContext } from 'react';
import type { AppInfo } from '../../shared/apps.ts';
import { TERN } from '../../shared/apps.ts';

export const AppContext = createContext<AppInfo>(TERN);

/** The app this client belongs to: its name and its word for a match of three. */
export const useApp = (): AppInfo => useContext(AppContext);
