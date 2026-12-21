import type { Meta, StoryObj } from '@storybook/react-vite';
import { Breadcrumb, Button } from 'antd';
import { MemoryRouter } from 'react-router';
import { PageHeader } from './PageHeader';

const meta = {
  title: 'Shared/PageHeader',
  component: PageHeader,
  decorators: [
    Story => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    )
  ],
  args: { icon: 'di-icon-database', title: 'Databases' }
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const LinkWithBreadcrumb: Story = {
  args: {
    icon: 'di-icon-my-data',
    title: 'My Data',
    to: '/mydata',
    trail: <Breadcrumb items={[{ title: '' }, { title: 'Sales' }, { title: 'Q4' }]} />
  }
};

export const WithActions: Story = {
  args: {
    actions: (
      <Button type="text" icon={<i className="di-icon-reset" />}>
        Refresh
      </Button>
    )
  }
};
