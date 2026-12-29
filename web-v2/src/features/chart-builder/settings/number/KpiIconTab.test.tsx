import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { VizChanges } from '@/core/chart-builder/vizChanges';
import type { VizOptions } from '@/core/query/vizOptions';
import { KpiIconTab } from './KpiIconTab';
import { KPI_ICON_GROUPS } from './numberTabs.utils';

const [icon = '', other = ''] = KPI_ICON_GROUPS[0]?.icons ?? [];

function renderTab() {
  const onChange = vi.fn<(changes: VizChanges) => void>();
  render(<KpiIconTab viz={{ icon: { enabled: true, iconClass: other } } as unknown as VizOptions} onChange={onChange} />);
  return onChange;
}

const groupNames = () => screen.getAllByRole('group').map(group => group.getAttribute('aria-label'));
const iconsOf = (group: string) =>
  within(screen.getByRole('group', { name: group }))
    .getAllByRole('button')
    .map(button => button.getAttribute('aria-label'));

describe('KpiIconTab', () => {
  afterEach(() => localStorage.removeItem('recent_icons'));

  it('has no Recent group before an icon was picked', () => {
    renderTab();
    expect(groupNames()).toEqual(['Outlined', 'Inlined']);
  });

  it('shows Recent first once an icon was picked, the last one first', async () => {
    const onChange = renderTab();
    const outlined = within(screen.getByRole('group', { name: 'Outlined' }));
    await userEvent.click(outlined.getByRole('button', { name: icon }));
    await userEvent.click(outlined.getByRole('button', { name: other }));
    expect(onChange.mock.calls).toEqual([[{ 'icon.iconClass': icon }], [{ 'icon.iconClass': other }]]);
    expect(groupNames()).toEqual(['Recent', 'Outlined', 'Inlined']);
    expect(iconsOf('Recent')).toEqual([other, icon]);
    expect(localStorage.getItem('recent_icons')).toBe(JSON.stringify([other, icon]));
  });

  it('picks an icon from Recent, and filters it by name', async () => {
    localStorage.setItem('recent_icons', JSON.stringify([other, icon]));
    const onChange = renderTab();
    await userEvent.click(within(screen.getByRole('group', { name: 'Recent' })).getByRole('button', { name: icon }));
    expect(onChange).toHaveBeenCalledWith({ 'icon.iconClass': icon });
    expect(iconsOf('Recent')).toEqual([icon, other]);
    await userEvent.type(screen.getByPlaceholderText('Filter...'), other);
    expect(iconsOf('Recent')).toEqual([other]);
  });
});
