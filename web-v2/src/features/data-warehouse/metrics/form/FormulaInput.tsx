import { useLayoutEffect, useRef, useState } from 'react';
import { AutoComplete, Input } from 'antd';
import { columnSuggestions } from './formula.utils';

interface FormulaInputProps {
  id: string;
  value: string;
  /** The columns to suggest. */
  columns: readonly string[];
  placeholder: string;
  onChange: (formula: string) => void;
  onBlur: () => void;
}

/**
 * The value of a column's option. Not the column as it is: the list highlights an option that starts with the text
 * typed, and Enter after a complete formula would then pick it. Typing never gives this value, as a column already
 * typed is not suggested.
 */
const optionValue = (column: string) => ` ${column}`;

/** A formula, with the columns the word being typed may become. Picking one replaces that word only. */
export function FormulaInput({ id, value, columns, placeholder, onChange, onBlur }: FormulaInputProps) {
  const [caret, setCaret] = useState(value.length);
  const input = useRef<HTMLInputElement>(null);
  /** Where the caret belongs after a pick; the browser moves it to the end. */
  const nextCaret = useRef<number>(null);
  const suggestions = columnSuggestions(value, caret, columns);

  function followCaret(target: HTMLInputElement) {
    input.current = target;
    setCaret(target.selectionStart ?? target.value.length);
  }

  function change(next: string) {
    const picked = suggestions.find(({ column }) => optionValue(column) === next);
    if (!picked) return onChange(next);
    nextCaret.current = picked.caret;
    setCaret(picked.caret);
    onChange(picked.formula);
  }

  useLayoutEffect(() => {
    if (nextCaret.current === null) return;
    input.current?.setSelectionRange(nextCaret.current, nextCaret.current);
    nextCaret.current = null;
  });

  return (
    <AutoComplete
      id={id}
      className="w-full"
      value={value}
      options={suggestions.map(({ column }) => ({ value: optionValue(column), label: column, title: column }))}
      defaultActiveFirstOption={false}
      onChange={next => change(next ?? '')}
      onBlur={onBlur}
    >
      <Input
        className="font-mono"
        placeholder={placeholder}
        spellCheck={false}
        onChange={event => followCaret(event.target)}
        onSelect={event => followCaret(event.currentTarget)}
      />
    </AutoComplete>
  );
}
