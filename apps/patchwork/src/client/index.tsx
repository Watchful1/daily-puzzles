import '../../../../common/client/index.css';
import './patchwork.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { PATCHWORK } from '../../../../common/shared/apps.ts';
import { AppProvider } from '../../../../common/client/components/AppProvider.tsx';
import { ErrorBoundary } from '../../../../common/client/components/ErrorBoundary.tsx';
import { PaletteProvider } from '../../../../common/client/components/PaletteProvider.tsx';
import { GameApp } from '../../../../common/client/components/GameApp.tsx';
import { watchForErrors } from '../../../../common/client/api.ts';
import { KitContext } from '../../../../common/client/kit.ts';
import { PATCHWORK_KIT } from './kit.tsx';

const container = document.getElementById('root');
if (container === null) throw new Error('Missing #root element');

watchForErrors();

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <AppProvider app={PATCHWORK}>
        <KitContext value={PATCHWORK_KIT}>
          <PaletteProvider>
            <GameApp />
          </PaletteProvider>
        </KitContext>
      </AppProvider>
    </ErrorBoundary>
  </StrictMode>
);
