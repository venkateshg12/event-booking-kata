import { prisma } from '../config/db.js';
import { insertNewEvents, type NewEvent } from '../repositories/event.repository.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Events dated from `now`, so they are always upcoming. `hour` is UTC:
// 13:00 is 6:30 PM in India. Money is in paise (E4), so 50000 is ₹500.
type Plan = Omit<NewEvent, 'startsAt'> & { inDays: number; hour: number; minute?: number };

const plans: Plan[] = [
  // Concerts
  {
    code: 'DEMO-ROCK-NIGHT',
    name: 'Rock Night',
    venue: 'Palace Grounds',
    category: 'concert',
    inDays: 3,
    hour: 13,
    price: 50000,
    seatsAvailable: 240,
  },
  {
    code: 'DEMO-JAZZ-EVENING',
    name: 'Jazz Evening',
    venue: 'Town Hall',
    category: 'concert',
    inDays: 5,
    hour: 14,
    minute: 30,
    price: 80000,
    seatsAvailable: 120,
  },
  {
    code: 'DEMO-INDIE-LIVE',
    name: 'Indie Live Sessions',
    venue: 'The Humming Tree',
    category: 'concert',
    inDays: 9,
    hour: 14,
    price: 60000,
    seatsAvailable: 6,
  }, // few seats left
  {
    code: 'DEMO-SUFI-NIGHT',
    name: 'Sufi Night',
    venue: 'Chowdiah Memorial Hall',
    category: 'concert',
    inDays: 14,
    hour: 13,
    minute: 30,
    price: 120000,
    seatsAvailable: 300,
  },
  {
    code: 'DEMO-OPEN-AIR',
    name: 'Open Air Electronic Festival',
    venue: 'Jayamahal Grounds',
    category: 'concert',
    inDays: 28,
    hour: 12,
    price: 150000,
    seatsAvailable: 500,
  },

  // Conferences
  {
    code: 'DEMO-TECH-SUMMIT',
    name: 'Tech Summit',
    venue: 'Convention Centre',
    category: 'conference',
    inDays: 7,
    hour: 3,
    minute: 30,
    price: 250000,
    seatsAvailable: 400,
  },
  {
    code: 'DEMO-DEVOPS-DAY',
    name: 'DevOps Day',
    venue: 'Tech Park Auditorium',
    category: 'conference',
    inDays: 12,
    hour: 4,
    price: 0,
    seatsAvailable: 150,
  }, // free
  {
    code: 'DEMO-AI-WORKSHOP',
    name: 'AI in Practice Workshop',
    venue: 'Innovation Hub',
    category: 'conference',
    inDays: 20,
    hour: 4,
    price: 99900,
    seatsAvailable: 80,
  },
  {
    code: 'DEMO-FOUNDERS-MEET',
    name: 'Startup Founders Meetup',
    venue: 'The Hive Co-working',
    category: 'conference',
    inDays: 35,
    hour: 12,
    price: 49900,
    seatsAvailable: 60,
  },

  // Sports
  {
    code: 'DEMO-CITY-MARATHON',
    name: 'City Marathon',
    venue: 'Cubbon Park',
    category: 'sports',
    inDays: 16,
    hour: 0,
    minute: 30,
    price: 0,
    seatsAvailable: 1000,
  }, // free
  {
    code: 'DEMO-T20-CLASH',
    name: 'T20 Clash: Bengaluru vs Mumbai',
    venue: 'Chinnaswamy Stadium',
    category: 'sports',
    inDays: 11,
    hour: 13,
    price: 200000,
    seatsAvailable: 0,
  }, // sold out
  {
    code: 'DEMO-BADMINTON-CUP',
    name: 'Open Badminton Cup',
    venue: 'Kanteerava Indoor Stadium',
    category: 'sports',
    inDays: 25,
    hour: 5,
    price: 30000,
    seatsAvailable: 200,
  },
  {
    code: 'DEMO-KABADDI-NIGHT',
    name: 'Kabaddi League Night',
    venue: 'Koramangala Indoor Stadium',
    category: 'sports',
    inDays: 40,
    hour: 14,
    price: 40000,
    seatsAvailable: 350,
  },

  // Theatre
  {
    code: 'DEMO-HAMLET',
    name: 'Hamlet',
    venue: 'Ranga Shankara',
    category: 'theatre',
    inDays: 4,
    hour: 13,
    minute: 30,
    price: 75000,
    seatsAvailable: 90,
  },
  {
    code: 'DEMO-STANDUP-NIGHT',
    name: 'Stand-up Comedy Night',
    venue: 'Good Shepherd Auditorium',
    category: 'theatre',
    inDays: 8,
    hour: 14,
    price: 45000,
    seatsAvailable: 160,
  },
  {
    code: 'DEMO-MIDSUMMER',
    name: "A Midsummer Night's Dream",
    venue: 'Rangoli Metro Art Centre',
    category: 'theatre',
    inDays: 22,
    hour: 13,
    price: 100000,
    seatsAvailable: 200,
  },
];

// The demo events as of `now`.
export const demoEvents = (now: Date): NewEvent[] =>
  plans.map(({ inDays, hour, minute = 0, ...event }) => {
    const day = new Date(now.getTime() + inDays * DAY_MS);
    const startsAt = new Date(
      Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute),
    );
    return { ...event, startsAt };
  });

// Adds the demo events that are not there yet. Safe to run again: an event
// already saved (same code) keeps its seats, bookings and everything else.
export async function seedDemoEvents(now = new Date()) {
  const events = demoEvents(now);
  const created = await insertNewEvents(prisma, events);
  return { created, existing: events.length - created };
}

// Demo events are for trying the app by hand, never for the live database.
export function assertDemoSeedAllowed(env: { NODE_ENV?: string }) {
  if (env.NODE_ENV === 'production') {
    throw new Error('The demo seed does not run in production.');
  }
}
