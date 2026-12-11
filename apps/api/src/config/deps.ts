import {
  GMAIL_SENDER_EMAIL,
  GMAIL_SENDER_REFRESH_TOKEN,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
} from '../constants/env.js';
import { prismaBookingRepository } from '../repositories/booking.repository.js';
import { prismaEventRepository } from '../repositories/event.repository.js';
import { prismaSessionRepository } from '../repositories/session.repository.js';
import { prismaUserRepository } from '../repositories/user.repository.js';
import { prismaVerificationLinkRepository } from '../repositories/verificationLink.repository.js';
import type { AuthDeps } from '../services/auth.service.js';
import type { BookingDeps } from '../services/booking.service.js';
import type { EventDeps } from '../services/event.service.js';
import { googleVerifier } from '../utils/auth/google.js';
import { bcryptHasher } from '../utils/auth/password.js';
import { systemClock } from '../utils/date/date.js';
import { gmailMailer } from '../utils/email/gmailMailer.js';
import { consoleMailer } from '../utils/email/mailer.js';
import { prisma } from './db.js';

// Send real email only when Gmail is set up.
const mailer = GMAIL_SENDER_REFRESH_TOKEN
  ? gmailMailer({
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      refreshToken: GMAIL_SENDER_REFRESH_TOKEN,
      sender: GMAIL_SENDER_EMAIL,
    })
  : consoleMailer;

export type AppDeps = AuthDeps & EventDeps & BookingDeps;

// The real implementations. Tests can pass their own instead.
export const createDeps = (): AppDeps => ({
  users: prismaUserRepository(prisma),
  sessions: prismaSessionRepository(prisma),
  links: prismaVerificationLinkRepository(prisma),
  events: prismaEventRepository(prisma),
  bookings: prismaBookingRepository(prisma),
  hasher: bcryptHasher,
  mailer,
  google: googleVerifier(GOOGLE_CLIENT_ID),
  clock: systemClock,
});
