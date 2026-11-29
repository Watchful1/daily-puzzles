import type { ReactNode } from 'react';
import type { AppInfo } from '../../shared/apps.ts';
import { AppContext } from '../hooks/useApp.ts';

/** Gives the components below it the app they belong to (see `useApp`). */
export const AppProvider = ({
  app,
  children,
}: {
  app: AppInfo;
  children: ReactNode;
}) => <AppContext value={app}>{children}</AppContext>;
