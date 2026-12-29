import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TableCellContent } from './TableCellContent';

const icon = { icon: '✅', layout: 'only_icon', align: 'center' };

it.each([
  ['a rule', '✅'],
  ['an image', <img key="image" src="https://example.com/a.png" alt="" />]
])('names the icon of %s by the value it stands for, which the cell does not show', (_name, shown) => {
  render(<TableCellContent text="12" icon={{ ...icon, icon: shown }} />);
  expect(screen.getByRole('img', { name: '12' })).toBeInTheDocument();
  expect(screen.queryByText('12')).not.toBeInTheDocument();
});

it('leaves an icon beside the value unnamed', () => {
  render(<TableCellContent text="12" icon={{ ...icon, layout: 'left' }} />);
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByText('12')).toBeInTheDocument();
});
