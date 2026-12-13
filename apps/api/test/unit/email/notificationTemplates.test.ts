import { describe, expect, it } from 'vitest';

import {
  bookingCancelledEmail,
  bookingConfirmedEmail,
  escapeHtml,
  eventCancelledEmail,
  formatEmailDate,
  formatEmailPrice,
} from '../../../src/utils/email/templates.js';

// backend/background-jobs §8: the booking emails. Text an admin typed (event names,
// venues) and a user's name go into the HTML, so all of it is escaped.
const event = {
  name: 'Rock Night',
  venue: 'Palace Grounds',
  startsAt: new Date('2027-03-06T13:00:00.000Z'), // 6:30 PM in India
};

describe('formatEmailDate and formatEmailPrice', () => {
  // The server can't know the reader's time zone; the events are in India.
  it('writes the date and time in India time, saying so', () => {
    expect(formatEmailDate(event.startsAt)).toBe('Sat, 6 Mar 2027, 6:30 PM IST');
  });

  it('writes prices like the web app: rupees, or Free', () => {
    expect(formatEmailPrice(100000)).toBe('₹1,000');
    expect(formatEmailPrice(150)).toBe('₹1.50');
    expect(formatEmailPrice(0)).toBe('Free');
  });
});

describe('bookingConfirmedEmail', () => {
  const mail = bookingConfirmedEmail('asha@example.com', {
    name: 'Asha Rao',
    event,
    tickets: 2,
    totalPrice: 100000,
  });

  it('is addressed to the booker, with the event in the subject', () => {
    expect(mail).toMatchObject({
      to: 'asha@example.com',
      subject: 'Booking confirmed: Rock Night',
    });
  });

  it.each([
    'Asha Rao',
    'Rock Night',
    'Palace Grounds',
    'Sat, 6 Mar 2027, 6:30 PM IST',
    '2 tickets',
    '₹1,000',
  ])('says %s in the text and the HTML', (part) => {
    expect(mail.text).toContain(part);
    expect(mail.html).toContain(part);
  });

  it('says "1 ticket" and "Free" for one free ticket', () => {
    const one = bookingConfirmedEmail('a@example.com', {
      name: 'A',
      event,
      tickets: 1,
      totalPrice: 0,
    });

    expect(one.text).toContain('1 ticket');
    expect(one.text).not.toContain('1 tickets');
    expect(one.text).toContain('Free');
  });
});

describe('bookingCancelledEmail', () => {
  it('says what was cancelled, and that the seats are given back', () => {
    const mail = bookingCancelledEmail('asha@example.com', {
      name: 'Asha Rao',
      event,
      tickets: 3,
      totalPrice: 150000,
    });

    expect(mail.subject).toBe('Booking cancelled: Rock Night');
    expect(mail.text).toContain('3 tickets');
    expect(mail.text).toContain('Sat, 6 Mar 2027, 6:30 PM IST');
    expect(mail.text).toMatch(/seats.*given back/i);
  });
});

describe('eventCancelledEmail', () => {
  it('lists every booking the user had for the event', () => {
    const mail = eventCancelledEmail('asha@example.com', {
      name: 'Asha Rao',
      event,
      bookings: [
        { tickets: 2, totalPrice: 100000 },
        { tickets: 1, totalPrice: 50000 },
      ],
    });

    expect(mail.subject).toBe('Event cancelled: Rock Night');
    expect(mail.text).toContain('2 tickets · ₹1,000');
    expect(mail.text).toContain('1 ticket · ₹500');
    expect(mail.text).toMatch(/cancelled/i);
  });
});

describe('escaping', () => {
  it('escapes the five HTML characters', () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe(
      '&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;',
    );
  });

  it('never puts typed markup into the HTML', () => {
    const mail = bookingConfirmedEmail('asha@example.com', {
      name: '<img src=x onerror=alert(1)>',
      event: { ...event, name: '<script>alert(1)</script>', venue: 'Rock & "Roll" Hall' },
      tickets: 1,
      totalPrice: 0,
    });

    expect(mail.html).not.toContain('<script>');
    expect(mail.html).not.toContain('<img');
    expect(mail.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(mail.html).toContain('Rock &amp; &quot;Roll&quot; Hall');
    // Plain text is not HTML: it stays as typed.
    expect(mail.text).toContain('<script>alert(1)</script>');
  });

  it('keeps a typed line break out of the subject', () => {
    const mail = bookingConfirmedEmail('asha@example.com', {
      name: 'Asha',
      event: { ...event, name: 'Rock\r\nBcc: everyone@example.com' },
      tickets: 1,
      totalPrice: 0,
    });

    expect(mail.subject).not.toMatch(/[\r\n]/);
  });
});
