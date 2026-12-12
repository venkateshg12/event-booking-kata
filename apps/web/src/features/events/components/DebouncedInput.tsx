import { useEffect, useRef, useState, type ComponentProps } from 'react';

import { Input } from '@/components/ui/input';

type Props = Omit<ComponentProps<typeof Input>, 'value' | 'onChange'> & {
  value: string; // what the URL holds now
  onCommit: (value: string) => void;
  delay?: number;
};

// A text box that keeps its own text while typing and tells the URL only
// when typing has stopped for `delay` ms. If the URL changes some other way
// (Clear filters, the Back button), the box shows the new value.
export function DebouncedInput({ value, onCommit, delay = 300, ...props }: Props) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The URL changed on its own: show it. (Adjusting state while rendering is
  // React's way to follow a prop without an extra render.)
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }

  // A pending commit must not outlive the box.
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Input
      {...props}
      value={text}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const committed = next.trim();
          setSeen(committed); // our own change: not "the URL changed on its own"
          onCommit(committed);
        }, delay);
      }}
    />
  );
}
