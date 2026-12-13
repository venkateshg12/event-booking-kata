import type { Mail } from './mailer.js';

// The link emails hold nothing anyone typed except the address.
const linkEmail = (
  to: string,
  subject: string,
  intro: string,
  button: string,
  link: string,
): Mail => ({
  to,
  subject,
  text: `${intro}\n\n${link}\n\nThe link works once, for 10 minutes.`,
  html: `<p>${intro}</p><p><a href="${link}">${button}</a></p><p>The link works once, for 10 minutes.</p>`,
});

export const activationEmail = (to: string, link: string) =>
  linkEmail(
    to,
    'Activate your account',
    'Welcome to Seatwise! Activate your account to log in.',
    'Activate my account',
    link,
  );

export const passwordResetEmail = (to: string, link: string) =>
  linkEmail(
    to,
    'Reset your password',
    'You asked to reset your password. If it was not you, ignore this email.',
    'Choose a new password',
    link,
  );

// The booking emails (backend/background-jobs §1). Event names and venues are typed by
// admins and names by users, so everything put into the HTML is escaped.

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]!);

// A subject is one line, whatever was typed.
const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ');

// The server can't know the reader's time zone; the events are in India,
// so emails use India time and say so: "Sat, 6 Mar 2027, 6:30 PM IST".
export function formatEmailDate(date: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${parts.dayPeriod} IST`;
}

// Like the web app: "₹500", "₹1.50", "Free" (prices are in paise).
export function formatEmailPrice(paise: number) {
  if (paise === 0) return 'Free';
  const decimals = paise % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(paise / 100);
}

const ticketCount = (tickets: number) => `${tickets} ${tickets === 1 ? 'ticket' : 'tickets'}`;
const ticketsLine = (tickets: number, totalPrice: number) =>
  `${ticketCount(tickets)} · ${formatEmailPrice(totalPrice)}`;

type EventDetails = { name: string; venue: string; startsAt: Date };
type BookingDetails = { name: string; event: EventDetails; tickets: number; totalPrice: number };

// Each paragraph is a list of lines: plain text as typed, HTML escaped.
const mail = (to: string, subject: string, paragraphs: string[][]): Mail => ({
  to,
  subject: oneLine(subject),
  text: paragraphs.map((lines) => lines.join('\n')).join('\n\n'),
  html: paragraphs.map((lines) => `<p>${lines.map(escapeHtml).join('<br>')}</p>`).join(''),
});

const eventLines = ({ name, venue, startsAt }: EventDetails) => [
  name,
  formatEmailDate(startsAt),
  venue,
];

export const bookingConfirmedEmail = (to: string, booking: BookingDetails) =>
  mail(to, `Booking confirmed: ${booking.event.name}`, [
    [`Hi ${booking.name},`],
    ['Your booking is confirmed.'],
    [...eventLines(booking.event), ticketsLine(booking.tickets, booking.totalPrice)],
    ['You can see it, or cancel it, under My bookings.'],
  ]);

export const bookingCancelledEmail = (to: string, booking: BookingDetails) =>
  mail(to, `Booking cancelled: ${booking.event.name}`, [
    [`Hi ${booking.name},`],
    [
      `Your booking of ${ticketCount(booking.tickets)} is cancelled, and the seats have been given back.`,
    ],
    [...eventLines(booking.event), ticketsLine(booking.tickets, booking.totalPrice)],
  ]);

export const eventCancelledEmail = (
  to: string,
  {
    name,
    event,
    bookings,
  }: { name: string; event: EventDetails; bookings: { tickets: number; totalPrice: number }[] },
) =>
  mail(to, `Event cancelled: ${event.name}`, [
    [`Hi ${name},`],
    [
      `${event.name} has been cancelled by the organiser, so your bookings for it are cancelled too.`,
    ],
    eventLines(event),
    [
      'Your cancelled bookings:',
      ...bookings.map((booking) => ticketsLine(booking.tickets, booking.totalPrice)),
    ],
  ]);
