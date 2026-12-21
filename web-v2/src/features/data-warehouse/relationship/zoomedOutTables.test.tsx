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

/** The fixture with every table outside the canvas at 100%. */
const OFF_SCREEN_JSON = {
  ...RELATIONSHIP_JSON,
  extra_data: {
    table_positions: {
      sampleV2Sales: { left: 1000, top: 0 },
      adhocAnalysisorders: { left: 3000, top: 0 },
      adhocAnalysisregions: { left: 2000, top: 1000 }
    }
  }
};

async function openPage(globalJson: unknown) {
  renderAppAt('/data-warehouse/relationship', fakeAuthenticationService(), [
    di => {
      di.bindValue(RelationshipService, fixtureRelationshipService(undefined, globalJson));
      di.bindValue(SchemaService, fixtureSchemaService());
    }
  ]);
  return { user: userEvent.setup(), canvas: within(await screen.findByRole('region', { name: 'Global relationships' })) };
}

async function setup() {
  const { user, canvas } = await openPage(RELATIONSHIP_JSON);
  await canvas.findByText('sales');

  /** Presses a zoom button and waits for its animation to reach `zoom`. */
  const step = async (button: 'Zoom in' | 'Zoom out', zoom: string) => {
    await user.click(canvas.getByRole('button', { name: button }));
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Reset zoom' })).toHaveTextContent(zoom));
  };
  return { canvas, step };
}

/**
 * Counts the column rows drawn and then taken away. A row that is replaced at once is gone by the time a
 * `MutationObserver` is called, so it is found only in what was removed.
 */
function countRemovedRows() {
  let count = 0;
  const observer = new MutationObserver(records => {
    for (const node of records.flatMap(record => [...record.removedNodes])) {
      if (node instanceof Element) count += node.querySelectorAll('.relationship-table__row').length;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    return count;
  };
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

  it('draws tables that come on screen while zooming out as outlines at once', async () => {
    const { user, canvas } = await openPage(OFF_SCREEN_JSON);
    expect(await canvas.findByRole('button', { name: 'Reset zoom' })).toHaveTextContent('100%');
    for (const table of TABLES) expect(canvas.queryByText(table)).not.toBeInTheDocument();

    const removedRows = countRemovedRows();
    // jsdom gives the canvas no size, so the animation has no valid zoom until its end: one step from 100% to below 40%.
    await user.click(canvas.getByRole('button', { name: 'Fit content' }));
    for (const table of TABLES) expect(await canvas.findByText(table)).toBeInTheDocument();

    expect(canvas.queryByRole('button', { name: /^Actions of/ })).not.toBeInTheDocument();
    expect(removedRows()).toBe(0);
  });
});
