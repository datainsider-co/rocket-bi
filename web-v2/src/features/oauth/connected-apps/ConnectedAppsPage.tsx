import { ConnectedAppsView } from './ConnectedAppsView';
import { useConnectedApps } from './useConnectedApps';

export function ConnectedAppsPage() {
  const { apps, isLoading, errorMessage, retry, confirmRevoke } = useConnectedApps();
  return <ConnectedAppsView apps={apps} isLoading={isLoading} errorMessage={errorMessage} onRetry={retry} onRevoke={confirmRevoke} />;
}
