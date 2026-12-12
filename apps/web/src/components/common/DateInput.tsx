import { useState, type ComponentProps } from 'react';

import { Input } from '@/components/ui/input';

type Props = Omit<ComponentProps<typeof Input>, 'type' | 'value' | 'onChange' | 'onBlur'> & {
  value: string; // what the URL holds now: "2027-04-01" or ""
  onCommit: (value: string) => void;
  resetKey?: number; // moves when what is being typed must be thrown away
};

// Typing a year, a date box reports 0002, then 0020 and 0202 before 2027.
const isFinished = (date: string) => date === '' || Number(date.split('-')[0]) >= 1000;

// A date box that tells the URL only about finished dates. Until then it keeps
// what is being typed: writing the URL's date back into it would lose the
// year. A date picked from the calendar is finished, so it applies at once.
export function DateInput({ value, onCommit, resetKey = 0, ...props }: Props) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState({ value, resetKey });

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
        if (isFinished(next)) onCommit(next);
      }}
      onBlur={() => setText(value)} // left half-typed: back to the date in use
    />
  );
}
