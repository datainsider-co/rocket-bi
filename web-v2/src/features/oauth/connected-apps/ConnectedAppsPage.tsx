import { ConnectedAppsView } from './ConnectedAppsView';
import { useConnectedApps } from './useConnectedApps';

export function ConnectedAppsPage() {
  const { apps, isLoading, confirmRevoke } = useConnectedApps();
  return <ConnectedAppsView apps={apps} isLoading={isLoading} onRevoke={confirmRevoke} />;
}
