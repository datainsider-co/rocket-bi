import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RuleIconSetting } from './RuleIconSetting';

function renderSetting(value: string) {
  const onChange = vi.fn<(icon: string) => void>();
  render(<RuleIconSetting label="Then" value={value} onChange={onChange} />);
  return onChange;
}

// By label and text: a role query computes the styles of all 225 buttons, which takes seconds in jsdom.
const trigger = () => screen.getByLabelText(/^Then/);
const openGrid = async () => {
  await userEvent.click(trigger());
  return screen.findByLabelText('Icons');
};
const chosenIn = (grid: HTMLElement) => [...grid.querySelectorAll<HTMLElement>('button[aria-pressed="true"]')];

describe('RuleIconSetting', () => {
  it('opens a grid of icons on the chosen one, also when saved without its variation selector', async () => {
    renderSetting('⚫');
    const grid = await openGrid();
    expect(grid.querySelectorAll('button')).toHaveLength(225);
    expect(chosenIn(grid).map(button => button.textContent)).toEqual(['⚫\u{FE0F}']);
    await waitFor(() => expect(chosenIn(grid)[0]).toHaveFocus());
  });

  it('shows an icon that is not in the list, and starts from the first one', async () => {
    renderSetting('🦄');
    expect(trigger()).toHaveTextContent('🦄');
    const grid = await openGrid();
    expect(chosenIn(grid)).toEqual([]);
    await waitFor(() => expect(grid.querySelector('button')).toHaveFocus());
  });

  it('picks an icon by the keyboard, then closes and goes back to its button', async () => {
    const onChange = renderSetting('🔴');
    trigger().focus();
    await userEvent.keyboard('{Enter}');
    const grid = await screen.findByLabelText('Icons');
    await waitFor(() => expect(chosenIn(grid)[0]).toHaveFocus());
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('🟠');
    expect(trigger()).toHaveFocus();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on Escape without a pick', async () => {
    const onChange = renderSetting('🔴');
    const grid = await openGrid();
    await waitFor(() => expect(chosenIn(grid)[0]).toHaveFocus());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger()).toHaveAttribute('aria-expanded', 'false'));
    expect(trigger()).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });
});
