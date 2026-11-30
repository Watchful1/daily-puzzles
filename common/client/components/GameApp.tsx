import { useInit } from '../hooks/useInit.ts';
import { GameRoot } from './GameRoot.tsx';
import { LookProvider } from './LookProvider.tsx';
import { ErrorView, LoadingView } from './StatusViews.tsx';

const LoadedApp = () => {
  const [state, retry, refresh] = useInit();
  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') {
    return <ErrorView message={state.message} onRetry={retry} />;
  }
  return (
    <GameRoot
      init={state.init}
      receivedAt={state.receivedAt}
      onRefresh={refresh}
      onRestart={retry}
    />
  );
};

/** Provides the look, loads the player's state, then hands over to the game. */
export const GameApp = () => (
  <LookProvider>
    <LoadedApp />
  </LookProvider>
);
