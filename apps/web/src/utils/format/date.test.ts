import { describe, expect, it } from 'vitest';

import {
  formatCardDate,
  formatDateTile,
  formatFullDate,
  formatShortDate,
  formatShortDateTime,
} from './date';

// docs/design.md §3: dates show in the user's own time zone. Tests run in India
// time (vitest.config.ts sets TZ), so 13:00 UTC is 6:30 PM.
const saturdayEvening = '2027-03-06T13:00:00.000Z'; // Sat 6 Mar 2027, 6:30 PM IST
const sundayOnTheHour = '2027-03-07T10:30:00.000Z'; // Sun 7 Mar 2027, 4:00 PM IST
const lateUtcNextDayHere = '2027-03-31T20:00:00.000Z'; // Thu 1 Apr 2027, 1:30 AM IST

describe('formatCardDate', () => {
  it('shows the weekday, day, month and time in capitals', () => {
    expect(formatCardDate(saturdayEvening)).toBe('SAT, 6 MAR · 6:30 PM');
  });

  it('leaves out :00 on the hour', () => {
    expect(formatCardDate(sundayOnTheHour)).toBe('SUN, 7 MAR · 4 PM');
  });

  it('uses the local day, not the UTC day', () => {
    expect(formatCardDate(lateUtcNextDayHere)).toBe('THU, 1 APR · 1:30 AM');
  });
});

describe('formatDateTile', () => {
  it('gives the month and the day for the date tile', () => {
    expect(formatDateTile(saturdayEvening)).toEqual({ month: 'MAR', day: '6' });
  });

  it('uses the local day', () => {
    expect(formatDateTile(lateUtcNextDayHere)).toEqual({ month: 'APR', day: '1' });
  });
});

describe('formatFullDate', () => {
  it('writes the date out in full for dialogs and booking cards', () => {
    expect(formatFullDate(saturdayEvening)).toBe('Saturday, 6 March 2027 at 6:30 PM');
  });

  it('keeps :00 on the hour', () => {
    expect(formatFullDate(sundayOnTheHour)).toBe('Sunday, 7 March 2027 at 4:00 PM');
  });
});

describe('formatShortDate', () => {
  it('shows the day and month, as in "booked 11 Dec"', () => {
    expect(formatShortDate('2026-12-11T06:00:00.000Z')).toBe('11 Dec');
  });
});

describe('formatShortDateTime', () => {
  it('shows the day, month and time for the admin table', () => {
    expect(formatShortDateTime(saturdayEvening)).toBe('6 Mar, 6:30 PM');
  });

  it('leaves out :00 on the hour', () => {
    expect(formatShortDateTime(sundayOnTheHour)).toBe('7 Mar, 4 PM');
  });
});
