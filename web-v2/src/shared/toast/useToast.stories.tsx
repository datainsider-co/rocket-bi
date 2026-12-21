import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button, Space } from 'antd';
import { useToast } from './useToast';

/** The three toast cards, one button each. */
function ToastButtons() {
  const toast = useToast();
  return (
    <Space>
      <Button onClick={() => toast.success('Table sales deleted')}>Success</Button>
      <Button onClick={() => toast.error('Cannot delete table sales')}>Error</Button>
      <Button onClick={() => toast.info('sales is already on the canvas')}>Info</Button>
    </Space>
  );
}

const meta = {
  title: 'Shared/Toast',
  component: ToastButtons
} satisfies Meta<typeof ToastButtons>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Kinds: Story = {};
