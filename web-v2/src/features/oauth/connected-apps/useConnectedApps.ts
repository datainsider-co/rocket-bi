import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { useDi } from '@/app/di/DiContext';
import { OAuthService } from '@/core/oauth/OAuthService';
import type { ConnectedApp } from '@/core/oauth/OAuthService';
import { toErrorMessage } from '@/shared/http/errorMessage';
import { connectedAppsKeys } from './connectedAppsQueries';

/** The apps the user granted access to, and revoking one after a confirm. A failed revoke shows a message and keeps the row. */
export function useConnectedApps() {
  const service = useDi(OAuthService);
  const queryClient = useQueryClient();
  const { modal, message } = App.useApp();

  const grants = useQuery({ queryKey: connectedAppsKeys.grants, queryFn: () => service.listGrants() });
  const { mutateAsync: revoke } = useMutation({
    mutationFn: (clientId: string) => service.revoke(clientId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: connectedAppsKeys.grants }),
    onError: error => void message.error(toErrorMessage(error))
  });

  const confirmRevoke = useCallback(
    (app: ConnectedApp) => {
      void modal.confirm({
        title: 'Revoke access',
        content: `${app.clientName} will no longer be able to use your RocketBI account.`,
        okText: 'Revoke',
        okButtonProps: { danger: true },
        // The error shows as a message; the confirm closes either way.
        onOk: () => revoke(app.clientId).catch(() => undefined)
      });
    },
    [modal, revoke]
  );

  return {
    apps: grants.data ?? [],
    isLoading: grants.isPending,
    // Never fall back to the empty list on a failure: it would hide apps the user may need to revoke.
    errorMessage: grants.isError ? toErrorMessage(grants.error) : undefined,
    retry: () => void grants.refetch(),
    confirmRevoke
  };
}
