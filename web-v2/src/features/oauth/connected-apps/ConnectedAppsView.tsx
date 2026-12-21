import { Button, Empty, Table, Typography } from 'antd';
import type { TableColumnsType } from 'antd';
import type { ConnectedApp } from '@/core/oauth/OAuthService';
import { formatDateTime } from '@/shared/listing/listing.utils';

interface ConnectedAppsViewProps {
  apps: readonly ConnectedApp[];
  isLoading: boolean;
  onRevoke: (app: ConnectedApp) => void;
}

export function ConnectedAppsView({ apps, isLoading, onRevoke }: ConnectedAppsViewProps) {
  const columns: TableColumnsType<ConnectedApp> = [
    { title: 'App', dataIndex: 'clientName' },
    { title: 'Granted', dataIndex: 'grantedAt', render: (grantedAt: number) => formatDateTime(grantedAt) },
    {
      title: 'Last used',
      dataIndex: 'lastUsedAt',
      render: (lastUsedAt?: number) => (lastUsedAt === undefined ? 'Never used' : formatDateTime(lastUsedAt))
    },
    {
      key: 'actions',
      align: 'right',
      render: (_, app) => (
        <Button danger onClick={() => onRevoke(app)}>
          Revoke
        </Button>
      )
    }
  ];

  return (
    <div className="mx-auto max-w-4xl p-6">
      <Typography.Title level={3}>Connected apps</Typography.Title>
      <Typography.Paragraph type="secondary">AI apps that can use RocketBI on your behalf.</Typography.Paragraph>
      <Table
        rowKey="clientId"
        columns={columns}
        dataSource={[...apps]}
        loading={isLoading}
        pagination={false}
        locale={{ emptyText: <Empty description="No AI apps are connected to your account." /> }}
      />
    </div>
  );
}
