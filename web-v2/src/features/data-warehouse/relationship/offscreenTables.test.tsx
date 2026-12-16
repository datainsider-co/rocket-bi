import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RelationshipService } from '@/core/relationship/RelationshipService';
import { SchemaService } from '@/core/schema/SchemaService';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { fixtureRelationshipService, fixtureSchemaService, RELATIONSHIP_JSON } from '@/shared/relationship/relationship.fixtures';

/** The fixture with `regions` far outside the canvas. */
const FAR_AWAY_JSON = {
  ...RELATIONSHIP_JSON,
  extra_data: { table_positions: { ...RELATIONSHIP_JSON.extra_data.table_positions, adhocAnalysisregions: { left: 5000, top: 5000 } } }
};

function setup() {
  const relationships = fixtureRelationshipService(undefined, FAR_AWAY_JSON);
  const save = vi.spyOn(relationships, 'saveGlobalRelationship');
  renderAppAt('/data-warehouse/relationship', fakeAuthenticationService(), [
    di => {
      di.bindValue(RelationshipService, relationships);
      di.bindValue(SchemaService, fixtureSchemaService());
    }
  ]);
  return { save, user: userEvent.setup() };
}

const panel = () => screen.findByRole('region', { name: 'Global relationships' });

beforeEach(() => saveSession('ssid-1', 60));
afterEach(() => clearSession());

describe('tables outside the relationship canvas', () => {
  it('does not draw a table outside the canvas, and opening the page changes nothing', async () => {
    setup();
    const region = await panel();
    await within(region).findByText('sales');

    expect(within(region).queryByText('regions')).not.toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('saves the tables and joins that are not drawn', async () => {
    const { save, user } = setup();
    const region = await panel();

    expect(within(region).queryByText('regions')).not.toBeInTheDocument();
    await user.click(await within(region).findByLabelText('Actions of orders'));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    await user.click(within(region).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(save).toHaveBeenCalled());
    const json = save.mock.calls[0]![0].toJson();
    expect(json['views']).toEqual([RELATIONSHIP_JSON.views[0], RELATIONSHIP_JSON.views[2]]);
    // sales-regions, joined on two columns
    expect(json['relationships']).toMatchObject([{ field_pairs: [{}, {}] }]);
    expect(json['extra_data']).toEqual({
      table_positions: { sampleV2Sales: { left: 360, top: 40 }, adhocAnalysisregions: { left: 5000, top: 5000 } }
    });
  });
});
