import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DebouncedInput } from './DebouncedInput';

// The URL is played by `value` in a parent. A commit reaches it only when
// the test says so (`urlBecomes`), as a real URL update arrives a render or
// more later. `onCommit` may refuse a value by returning false.
function setup(initial = '', onCommit: (value: string) => boolean | void = () => true) {
  let setUrl: (value: string) => void = () => {};
  const commits: string[] = [];

  function Parent() {
    const [url, set] = useState(initial);
    setUrl = set;
    return (
      <DebouncedInput
        aria-label="Name"
        value={url}
        onCommit={(value) => {
          commits.push(value);
          return onCommit(value);
        }}
      />
    );
  }

  render(<Parent />);
  const box = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
  return {
    box,
    commits,
    type: (text: string) => fireEvent.change(box, { target: { value: text } }),
    wait: (ms = 300) => act(() => vi.advanceTimersByTime(ms)),
    urlBecomes: (value: string) => act(() => setUrl(value)),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('DebouncedInput', () => {
  it('commits the trimmed text once typing stops', () => {
    const { type, wait, commits } = setup();

    type(' rock ');
    wait(299);
    expect(commits).toEqual([]);
    wait(1);

    expect(commits).toEqual(['rock']);
  });

  it('keeps the typed text while the URL catches up: no flash of the old value', () => {
    const { box, type, wait, urlBecomes } = setup('');

    type('rock');
    wait(); // committed, but the URL still says ''

    expect(box.value).toBe('rock');
    urlBecomes('rock');
    expect(box.value).toBe('rock');
  });

  it('keeps newer typing when the URL catches up with an older commit', () => {
    const { box, type, wait, urlBecomes, commits } = setup('');

    type('ro');
    wait(); // 'ro' committed
    type('rock'); // typing goes on before the URL has 'ro'
    urlBecomes('ro');

    expect(box.value).toBe('rock');
    wait();
    expect(commits).toEqual(['ro', 'rock']);
  });

  it('shows the URL when it changes some other way (Back, Clear filters)', () => {
    const { box, type, urlBecomes } = setup('rock');

    type('rocky'); // not committed yet
    urlBecomes('jazz');

    expect(box.value).toBe('jazz');
  });

  it('shows the URL after a commit when the URL moved somewhere else', () => {
    const { box, type, wait, urlBecomes } = setup('');

    type('rock');
    wait();
    urlBecomes('jazz'); // Back pressed before the commit arrived

    expect(box.value).toBe('jazz');
  });

  it('goes back to the value in use when the commit is refused', () => {
    const { box, type, wait } = setup('500', () => false);

    type('9e9');
    wait();

    expect(box.value).toBe('500');
  });

  it('a commit of what the URL already holds changes nothing later', () => {
    const { box, type, wait, urlBecomes } = setup('rock');

    type(' rock'); // trims to the value already in use
    wait();
    urlBecomes('jazz');
    urlBecomes('rock');

    expect(box.value).toBe('rock');
  });
});
