import { useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react';

import { Input } from '@/components/ui/input';

type Props = Omit<ComponentProps<typeof Input>, 'type' | 'value' | 'onChange' | 'onBlur'> & {
  value: string; // what the URL holds now: "2027-04-01" or ""
  // `replace`: the same typed edit going on, so no new history entry.
  onCommit: (value: string, options: { replace: boolean }) => void;
  resetKey?: number; // moves when what is being typed must be thrown away
};

// Typing a year, a date box reports 0002, then 0020 and 0202 before 2027.
const isFinished = (date: string) => date === '' || Number(date.split('-')[0]) >= 1000;

// A key that edits the date. Not Enter or Alt+Down, which open the calendar.
const isEditingKey = ({ key, altKey, ctrlKey, metaKey }: KeyboardEvent) =>
  !altKey && !ctrlKey && !metaKey && /^(\d|ArrowUp|ArrowDown|Backspace|Delete)$/.test(key);

// A date box that tells the URL only about finished dates. Until then it keeps
// what is being typed: writing the URL's date back into it would lose the
// year. A date picked from the calendar is finished, so it applies at once.
//
// Typing can pass through several dates (month 1, then 12), so the typed dates
// of one visit to the box share a history entry. A picked date gets its own.
// A change is typed if it arrives while an editing key is down: keys pressed
// inside the calendar never reach the page.
export function DateInput({ value, onCommit, resetKey = 0, ...props }: Props) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState({ value, resetKey });

  const keyDown = useRef(false); // an editing key
  const replaceable = useRef(false); // the newest history entry is this typing
  const inUse = useRef(value); // ahead of `value` until the URL catches up

  // Layout effects: they run before the next key or click can, so a change
  // never reads what was true a moment ago.
  useLayoutEffect(() => {
    inUse.current = value;
  }, [value]);
  // Back, Forward and the like: that entry is no longer the newest one.
  useLayoutEffect(() => {
    replaceable.current = false;
  }, [resetKey]);

  // The URL changed, or typing was thrown away: show what the URL holds.
  if (seen.value !== value || seen.resetKey !== resetKey) {
    setSeen({ value, resetKey });
    setText(value);
  }

  return (
    <Input
      {...props}
      type="date"
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        // No change, no history entry, so nothing to replace later.
        if (!isFinished(next) || next === inUse.current) return;
        const typed = keyDown.current;
        onCommit(next, { replace: typed && replaceable.current });
        replaceable.current = typed;
        inUse.current = next;
      }}
      onKeyDown={(event) => {
        if (isEditingKey(event)) keyDown.current = true;
      }}
      onKeyUp={() => {
        keyDown.current = false;
      }}
      onBlur={() => {
        keyDown.current = false;
        replaceable.current = false; // the next visit is a new step
        setText(value); // left half-typed: back to the date in use
      }}
    />
  );
}
