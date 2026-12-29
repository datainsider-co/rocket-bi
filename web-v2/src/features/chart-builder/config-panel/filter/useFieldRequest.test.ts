import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { newConditionData, newControlCondition, type ConditionData } from '@/core/chart-builder/ConditionData';
import { useFieldRequest } from './useFieldRequest';

type Groups = [number, ConditionData[]][];

const unpicked = (id: number, groupId: number) => newControlCondition({ id, groupId, controlId: 12 });
const onColumn = (id: number, groupId: number) => newConditionData({ id, groupId, field: { class_name: 'table_field', field_type: 'string' }, columnName: 'region', tableName: 'sales' });

const setup = (groups: Groups) => renderHook((current: Groups) => useFieldRequest(current), { initialProps: groups });

describe('useFieldRequest', () => {
  it('asks for the field of a condition added without one, not of those already there', () => {
    const { result, rerender } = setup([[1, [unpicked(1, 1)]]]);
    expect(result.current.isAsked(1)).toBe(false);
    rerender([[1, [unpicked(1, 1), onColumn(2, 1)]]]);
    expect(result.current.isAsked(2)).toBe(false);
    rerender([[1, [unpicked(1, 1), onColumn(2, 1)]], [2, [unpicked(3, 2)]]]);
    expect(result.current.isAsked(3)).toBe(true);
    expect(result.current.isAsked(1)).toBe(false);
  });

  it('does not ask again once closed, nor when the condition moves to another group', () => {
    const { result, rerender } = setup([]);
    rerender([[1, [unpicked(1, 1)]]]);
    act(() => result.current.onAskedChange(1, false));
    expect(result.current.isAsked(1)).toBe(false);
    rerender([[2, [unpicked(1, 2)]]]);
    expect(result.current.isAsked(1)).toBe(false);
    act(() => result.current.onAskedChange(1, true));
    expect(result.current.isAsked(1)).toBe(true);
  });

  it('asks for a new condition that takes the id of a removed one', () => {
    const { result, rerender } = setup([[1, [unpicked(1, 1)]]]);
    rerender([]);
    rerender([[1, [unpicked(1, 1)]]]);
    expect(result.current.isAsked(1)).toBe(true);
  });
});
