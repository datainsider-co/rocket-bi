import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RelationshipService } from '@/core/relationship/RelationshipService';
import { SchemaService } from '@/core/schema/SchemaService';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { fixtureRelationshipService, fixtureSchemaService, RELATIONSHIP_JSON } from '@/shared/relationship/relationship.fixtures';

const TABLES = ['sales', 'orders', 'regions'];
/** Every column the fixture's tables show while collapsed. */
const COLUMNS = ['order_id', 'region', 'country'];

async function setup() {
  renderAppAt('/data-warehouse/relationship', fakeAuthenticationService(), [
    di => {
      di.bindValue(RelationshipService, fixtureRelationshipService(undefined, RELATIONSHIP_JSON));
      di.bindValue(SchemaService, fixtureSchemaService());
    }
  ]);
  const user = userEvent.setup();
  const canvas = within(await screen.findByRole('region', { name: 'Global relationships' }));
  await canvas.findByText('sales');

  /** Presses a zoom button and waits for its animation to reach `zoom`. */
  const step = async (button: 'Zoom in' | 'Zoom out', zoom: string) => {
    await user.click(canvas.getByRole('button', { name: button }));
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Reset zoom' })).toHaveTextContent(zoom));
  };
  return { canvas, step };
}

beforeEach(() => saveSession('ssid-1', 60));
afterEach(() => clearSession());

describe('the relationship canvas below 40% zoom', () => {
  it('shows only the table names, and the columns and menus again back at 40%', async () => {
    const { canvas, step } = await setup();
    const expectDetailed = () => {
      for (const column of COLUMNS) expect(canvas.getAllByText(column)).not.toHaveLength(0);
      for (const table of TABLES) expect(canvas.getByRole('button', { name: `Actions of ${table}` })).toBeInTheDocument();
      expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();
    };
    expectDetailed();

    for (const zoom of ['80%', '60%', '40%', '20%']) await step('Zoom out', zoom);
    for (const table of TABLES) expect(canvas.getByText(table)).toBeInTheDocument();
    for (const column of COLUMNS) expect(canvas.queryByText(column)).not.toBeInTheDocument();
    expect(canvas.queryByRole('button', { name: /^Actions of/ })).not.toBeInTheDocument();
    expect(canvas.getByRole('button', { name: 'Save' })).toBeDisabled();

    await step('Zoom in', '40%');
    for (const table of TABLES) expect(canvas.getByText(table)).toBeInTheDocument();
    expectDetailed();
  });
});
