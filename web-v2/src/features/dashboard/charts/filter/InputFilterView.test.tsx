import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InputFilterView } from './InputFilterView';

describe('InputFilterView', () => {
  it.each([
    ['text', false, 'textbox', 'Asia', 'Asia'],
    ['a number', true, 'spinbutton', '1500', '1500']
  ] as const)('applies %s once on Enter', async (_, isNumber, role, typed, applied) => {
    const onChange = vi.fn<(value: string) => void>();
    render(<InputFilterView title="Search" value="" placeholder="Typing ..." isNumber={isNumber} onChange={onChange} />);
    await userEvent.type(screen.getByRole(role), `${typed}{Enter}`);
    expect(onChange.mock.calls).toEqual([[applied]]);
  });
});
