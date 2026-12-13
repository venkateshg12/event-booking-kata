import { describe, expect, it } from 'vitest';

import { CALENDAR_DURATION_MINUTES } from '@/constants/calendar';

import { googleCalendarUrl, icsFile, icsFileName } from './ics';

// X3 "Add to calendar" (DECISIONS UI1: entries last 2 hours).
const rock = {
  id: 'evt-1',
  name: 'Rock Night',
  venue: 'Palace Grounds',
  startsAt: '2027-03-06T13:00:00.000Z',
  url: 'https://tickets.example/events/evt-1',
};
const NOW = new Date('2026-12-13T08:00:00.000Z');

// The file's lines, with long ones joined back (RFC 5545 §3.1).
const lines = (file: string) => file.replace(/\r\n /g, '').split('\r\n');
const line = (file: string, property: string) =>
  lines(file).find((text) => text.startsWith(`${property}:`));

describe('icsFile', () => {
  it('is a calendar with one event: start in UTC, 2 hours, name, venue and link', () => {
    const file = icsFile(rock, NOW);

    expect(CALENDAR_DURATION_MINUTES).toBe(120);
    expect(lines(file).slice(0, 2)).toEqual(['BEGIN:VCALENDAR', 'VERSION:2.0']);
    expect(lines(file).slice(-2)).toEqual(['END:VCALENDAR', '']); // CRLF after every line
    expect(lines(file)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^PRODID:./),
        'BEGIN:VEVENT',
        expect.stringMatching(/^UID:.*evt-1/), // the same event replaces its old entry
        'DTSTAMP:20261213T080000Z',
        'DTSTART:20270306T130000Z',
        'DURATION:PT2H',
        'SUMMARY:Rock Night',
        'LOCATION:Palace Grounds',
        'URL:https://tickets.example/events/evt-1',
        'END:VEVENT',
      ]),
    );
  });

  it('escapes commas, semicolons, backslashes and line breaks', () => {
    const file = icsFile(
      { ...rock, name: 'Rock, Paper; Scissors \\ Live', venue: 'Hall A\r\nGate 2\nLeft' },
      NOW,
    );

    expect(line(file, 'SUMMARY')).toBe('SUMMARY:Rock\\, Paper\\; Scissors \\\\ Live');
    expect(line(file, 'LOCATION')).toBe('LOCATION:Hall A\\nGate 2\\nLeft');
  });

  it('never lets a name add lines of its own', () => {
    const file = icsFile({ ...rock, name: 'Fun\rEND:VEVENT\nBEGIN:VALARM' }, NOW);

    expect(lines(file).filter((text) => text === 'END:VEVENT')).toHaveLength(1);
    expect(lines(file)).not.toContain('BEGIN:VALARM');
  });

  it('folds long lines at 75 bytes without cutting a character in two', () => {
    const name = '🎸 Überfest '.repeat(12).trim();

    const file = icsFile({ ...rock, name }, NOW);

    for (const text of file.split('\r\n')) {
      expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(75);
      expect(text).not.toMatch(/\p{Cs}/u); // half of a surrogate pair
    }
    expect(line(file, 'SUMMARY')).toBe(`SUMMARY:${name}`);
  });
});

describe('googleCalendarUrl', () => {
  it('opens a new Google Calendar entry with the same start, end, venue and link', () => {
    const url = new URL(googleCalendarUrl({ ...rock, name: 'Rock & Roll #1' }));

    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Rock & Roll #1');
    expect(url.searchParams.get('dates')).toBe('20270306T130000Z/20270306T150000Z');
    expect(url.searchParams.get('location')).toBe('Palace Grounds');
    expect(url.searchParams.get('details')).toContain(rock.url);
  });
});

describe('icsFileName', () => {
  it.each([
    ['Rock Night', 'rock-night.ics'],
    ['Jazz: Live! / 2027', 'jazz-live-2027.ics'],
    ['संगीत संध्या', 'संगीत-संध्या.ics'],
    ['!!!', 'event.ics'],
  ])('names the file for %s: %s', (name, file) => {
    expect(icsFileName(name)).toBe(file);
  });
});
