import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type FocusEvent,
  type FormEvent,
} from 'react';

import { Input } from '@/components/ui/input';

type Props = Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'onInput' | 'onBlur'> & {
  value: string; // what the URL holds now
  onCommit: (value: string) => void;
  delay?: number;
  resetKey?: number; // moves when what is being typed must be thrown away
};

// A text box that keeps its own text while typing and tells the URL only
// when typing has stopped for `delay` ms. If the URL changes some other way
// (Clear filters, the Back button), the box shows the new value.
export function DebouncedInput({ value, onCommit, delay = 300, resetKey = 0, ...props }: Props) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const [seenReset, setSeenReset] = useState(resetKey);

  // Thrown away: show what the URL holds, not what was half-way there.
  if (resetKey !== seenReset) {
    setSeenReset(resetKey);
    setSeen(value);
    setText(value);
  }

  // The URL changed on its own: show it. (Adjusting state while rendering is
  // React's way to follow a prop without an extra render.)
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }

  // A pending commit must not outlive the box, or a reset.
  useEffect(() => () => clearTimeout(timer.current), [resetKey]);

  function type(event: FormEvent<HTMLInputElement>) {
    const box = event.currentTarget;
    const next = box.value;
    setText(next);
    clearTimeout(timer.current);
    // A number box reports '' for half-typed text ("-", "1e") as it does when
    // empty. Half-typed text is not sent: the value in use stays.
    if (box.validity.badInput) return;
    timer.current = setTimeout(() => {
      const committed = next.trim();
      setSeen(committed); // our own change: not "the URL changed on its own"
      onCommit(committed);
    }, delay);
  }

  // Left half-typed: show what is in use again.
  function leave(event: FocusEvent<HTMLInputElement>) {
    const box = event.currentTarget;
    if (!box.validity.badInput) return;
    box.value = value; // React won't write '' over '': clear the box itself
    setText(value);
  }

  // onInput too: React's onChange stays silent when "-" is erased, because the
  // value was '' before and after, yet the box is now empty on purpose.
  return <Input {...props} value={text} onChange={type} onInput={type} onBlur={leave} />;
}
