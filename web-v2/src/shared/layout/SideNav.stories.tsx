import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router';
import { SideNav } from './SideNav';
import { SideNavButton } from './SideNavButton';

const meta = {
  title: 'Shared/SideNav',
  component: SideNav,
  decorators: [
    Story => (
      <MemoryRouter>
        <div className="flex">
          <Story />
        </div>
      </MemoryRouter>
    )
  ],
  args: {
    label: 'Data Cook',
    active: 'etl',
    items: [
      { key: 'etl', icon: 'di-icon-etl', label: 'My ETL', to: '/my-etl' },
      { key: 'trash', icon: 'di-icon-delete', label: 'Trash', to: '/my-etl/trash' }
    ]
  }
} satisfies Meta<typeof SideNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const WithAction: Story = { args: { action: <SideNavButton>New ETL</SideNavButton> } };

export const NothingActive: Story = { args: { active: undefined } };
