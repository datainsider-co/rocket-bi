import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from 'antd';
import { describe, expect, it } from 'vitest';
import { useToast, type Toast } from './useToast';

function Trigger({ kind }: { kind: keyof Toast }) {
  const toast = useToast();
  return <button onClick={() => toast[kind]('Table sales deleted')}>Show</button>;
}

describe('useToast', () => {
  it.each([
    ['success', 'Success'],
    ['error', 'Error'],
    ['info', 'Info']
  ] as const)('shows the %s card titled %s', async (kind, title) => {
    render(
      <App>
        <Trigger kind={kind} />
      </App>
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));

    // antd gives every kind of card this role.
    const card = await screen.findByRole('alert');
    expect(card).toHaveTextContent(title);
    expect(card).toHaveTextContent('Table sales deleted');
  });
});
