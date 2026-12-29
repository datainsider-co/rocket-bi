import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SliderSetting } from './SliderSetting';

function Opacity() {
  const [value, setValue] = useState(50);
  return (
    <>
      <SliderSetting label="Opacity" value={value} min={0} max={100} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe('SliderSetting', () => {
  it.each([
    ['70', '70'],
    ['250', '100']
  ])('applies %s typed in its box on Enter, within its range', async (typed, applied) => {
    render(<Opacity />);
    const box = screen.getByRole('spinbutton', { name: 'Opacity value' });
    await userEvent.clear(box);
    await userEvent.type(box, `${typed}{Enter}`);
    expect(screen.getByTestId('value')).toHaveTextContent(applied);
  });
});
