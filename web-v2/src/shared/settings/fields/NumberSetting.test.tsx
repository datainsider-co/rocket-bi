import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NumberSetting } from './NumberSetting';

/** A step, which its owner stores as 1 when it is 0 or less. */
function Step() {
  const [step, setStep] = useState(1);
  return (
    <>
      <NumberSetting label="Step" value={step} onChange={next => setStep(next > 0 ? next : 1)} />
      <output>{step}</output>
    </>
  );
}

const field = () => screen.getByRole('spinbutton');

describe('NumberSetting', () => {
  it('applies the typed number on Enter', async () => {
    render(<Step />);
    await userEvent.clear(field());
    await userEvent.type(field(), '5{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('5');
  });

  it('applies the typed number when the field loses focus', async () => {
    render(<Step />);
    await userEvent.clear(field());
    await userEvent.type(field(), '7');
    await userEvent.tab();
    expect(screen.getByRole('status')).toHaveTextContent('7');
  });

  it('shows the value that was kept when its owner turns the typed one down', async () => {
    render(<Step />);
    await userEvent.clear(field());
    await userEvent.type(field(), '-5{Enter}');
    expect(field()).toHaveValue('1');
  });
});
