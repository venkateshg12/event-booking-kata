# JWT Authentication

Design and code for sign-up, login, Google sign-in and password reset.

---

## 1. The idea

After login the server gives the browser two tokens:

| Token         | Lasts      | Job                                       | Cookie is sent to        |
| ------------- | ---------- | ----------------------------------------- | ------------------------ |
| Access token  | 15 minutes | Proves who you are on every request       | every request            |
| Refresh token | 30 days    | Gets a new access token when the old ends | `/api/auth/refresh` only |

- Both are in **httpOnly cookies**, so JavaScript cannot read or steal them.
- Every login creates a **session row** in the database. Deleting the row logs that device out at once.
- The short access token limits the damage if it leaks. The refresh token means the user does not have to log in every 15 minutes.

## 2. Endpoints

| Method and path                        | Login needed   | What it does                            | In the brief? |
| -------------------------------------- | -------------- | --------------------------------------- | ------------- |
| `POST /api/auth/register`              | No             | Creates a normal user. Does not log in. | Yes           |
| `POST /api/auth/login`                 | No             | Checks the password, sets both cookies  | Yes           |
| `POST /api/auth/google`                | No             | Signs in or signs up with Google        | Extra         |
| `POST /api/auth/refresh`               | Refresh cookie | New access token and new refresh token  | Extra         |
| `POST /api/auth/logout`                | No             | Deletes the session, clears the cookies | Extra         |
| `GET /api/auth/me`                     | Yes            | Returns the logged-in user              | Extra         |
| `POST /api/auth/password/forgot`       | No             | Sends a reset link                      | Extra         |
| `POST /api/auth/password/reset/:token` | No             | Sets a new password                     | Extra         |

## 3. How each flow works

### Register

```
check input → email already used? (409) → hash password → save user as USER → 201
```

### Login

```
find user by email → compare password → create session → sign both tokens → set cookies
        └─ either one wrong → 401 "Invalid email or password"
```

### Google sign-in and sign-up

One button and one endpoint do both.

```
browser: user picks a Google account → Google gives the browser an ID token
browser: POST /api/auth/google { credential: <ID token> }
server:  ask Google's library: is it real, unexpired and made for OUR app?
           ├─ Google account seen before        → log in
           ├─ email already registered          → link Google to it, remove its password, log out old sessions
           └─ new                               → create the account (no password), log in
server:  create session → set the same two cookies as a normal login
```

Why remove the password when linking? Register does not check that you own the email. Someone could register with your email first. When you sign in with Google, you prove it is yours, so their password must stop working. You can set a new one with "forgot password".

### A protected request

```
read access cookie → verify signature and expiry → session still in database? → run the request
                              └─ expired → 401 "Token expired"
```

### Refresh

```
browser gets 401
  → POST /api/auth/refresh (sends the refresh cookie)
  → server checks the token and the session
  → server replaces both tokens (rotation)
  → browser repeats the original request
```

Each refresh token works **once**. If an old one appears again, someone copied it, so the session is deleted. There is a 10-second grace period for two tabs refreshing together.

### Logout

```
read session id from the access cookie (even if expired) → delete session → clear cookies
```

### Forgot and reset password

```
forgot:  email → user exists? → save HASH of a random token (10 min) → send link
         The reply is the same whether the email exists or not.
reset:   token + new password → link valid and unused? → save new password → delete ALL sessions
```

## 4. Security choices

| Choice                                   | Protects against                                |
| ---------------------------------------- | ----------------------------------------------- |
| Passwords hashed with bcrypt             | A leaked database revealing passwords           |
| httpOnly cookies                         | A script on the page stealing tokens (XSS)      |
| `SameSite=Lax`                           | Other websites sending requests as you (CSRF)   |
| `Secure` in production                   | Cookies travelling over plain HTTP              |
| Separate secret and audience per token   | A refresh token being used as an access token   |
| Session checked on every request         | A logged-out token still working                |
| Refresh token rotation                   | A copied refresh token being reused             |
| Same message for wrong email or password | Finding out which emails have accounts          |
| Only the hash of a reset token is stored | A leaked database being used to reset passwords |
| `role` from the client is ignored        | Anyone registering as admin                     |
| Google token checked on the server       | A made-up or another app's token being accepted |
| Linking Google removes the old password  | Someone who pre-registered your email           |

Not covered yet: rate limiting on login and forgot password. It is planned separately.

## 5. Where the files go

```
packages/shared/src/auth.ts          input checks, PublicUser type
apps/api/
├── prisma.config.ts
├── prisma/schema.prisma             User, Session, VerificationLink
└── src/
    ├── app.ts
    ├── config/          db.ts, deps.ts
    ├── constants/       env.ts, http.ts, appErrorCode.ts, verificationLinkType.ts
    ├── routes/          auth.route.ts
    ├── controllers/     auth.controller.ts
    ├── services/        auth.service.ts
    ├── repositories/    user, session, verificationLink
    ├── middleware/      authenticate, requireAdmin, errorHandler, notFound
    ├── types/           auth.types.ts, express.d.ts
    └── utils/
        ├── api/         apiEnvelope.ts
        ├── auth/        password.ts, jwt.ts, cookies.ts, token.ts, google.ts
        ├── date/        date.ts
        ├── email/       sendMail.ts
        └── errors/      appError.ts, appAssert.ts, catchError.ts
```

A request travels: **route → controller → service → repository → database**.

The service receives its repositories, password hasher, mailer and clock from outside. Tests pass in fakes, so most of them need no database.

## 6. Build order (test first)

Do one row at a time: write the tests, see them fail, commit; write the code, see them pass, commit.
Take only the parts of each file that the row needs. The code below shows the finished files.

| #   | Feature         | Tests (red)                     | Code (green)                                                                           |
| --- | --------------- | ------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | Register        | `register` tests (unit and API) | database setup, envelope, errors, error handler, password, user repository, `register` |
| 2   | Login           | `login` tests, cookie test      | `jwt.ts`, `cookies.ts`, session repository, `login`                                    |
| 3   | Protected route | `/me` tests                     | `authenticate`, `requireAdmin`, `getUser`                                              |
| 4   | Refresh         | `refresh` tests                 | `refresh`                                                                              |
| 5   | Logout          | logout test                     | `logout`                                                                               |
| 6   | Password reset  | `password reset` tests          | `token.ts`, link repository, mailer, `forgotPassword`, `resetPassword`                 |
| 7   | Google sign-in  | `Google sign-in` tests          | `google.ts`, `findByGoogleId`, `linkGoogle`, `loginWithGoogle`                         |

## 7. Setup

**Packages** (from the repo root):

```bash
pnpm --filter @event-booking/api add '@event-booking/shared@workspace:*' @prisma/client@7.10.1 @prisma/adapter-pg@7.10.1 dotenv bcrypt cookie-parser jsonwebtoken zod@4.6.7 google-auth-library@11.4.0
pnpm --filter @event-booking/api add -D prisma@7.10.1 @types/bcrypt @types/cookie-parser @types/jsonwebtoken
```

**`pnpm-workspace.yaml`**: add these under `allowBuilds` **before** installing:

```yaml
bcrypt: true
prisma: true
'@prisma/engines': true
```

**`.env`** (also add the names, without values, to `.env.example`). Make each secret with `openssl rand -hex 32`:

```bash
NODE_ENV=development
CLIENT_URL=http://localhost:5173
JWT_SECRET=
JWT_REFRESH_SECRET=
GOOGLE_CLIENT_ID=
```

**Google client ID** (only needed for the Google button):

1. Open [Google Cloud Console](https://console.cloud.google.com/) and pick or create a project.
2. Set up the OAuth consent screen: app name, your email, audience "External".
3. Go to Credentials → Create credentials → OAuth client ID → **Web application**.
4. Under **Authorized JavaScript origins** add `http://localhost`, `http://localhost:5173` and, later, your live frontend URL.
5. Copy the client ID into `.env` as `GOOGLE_CLIENT_ID`, and into `apps/web/.env` as `VITE_GOOGLE_CLIENT_ID`.

No client secret is needed. Without a client ID, the button is hidden and email login still works.

**Ignore the generated Prisma code:**

- add `**/generated/` to `.gitignore` and `.prettierignore`
- add `'**/generated/**'` to `ignores` in `eslint.config.mjs`

**`apps/api/package.json`** scripts:

```json
"build": "prisma generate && tsc -p tsconfig.build.json",
"typecheck": "prisma generate && tsc --noEmit",
"test": "prisma generate && vitest run",
"db:migrate": "prisma migrate dev",
"db:deploy": "prisma migrate deploy"
```

**`apps/api/vitest.config.ts`**: add inside `env`:

```ts
JWT_SECRET: 'test-access-secret-only-for-tests',
JWT_REFRESH_SECRET: 'test-refresh-secret-only-for-tests',
```

**Create the tables** (after adding the schema in section 8):

```bash
cd apps/api
pnpm db:migrate --name auth                                                                  # dev database
DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test pnpm db:deploy   # test database
```

The test database is kept in memory, so run the second command again after restarting Docker.

**CI** (`.github/workflows/ci.yml`): add this step before `pnpm test`:

```yaml
- run: pnpm --filter @event-booking/api db:deploy
  env:
    DATABASE_URL: ${{ env.TEST_DATABASE_URL }}
```

## 8. Backend code

#### `packages/shared/src/auth.ts`: add at the bottom

```ts
// Forgot and reset password
export const forgotPasswordSchema = z.object({ email: emailField });
export type ForgotPasswordSchema = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({ password: newPasswordField });
export type ResetPasswordSchema = z.infer<typeof resetPasswordSchema>;

// What the API sends back. Never includes the password or its hash.
export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'ADMIN';
  createdAt: string;
};

// Google sign-in: the ID token Google gives the browser
export const googleAuthSchema = z.object({ credential: z.string().min(1) });
```

#### `packages/shared/src/index.ts`

```ts
// Public entry point of the shared package.
export * from './auth.js';
```

### Database

#### `apps/api/prisma.config.ts`

```ts
import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

// Prisma 7 does not read .env by itself.
config({ path: '../../.env', quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
```

#### `apps/api/prisma/schema.prisma`

```prisma
generator client {
  provider            = "prisma-client"
  output              = "../src/generated/prisma"
  importFileExtension = "js"
}

datasource db {
  provider = "postgresql"
}

enum Role {
  USER
  ADMIN
}

model User {
  id           String   @id @default(uuid())
  name         String
  email        String   @unique
  passwordHash String? // empty for accounts made with Google
  googleId     String?  @unique
  role         Role     @default(USER)
  createdAt    DateTime @default(now()) @db.Timestamptz

  sessions          Session[]
  verificationLinks VerificationLink[]
}

// One row per login. Deleting the row logs that device out.
model Session {
  id             String    @id @default(uuid())
  userId         String
  userAgent      String?
  refreshJti     String
  prevRefreshJti String?
  rotatedAt      DateTime? @db.Timestamptz
  expiresAt      DateTime  @db.Timestamptz
  createdAt      DateTime  @default(now()) @db.Timestamptz

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}

// Password reset links. Only the hash of the token is stored.
model VerificationLink {
  id        String   @id @default(uuid())
  userId    String
  type      String
  tokenHash String   @unique
  expiresAt DateTime @db.Timestamptz
  createdAt DateTime @default(now()) @db.Timestamptz

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}
```

#### `apps/api/src/config/db.ts`

```ts
import { PrismaPg } from '@prisma/adapter-pg';

import { DATABASE_URL } from '../constants/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: DATABASE_URL }),
});
```

### Constants

#### `apps/api/src/constants/env.ts`

```ts
const getEnv = (key: string, defaultValue?: string) => {
  const value = process.env[key] || defaultValue;

  if (value === undefined) {
    throw new Error(`Missing environment variable ${key}`);
  }

  return value;
};

export const NODE_ENV = getEnv('NODE_ENV', 'development');
export const PORT = getEnv('PORT', '4000');
export const DATABASE_URL = getEnv('DATABASE_URL');
export const CLIENT_URL = getEnv('CLIENT_URL', 'http://localhost:5173');
// Optional: without it, Google sign-in is switched off.
export const GOOGLE_CLIENT_ID = getEnv('GOOGLE_CLIENT_ID', '');
export const JWT_SECRET = getEnv('JWT_SECRET');
export const JWT_REFRESH_SECRET = getEnv('JWT_REFRESH_SECRET');
```

`http.ts`, `appErrorCode.ts` and `verificationLinkType.ts` are also used. The code needs these names:

- status codes `OK`, `CREATED`, `BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INTERNAL_SERVER_ERROR` and the type `HttpStatusCode`
- `appErrorCode.InvalidAccessToken`, `appErrorCode.TokenExpired`, `appErrorCode.Forbidden`
- `VerificationLinkType.PasswordReset`

### Responses and errors

#### `apps/api/src/utils/api/apiEnvelope.ts`

```ts
export type ApiError = { message: string; code?: string; field?: string };

export type ApiEnvelope<T> = {
  status: 'success' | 'error';
  data: T | null;
  meta?: Record<string, unknown>;
  errors?: ApiError[];
};

export const ok = <T>(data: T, meta?: Record<string, unknown>): ApiEnvelope<T> => ({
  status: 'success',
  data,
  meta,
});

export const fail = (...errors: ApiError[]): ApiEnvelope<null> => ({
  status: 'error',
  data: null,
  errors,
});
```

#### `apps/api/src/utils/errors/appError.ts`

```ts
import type { appErrorCode } from '../../constants/appErrorCode.js';
import type { HttpStatusCode } from '../../constants/http.js';

// An error we expect, which knows which HTTP status it should become.
export class AppError extends Error {
  constructor(
    public readonly statusCode: HttpStatusCode,
    message: string,
    public readonly errorCode?: appErrorCode,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
```

#### `apps/api/src/utils/errors/appAssert.ts`

```ts
import type { appErrorCode } from '../../constants/appErrorCode.js';
import type { HttpStatusCode } from '../../constants/http.js';
import { AppError } from './appError.js';

// "This must be true, otherwise respond with this error."
export function appAssert(
  condition: unknown,
  statusCode: HttpStatusCode,
  message: string,
  errorCode?: appErrorCode,
): asserts condition {
  if (!condition) throw new AppError(statusCode, message, errorCode);
}
```

#### `apps/api/src/utils/errors/catchError.ts`

```ts
import type { NextFunction, Request, Response } from 'express';

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

// Sends anything an async handler throws to the errorHandler middleware.
export const catchError =
  (handler: Handler) => async (req: Request, res: Response, next: NextFunction) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(error);
    }
  };
```

#### `apps/api/src/middleware/errorHandler.ts`

```ts
import type { ErrorRequestHandler } from 'express';
import { z } from 'zod';

import { BAD_REQUEST, INTERNAL_SERVER_ERROR } from '../constants/http.js';
import { fail } from '../utils/api/apiEnvelope.js';
import { clearAuthCookies, REFRESH_PATH } from '../utils/auth/cookies.js';
import { AppError } from '../utils/errors/appError.js';

// Express only treats this as an error handler if it has all four arguments.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  // A failed refresh means the login is over.
  if (req.originalUrl === REFRESH_PATH) clearAuthCookies(res);

  if (error instanceof z.ZodError) {
    const errors = error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    res.status(BAD_REQUEST).json(fail(...errors));
    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json(fail({ message: error.message, code: error.errorCode }));
    return;
  }

  if (error?.type === 'entity.parse.failed') {
    res.status(BAD_REQUEST).json(fail({ message: 'Invalid JSON' }));
    return;
  }

  console.error(error);
  res.status(INTERNAL_SERVER_ERROR).json(fail({ message: 'Something went wrong' }));
};
```

#### `apps/api/src/middleware/notFound.ts`

```ts
import type { RequestHandler } from 'express';

import { NOT_FOUND } from '../constants/http.js';
import { fail } from '../utils/api/apiEnvelope.js';

export const notFound: RequestHandler = (_req, res) => {
  res.status(NOT_FOUND).json(fail({ message: 'Route not found' }));
};
```

### Auth helpers

#### `apps/api/src/utils/auth/password.ts`

```ts
import bcrypt from 'bcrypt';

import { NODE_ENV } from '../../constants/env.js';

// An interface, so unit tests can use a fast fake instead of bcrypt.
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  compare(password: string, hash: string): Promise<boolean>;
}

// Fewer rounds in tests only, to keep them fast.
const ROUNDS = NODE_ENV === 'test' ? 4 : 12;

export const bcryptHasher: PasswordHasher = {
  hash: (password) => bcrypt.hash(password, ROUNDS),
  compare: (password, hash) => bcrypt.compare(password, hash),
};
```

#### `apps/api/src/utils/auth/jwt.ts`

```ts
import jwt from 'jsonwebtoken';

import { JWT_REFRESH_SECRET, JWT_SECRET } from '../../constants/env.js';
import type { Role } from '../../types/auth.types.js';

export type AccessTokenPayload = { userId: string; sessionId: string; role: Role };
export type RefreshTokenPayload = { sessionId: string; jti: string };

// The algorithm is fixed, and each token has its own secret and audience,
// so one kind of token can never be used as the other.
const ALGORITHM = 'HS256';

export const signAccessToken = ({ userId, sessionId, role }: AccessTokenPayload) =>
  jwt.sign({ userId, sessionId, role }, JWT_SECRET, {
    algorithm: ALGORITHM,
    audience: 'access',
    expiresIn: '15m',
  });

export const signRefreshToken = ({ sessionId, jti }: RefreshTokenPayload) =>
  jwt.sign({ sessionId }, JWT_REFRESH_SECRET, {
    algorithm: ALGORITHM,
    audience: 'refresh',
    expiresIn: '30d',
    jwtid: jti,
  });

const verify = <T>(token: string, secret: string, audience: string, ignoreExpiration = false) => {
  try {
    const payload = jwt.verify(token, secret, {
      algorithms: [ALGORITHM],
      audience,
      ignoreExpiration,
    }) as T;
    return { payload, expired: false };
  } catch (error) {
    return { payload: null, expired: error instanceof jwt.TokenExpiredError };
  }
};

export const verifyAccessToken = (token: string) =>
  verify<AccessTokenPayload>(token, JWT_SECRET, 'access');

// Only for logout: we still want to know which session to delete after 15 minutes.
export const readExpiredAccessToken = (token: string) =>
  verify<AccessTokenPayload>(token, JWT_SECRET, 'access', true);

export const verifyRefreshToken = (token: string) =>
  verify<RefreshTokenPayload>(token, JWT_REFRESH_SECRET, 'refresh');
```

#### `apps/api/src/utils/auth/cookies.ts`

```ts
import type { CookieOptions, Response } from 'express';

import { NODE_ENV } from '../../constants/env.js';
import { THIRTY_DAYS_MS } from '../date/date.js';

export const REFRESH_PATH = '/api/auth/refresh';

const base: CookieOptions = {
  httpOnly: true, // JavaScript can't read it
  sameSite: 'lax', // not sent from other websites' forms
  secure: NODE_ENV === 'production', // HTTPS only when live
};

export const setAuthCookies = (res: Response, accessToken: string, refreshToken: string) => {
  // The cookie lives 30 days, but the token inside it expires after 15 minutes.
  // That way logout can still tell which session to delete.
  res.cookie('accessToken', accessToken, { ...base, maxAge: THIRTY_DAYS_MS });
  res.cookie('refreshToken', refreshToken, { ...base, maxAge: THIRTY_DAYS_MS, path: REFRESH_PATH });
};

export const clearAuthCookies = (res: Response) => {
  res.clearCookie('accessToken', base);
  res.clearCookie('refreshToken', { ...base, path: REFRESH_PATH });
};
```

#### `apps/api/src/utils/auth/token.ts`

```ts
import { createHash, randomBytes } from 'node:crypto';

// The user gets the token by email; the database only keeps its hash.
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const createToken = () => {
  const token = randomBytes(32).toString('hex');
  return { token, tokenHash: hashToken(token) };
};
```

#### `apps/api/src/utils/auth/google.ts`

```ts
import { OAuth2Client } from 'google-auth-library';

export type GoogleProfile = { googleId: string; email: string; name: string };

// An interface, so tests never call Google.
export interface GoogleVerifier {
  /** Returns the user's details, or null if the token can't be trusted. */
  verify(credential: string): Promise<GoogleProfile | null>;
}

export const googleVerifier = (clientId: string): GoogleVerifier => {
  const client = new OAuth2Client();

  return {
    async verify(credential) {
      if (!clientId) return null;

      try {
        // Checks Google's signature, the expiry, and that the token was made for OUR app.
        const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
        const payload = ticket.getPayload();
        if (!payload?.email || !payload.email_verified) return null;

        const email = payload.email.toLowerCase();
        const name = (payload.name || email).slice(0, 100);
        return { googleId: payload.sub, email, name };
      } catch {
        return null;
      }
    },
  };
};
```

#### `apps/api/src/utils/date/date.ts`

```ts
export const TEN_MINUTES_MS = 10 * 60 * 1000;
export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// Passed into services, so tests can move time forward.
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
```

#### `apps/api/src/utils/email/sendMail.ts`

```ts
export interface Mailer {
  sendPasswordReset(email: string, link: string): Promise<void>;
}

// Prints the link in the terminal. Swap in a real email provider later.
export const consoleMailer: Mailer = {
  async sendPasswordReset(email, link) {
    console.log(`Password reset link for ${email}: ${link}`);
  },
};
```

#### `apps/api/src/types/auth.types.ts`

```ts
export type Role = 'USER' | 'ADMIN';
```

#### `apps/api/src/types/express.d.ts`

```ts
import type { Role } from './auth.types.js';

declare global {
  // Filled in by the authenticate middleware.
  namespace Express {
    interface Request {
      userId?: string;
      sessionId?: string;
      role?: Role;
    }
  }
}

export {};
```

### Repositories

#### `apps/api/src/repositories/user.repository.ts`

```ts
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Role } from '../types/auth.types.js';

export type UserRecord = {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  googleId: string | null;
  role: Role;
  createdAt: Date;
};

export type NewUser = {
  name: string;
  email: string;
  passwordHash?: string;
  googleId?: string;
};

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  findByGoogleId(googleId: string): Promise<UserRecord | null>;
  create(data: NewUser): Promise<UserRecord>;
  /** Connects Google to an existing account and removes its password. */
  linkGoogle(id: string, googleId: string): Promise<UserRecord>;
  updatePassword(id: string, passwordHash: string): Promise<void>;
}

export const prismaUserRepository = (prisma: PrismaClient): UserRepository => ({
  findByEmail: (email) => prisma.user.findUnique({ where: { email } }),
  findById: (id) => prisma.user.findUnique({ where: { id } }),
  findByGoogleId: (googleId) => prisma.user.findUnique({ where: { googleId } }),
  create: (data) => prisma.user.create({ data }),
  linkGoogle: (id, googleId) =>
    prisma.user.update({ where: { id }, data: { googleId, passwordHash: null } }),
  async updatePassword(id, passwordHash) {
    await prisma.user.update({ where: { id }, data: { passwordHash } });
  },
});
```

#### `apps/api/src/repositories/session.repository.ts`

```ts
import type { PrismaClient } from '../generated/prisma/client.js';

export type SessionRecord = {
  id: string;
  userId: string;
  refreshJti: string;
  prevRefreshJti: string | null;
  rotatedAt: Date | null;
  expiresAt: Date;
};

export type NewSession = {
  userId: string;
  userAgent?: string;
  refreshJti: string;
  expiresAt: Date;
};

export interface SessionRepository {
  create(data: NewSession): Promise<SessionRecord>;
  findById(id: string): Promise<SessionRecord | null>;
  /** Swaps the refresh token id, only if `oldJti` is still current. Returns false otherwise. */
  rotate(id: string, oldJti: string, newJti: string, now: Date, expiresAt: Date): Promise<boolean>;
  delete(id: string): Promise<void>;
  deleteByUserId(userId: string): Promise<void>;
}

export const prismaSessionRepository = (prisma: PrismaClient): SessionRepository => ({
  create: (data) => prisma.session.create({ data }),
  findById: (id) => prisma.session.findUnique({ where: { id } }),
  async rotate(id, oldJti, newJti, now, expiresAt) {
    // One conditional update, so two refreshes at once can't both win.
    const { count } = await prisma.session.updateMany({
      where: { id, refreshJti: oldJti },
      data: { refreshJti: newJti, prevRefreshJti: oldJti, rotatedAt: now, expiresAt },
    });
    return count === 1;
  },
  async delete(id) {
    await prisma.session.deleteMany({ where: { id } });
  },
  async deleteByUserId(userId) {
    await prisma.session.deleteMany({ where: { userId } });
  },
});
```

#### `apps/api/src/repositories/verificationLink.repository.ts`

```ts
import { VerificationLinkType } from '../constants/verificationLinkType.js';
import type { PrismaClient } from '../generated/prisma/client.js';

export interface VerificationLinkRepository {
  /** Removes the user's older reset links and saves this one. */
  replacePasswordReset(userId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  /** Uses up a valid link and returns its user. A link works only once. */
  consumePasswordReset(tokenHash: string, now: Date): Promise<string | null>;
}

const type = VerificationLinkType.PasswordReset;

export const prismaVerificationLinkRepository = (
  prisma: PrismaClient,
): VerificationLinkRepository => ({
  async replacePasswordReset(userId, tokenHash, expiresAt) {
    await prisma.$transaction([
      prisma.verificationLink.deleteMany({ where: { userId, type } }),
      prisma.verificationLink.create({ data: { userId, type, tokenHash, expiresAt } }),
    ]);
  },
  async consumePasswordReset(tokenHash, now) {
    const link = await prisma.verificationLink.findUnique({ where: { tokenHash } });
    if (!link || link.type !== type || link.expiresAt <= now) return null;

    // If two requests arrive together, only one of them deletes the row.
    const { count } = await prisma.verificationLink.deleteMany({ where: { id: link.id } });
    return count === 1 ? link.userId : null;
  },
});
```

### Service

#### `apps/api/src/services/auth.service.ts`

```ts
import { randomUUID } from 'node:crypto';

import type { LoginInSchema, PublicUser, RegisterSchema } from '@event-booking/shared';

import { appErrorCode } from '../constants/appErrorCode.js';
import { CLIENT_URL } from '../constants/env.js';
import { BAD_REQUEST, CONFLICT, UNAUTHORIZED } from '../constants/http.js';
import type { SessionRepository } from '../repositories/session.repository.js';
import type { UserRecord, UserRepository } from '../repositories/user.repository.js';
import type { VerificationLinkRepository } from '../repositories/verificationLink.repository.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/auth/jwt.js';
import type { GoogleVerifier } from '../utils/auth/google.js';
import type { PasswordHasher } from '../utils/auth/password.js';
import { createToken, hashToken } from '../utils/auth/token.js';
import { TEN_MINUTES_MS, THIRTY_DAYS_MS, type Clock } from '../utils/date/date.js';
import type { Mailer } from '../utils/email/sendMail.js';
import { appAssert } from '../utils/errors/appAssert.js';

export type AuthDeps = {
  users: UserRepository;
  sessions: SessionRepository;
  links: VerificationLinkRepository;
  hasher: PasswordHasher;
  google: GoogleVerifier;
  mailer: Mailer;
  clock: Clock;
};

// Two browser tabs can refresh at the same moment. For this long, the
// token that was just replaced is still accepted.
const REUSE_GRACE_MS = 10 * 1000;

const INVALID_LOGIN = 'Invalid email or password';
const RESET_MESSAGE = 'If an account with that email exists, a reset link has been sent.';

// Never send the password hash to the client.
const toPublicUser = ({ id, name, email, role, createdAt }: UserRecord): PublicUser => ({
  id,
  name,
  email,
  role,
  createdAt: createdAt.toISOString(),
});

export function createAuthService(deps: AuthDeps) {
  const { users, sessions, links, hasher, google, mailer, clock } = deps;
  const thirtyDaysFromNow = () => new Date(clock().getTime() + THIRTY_DAYS_MS);

  // Used by both password login and Google login.
  const startSession = async (user: UserRecord, userAgent?: string) => {
    const jti = randomUUID();
    const session = await sessions.create({
      userId: user.id,
      userAgent,
      refreshJti: jti,
      expiresAt: thirtyDaysFromNow(),
    });

    return {
      user: toPublicUser(user),
      accessToken: signAccessToken({ userId: user.id, sessionId: session.id, role: user.role }),
      refreshToken: signRefreshToken({ sessionId: session.id, jti }),
    };
  };

  return {
    async register({ name, email, password }: RegisterSchema) {
      appAssert(!(await users.findByEmail(email)), CONFLICT, 'Email is already registered');

      const passwordHash = await hasher.hash(password);
      const user = await users.create({ name, email, passwordHash });
      return toPublicUser(user);
    },

    async login({ email, password, userAgent }: LoginInSchema) {
      const user = await users.findByEmail(email);
      // Same message for both cases, so nobody can find out which emails exist.
      // Accounts made with Google have no password, so they get it too.
      appAssert(user?.passwordHash, UNAUTHORIZED, INVALID_LOGIN);
      appAssert(await hasher.compare(password, user.passwordHash), UNAUTHORIZED, INVALID_LOGIN);

      return startSession(user, userAgent);
    },

    // Sign-in and sign-up in one: the account is created the first time.
    async loginWithGoogle(credential: string, userAgent?: string) {
      const profile = await google.verify(credential);
      appAssert(profile, UNAUTHORIZED, 'Google sign-in failed');

      let user = await users.findByGoogleId(profile.googleId);

      if (!user) {
        const existing = await users.findByEmail(profile.email);

        if (existing) {
          // We never verified that email at register, so someone else may have
          // created this account. Google proves who owns it: remove the old
          // password and log out whoever was using it.
          user = await users.linkGoogle(existing.id, profile.googleId);
          await sessions.deleteByUserId(existing.id);
        } else {
          user = await users.create(profile);
        }
      }

      return startSession(user, userAgent);
    },

    // Each refresh token works once. Seeing an old one again means it was
    // copied, so the whole session is deleted.
    async refresh(refreshToken: string) {
      const invalid = [
        UNAUTHORIZED,
        'Please log in again',
        appErrorCode.InvalidAccessToken,
      ] as const;

      const { payload } = verifyRefreshToken(refreshToken);
      appAssert(payload, ...invalid);

      const now = clock();
      const session = await sessions.findById(payload.sessionId);
      appAssert(session && session.expiresAt > now, ...invalid);

      const user = await users.findById(session.userId);
      appAssert(user, ...invalid);

      let jti: string = randomUUID();
      const rotated = await sessions.rotate(session.id, payload.jti, jti, now, thirtyDaysFromNow());

      if (!rotated) {
        const latest = await sessions.findById(session.id);
        const justReplaced =
          latest?.prevRefreshJti === payload.jti &&
          latest.rotatedAt !== null &&
          now.getTime() - latest.rotatedAt.getTime() < REUSE_GRACE_MS;

        if (!latest || !justReplaced) {
          await sessions.delete(session.id);
          appAssert(false, ...invalid);
        }
        jti = latest.refreshJti;
      }

      return {
        accessToken: signAccessToken({ userId: user.id, sessionId: session.id, role: user.role }),
        refreshToken: signRefreshToken({ sessionId: session.id, jti }),
      };
    },

    logout: (sessionId: string) => sessions.delete(sessionId),

    async getUser(userId: string) {
      const user = await users.findById(userId);
      appAssert(user, UNAUTHORIZED, 'Please log in again', appErrorCode.InvalidAccessToken);
      return toPublicUser(user);
    },

    async forgotPassword(email: string) {
      const user = await users.findByEmail(email);

      if (user) {
        const { token, tokenHash } = createToken();
        const expiresAt = new Date(clock().getTime() + TEN_MINUTES_MS);
        await links.replacePasswordReset(user.id, tokenHash, expiresAt);
        await mailer.sendPasswordReset(user.email, `${CLIENT_URL}/password/reset/${token}`);
      }

      return { message: RESET_MESSAGE };
    },

    async resetPassword(token: string, password: string) {
      const userId = await links.consumePasswordReset(hashToken(token), clock());
      appAssert(userId, BAD_REQUEST, 'Invalid or expired reset link');

      await users.updatePassword(userId, await hasher.hash(password));
      // Log out every device: whoever knew the old password loses access.
      await sessions.deleteByUserId(userId);

      return { message: 'Password reset successful' };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
```

### Middleware, controller, routes and app

#### `apps/api/src/middleware/authenticate.ts`

```ts
import { appErrorCode } from '../constants/appErrorCode.js';
import { UNAUTHORIZED } from '../constants/http.js';
import type { SessionRepository } from '../repositories/session.repository.js';
import { verifyAccessToken } from '../utils/auth/jwt.js';
import type { Clock } from '../utils/date/date.js';
import { appAssert } from '../utils/errors/appAssert.js';
import { catchError } from '../utils/errors/catchError.js';

export const authenticate = (sessions: SessionRepository, clock: Clock) =>
  catchError(async (req, _res, next) => {
    const token: unknown = req.cookies?.accessToken;
    appAssert(
      typeof token === 'string',
      UNAUTHORIZED,
      'Not logged in',
      appErrorCode.InvalidAccessToken,
    );

    const { payload, expired } = verifyAccessToken(token);
    appAssert(
      payload,
      UNAUTHORIZED,
      expired ? 'Token expired' : 'Invalid token',
      expired ? appErrorCode.TokenExpired : appErrorCode.InvalidAccessToken,
    );

    // A valid token isn't enough: the session must still exist, so that
    // logout takes effect immediately.
    const session = await sessions.findById(payload.sessionId);
    appAssert(
      session && session.expiresAt > clock(),
      UNAUTHORIZED,
      'Session expired',
      appErrorCode.InvalidAccessToken,
    );

    req.userId = payload.userId;
    req.sessionId = payload.sessionId;
    req.role = payload.role;
    next();
  });
```

#### `apps/api/src/middleware/requireAdmin.ts`

```ts
import type { RequestHandler } from 'express';

import { appErrorCode } from '../constants/appErrorCode.js';
import { FORBIDDEN } from '../constants/http.js';
import { appAssert } from '../utils/errors/appAssert.js';

// Use after authenticate.
export const requireAdmin: RequestHandler = (req, _res, next) => {
  appAssert(req.role === 'ADMIN', FORBIDDEN, 'Admins only', appErrorCode.Forbidden);
  next();
};
```

#### `apps/api/src/controllers/auth.controller.ts`

```ts
import {
  forgotPasswordSchema,
  googleAuthSchema,
  loginInSchema,
  registerSchema,
  resetPasswordSchema,
} from '@event-booking/shared';

import { appErrorCode } from '../constants/appErrorCode.js';
import { CREATED, OK, UNAUTHORIZED } from '../constants/http.js';
import type { AuthService } from '../services/auth.service.js';
import { ok } from '../utils/api/apiEnvelope.js';
import { clearAuthCookies, setAuthCookies } from '../utils/auth/cookies.js';
import { readExpiredAccessToken } from '../utils/auth/jwt.js';
import { appAssert } from '../utils/errors/appAssert.js';
import { catchError } from '../utils/errors/catchError.js';

export const createAuthController = (auth: AuthService) => ({
  register: catchError(async (req, res) => {
    const data = registerSchema.parse(req.body);
    const user = await auth.register(data);
    res.status(CREATED).json(ok(user));
  }),

  login: catchError(async (req, res) => {
    const data = loginInSchema.parse({ ...req.body, userAgent: req.get('user-agent') });
    const { user, accessToken, refreshToken } = await auth.login(data);
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  }),

  google: catchError(async (req, res) => {
    const { credential } = googleAuthSchema.parse(req.body);
    const { user, accessToken, refreshToken } = await auth.loginWithGoogle(
      credential,
      req.get('user-agent'),
    );
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  }),

  refresh: catchError(async (req, res) => {
    const token: unknown = req.cookies?.refreshToken;
    appAssert(
      typeof token === 'string',
      UNAUTHORIZED,
      'Please log in again',
      appErrorCode.InvalidAccessToken,
    );

    const { accessToken, refreshToken } = await auth.refresh(token);
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(null));
  }),

  // Always succeeds, even if the login has already expired.
  logout: catchError(async (req, res) => {
    const token: unknown = req.cookies?.accessToken;
    if (typeof token === 'string') {
      const { payload } = readExpiredAccessToken(token);
      if (payload) await auth.logout(payload.sessionId);
    }
    clearAuthCookies(res);
    res.status(OK).json(ok(null));
  }),

  me: catchError(async (req, res) => {
    res.status(OK).json(ok(await auth.getUser(req.userId!)));
  }),

  forgotPassword: catchError(async (req, res) => {
    const { email } = forgotPasswordSchema.parse(req.body);
    res.status(OK).json(ok(await auth.forgotPassword(email)));
  }),

  resetPassword: catchError(async (req, res) => {
    const { password } = resetPasswordSchema.parse(req.body);
    res.status(OK).json(ok(await auth.resetPassword(String(req.params.token), password)));
  }),
});
```

#### `apps/api/src/routes/auth.route.ts`

```ts
import { Router, type RequestHandler } from 'express';

import { createAuthController } from '../controllers/auth.controller.js';
import type { AuthService } from '../services/auth.service.js';

// Mounted at /api/auth
export function createAuthRouter(auth: AuthService, authenticate: RequestHandler): Router {
  const router = Router();
  const controller = createAuthController(auth);

  router.post('/register', controller.register);
  router.post('/login', controller.login);
  router.post('/google', controller.google);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticate, controller.me);
  router.post('/password/forgot', controller.forgotPassword);
  router.post('/password/reset/:token', controller.resetPassword);

  return router;
}
```

#### `apps/api/src/config/deps.ts`

```ts
import { GOOGLE_CLIENT_ID } from '../constants/env.js';
import { prismaSessionRepository } from '../repositories/session.repository.js';
import { prismaUserRepository } from '../repositories/user.repository.js';
import { prismaVerificationLinkRepository } from '../repositories/verificationLink.repository.js';
import type { AuthDeps } from '../services/auth.service.js';
import { googleVerifier } from '../utils/auth/google.js';
import { bcryptHasher } from '../utils/auth/password.js';
import { systemClock } from '../utils/date/date.js';
import { consoleMailer } from '../utils/email/sendMail.js';
import { prisma } from './db.js';

// The real implementations. Tests pass their own instead.
export const createDeps = (): AuthDeps => ({
  users: prismaUserRepository(prisma),
  sessions: prismaSessionRepository(prisma),
  links: prismaVerificationLinkRepository(prisma),
  hasher: bcryptHasher,
  google: googleVerifier(GOOGLE_CLIENT_ID),
  mailer: consoleMailer,
  clock: systemClock,
});
```

#### `apps/api/src/app.ts`

```ts
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';

import { createDeps } from './config/deps.js';
import { authenticate } from './middleware/authenticate.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { createAuthRouter } from './routes/auth.route.js';
import { createAuthService, type AuthDeps } from './services/auth.service.js';

/**
 * Builds the Express application without starting a server, so tests can
 * call it directly through Supertest.
 */
export function createApp(deps: AuthDeps = createDeps()): Express {
  const app = express();

  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const auth = createAuthService(deps);
  app.use('/api/auth', createAuthRouter(auth, authenticate(deps.sessions, deps.clock)));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
```

## 9. Tests

### `apps/api/test/fakes/auth.fakes.ts`

```ts
import { randomUUID } from 'node:crypto';

import type {
  SessionRecord,
  SessionRepository,
} from '../../src/repositories/session.repository.js';
import type { UserRecord, UserRepository } from '../../src/repositories/user.repository.js';
import type { VerificationLinkRepository } from '../../src/repositories/verificationLink.repository.js';
import type { AuthDeps } from '../../src/services/auth.service.js';
import type { GoogleProfile } from '../../src/utils/auth/google.js';

// In-memory versions of everything the auth service needs.
export function createFakeDeps() {
  const users: UserRecord[] = [];
  const sessions = new Map<string, SessionRecord>();
  const links = new Map<string, { userId: string; expiresAt: Date }>();
  const sentLinks: string[] = [];
  // Pretend Google: put a token and the account it belongs to in here.
  const googleTokens = new Map<string, GoogleProfile>();
  let now = new Date();

  const userRepository: UserRepository = {
    findByEmail: async (email) => users.find((user) => user.email === email) ?? null,
    findById: async (id) => users.find((user) => user.id === id) ?? null,
    findByGoogleId: async (googleId) => users.find((user) => user.googleId === googleId) ?? null,
    async create(data) {
      const user: UserRecord = {
        id: randomUUID(),
        role: 'USER',
        createdAt: now,
        passwordHash: null,
        googleId: null,
        ...data,
      };
      users.push(user);
      return user;
    },
    async linkGoogle(id, googleId) {
      const user = users.find((item) => item.id === id)!;
      Object.assign(user, { googleId, passwordHash: null });
      return user;
    },
    async updatePassword(id, passwordHash) {
      const user = users.find((item) => item.id === id);
      if (user) user.passwordHash = passwordHash;
    },
  };

  const sessionRepository: SessionRepository = {
    async create({ userId, refreshJti, expiresAt }) {
      const session: SessionRecord = {
        id: randomUUID(),
        userId,
        refreshJti,
        expiresAt,
        prevRefreshJti: null,
        rotatedAt: null,
      };
      sessions.set(session.id, session);
      return { ...session };
    },
    async findById(id) {
      const session = sessions.get(id);
      return session ? { ...session } : null;
    },
    async rotate(id, oldJti, newJti, rotatedAt, expiresAt) {
      const session = sessions.get(id);
      if (!session || session.refreshJti !== oldJti) return false;
      Object.assign(session, {
        refreshJti: newJti,
        prevRefreshJti: oldJti,
        rotatedAt,
        expiresAt,
      });
      return true;
    },
    async delete(id) {
      sessions.delete(id);
    },
    async deleteByUserId(userId) {
      for (const [id, session] of sessions) {
        if (session.userId === userId) sessions.delete(id);
      }
    },
  };

  const linkRepository: VerificationLinkRepository = {
    async replacePasswordReset(userId, tokenHash, expiresAt) {
      links.set(tokenHash, { userId, expiresAt });
    },
    async consumePasswordReset(tokenHash, at) {
      const link = links.get(tokenHash);
      if (!link || link.expiresAt <= at) return null;
      links.delete(tokenHash);
      return link.userId;
    },
  };

  const deps: AuthDeps = {
    users: userRepository,
    sessions: sessionRepository,
    links: linkRepository,
    hasher: {
      hash: async (password) => `hashed:${password}`,
      compare: async (password, hash) => hash === `hashed:${password}`,
    },
    google: {
      verify: async (credential) => googleTokens.get(credential) ?? null,
    },
    mailer: {
      async sendPasswordReset(_email, link) {
        sentLinks.push(link);
      },
    },
    clock: () => now,
  };

  return {
    deps,
    users,
    sessions,
    sentLinks,
    googleTokens,
    advanceTime(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}
```

### `apps/api/test/unit/auth.service.test.ts`

```ts
import { beforeEach, describe, expect, it } from 'vitest';

import { createAuthService } from '../../src/services/auth.service.js';
import { createFakeDeps } from '../fakes/auth.fakes.js';

const input = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};
const credentials = { email: input.email, password: input.password };

let fakes: ReturnType<typeof createFakeDeps>;
let auth: ReturnType<typeof createAuthService>;

beforeEach(() => {
  fakes = createFakeDeps();
  auth = createAuthService(fakes.deps);
});

describe('register', () => {
  it('creates a USER and does not return the password', async () => {
    const user = await auth.register(input);

    expect(user).toMatchObject({ email: input.email, role: 'USER' });
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('stores a hash, not the password', async () => {
    await auth.register(input);

    expect(fakes.users[0]?.passwordHash).toBe('hashed:secret123');
  });

  it('rejects an email that is already registered', async () => {
    await auth.register(input);

    await expect(auth.register(input)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('login', () => {
  beforeEach(async () => {
    await auth.register(input);
  });

  it('creates a session and returns both tokens', async () => {
    const result = await auth.login(credentials);

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(fakes.sessions.size).toBe(1);
  });

  it.each([
    ['wrong password', { ...credentials, password: 'nope-nope' }],
    ['unknown email', { ...credentials, email: 'who@example.com' }],
  ])('gives the same error for a %s', async (_case, attempt) => {
    await expect(auth.login(attempt)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Invalid email or password',
    });
  });
});

describe('refresh', () => {
  beforeEach(async () => {
    await auth.register(input);
  });

  it('returns a new refresh token', async () => {
    const { refreshToken } = await auth.login(credentials);

    const next = await auth.refresh(refreshToken);

    expect(next.refreshToken).not.toBe(refreshToken);
  });

  it('allows the previous token for a few seconds (two tabs at once)', async () => {
    const { refreshToken } = await auth.login(credentials);
    await auth.refresh(refreshToken);

    await expect(auth.refresh(refreshToken)).resolves.toHaveProperty('accessToken');
  });

  it('deletes the session when an old token is used again later', async () => {
    const { refreshToken } = await auth.login(credentials);
    await auth.refresh(refreshToken);
    fakes.advanceTime(11_000);

    await expect(auth.refresh(refreshToken)).rejects.toMatchObject({ statusCode: 401 });
    expect(fakes.sessions.size).toBe(0);
  });
});

describe('password reset', () => {
  const lastToken = () => fakes.sentLinks.at(-1)!.split('/').at(-1)!;

  beforeEach(async () => {
    await auth.register(input);
  });

  it('answers the same way for an unknown email and sends nothing', async () => {
    const known = await auth.forgotPassword(input.email);
    const unknown = await auth.forgotPassword('who@example.com');

    expect(unknown).toEqual(known);
    expect(fakes.sentLinks).toHaveLength(1);
  });

  it('changes the password and logs out every session', async () => {
    await auth.login(credentials);
    await auth.forgotPassword(input.email);

    await auth.resetPassword(lastToken(), 'new-secret-1');

    expect(fakes.sessions.size).toBe(0);
    await expect(auth.login({ ...credentials, password: 'new-secret-1' })).resolves.toBeTruthy();
  });

  it('rejects a link that was already used', async () => {
    await auth.forgotPassword(input.email);
    await auth.resetPassword(lastToken(), 'new-secret-1');

    await expect(auth.resetPassword(lastToken(), 'new-secret-2')).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('rejects a link older than 10 minutes', async () => {
    await auth.forgotPassword(input.email);
    fakes.advanceTime(11 * 60 * 1000);

    await expect(auth.resetPassword(lastToken(), 'new-secret-1')).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe('Google sign-in', () => {
  const profile = { googleId: 'google-123', email: input.email, name: 'Asha Rao' };

  beforeEach(() => {
    fakes.googleTokens.set('good-token', profile);
  });

  it('creates an account without a password the first time', async () => {
    const { user } = await auth.loginWithGoogle('good-token');

    expect(user).toMatchObject({ email: input.email, role: 'USER' });
    expect(fakes.users[0]?.passwordHash).toBeNull();
    expect(fakes.sessions.size).toBe(1);
  });

  it('uses the same account the next time', async () => {
    const first = await auth.loginWithGoogle('good-token');
    const second = await auth.loginWithGoogle('good-token');

    expect(second.user.id).toBe(first.user.id);
    expect(fakes.users).toHaveLength(1);
  });

  it('links an existing email account and removes its password and old logins', async () => {
    const registered = await auth.register(input);
    await auth.login(credentials);

    const { user } = await auth.loginWithGoogle('good-token');

    expect(user.id).toBe(registered.id);
    expect(fakes.sessions.size).toBe(1); // only the new Google login
    await expect(auth.login(credentials)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects a token Google does not accept', async () => {
    await expect(auth.loginWithGoogle('fake-token')).rejects.toMatchObject({ statusCode: 401 });
    expect(fakes.users).toHaveLength(0);
  });
});
```

### `apps/api/test/api/auth.test.ts`

```ts
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

const sentLinks: string[] = [];
const app = createApp({
  ...createDeps(),
  // Pretend Google, so the test needs no internet or real account.
  google: {
    verify: async (credential) =>
      credential === 'good-token'
        ? { googleId: 'google-123', email: 'ravi@example.com', name: 'Ravi' }
        : null,
  },
  mailer: {
    async sendPasswordReset(_email, link) {
      sentLinks.push(link);
    },
  },
});

const account = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};
const credentials = { email: account.email, password: account.password };

const register = () => request(app).post('/api/auth/register').send(account);

// An agent keeps cookies between requests, like a browser does.
const loggedIn = async () => {
  await register();
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send(credentials).expect(200);
  return agent;
};

beforeEach(async () => {
  await prisma.user.deleteMany(); // sessions and links are deleted with their user
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/auth/register', () => {
  it('returns 201 with the user and no password', async () => {
    const res = await register().expect(201);

    expect(res.body.data).toMatchObject({ email: account.email, role: 'USER' });
    expect(res.body.data).not.toHaveProperty('passwordHash');
  });

  it('ignores a role sent by the client', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...account, role: 'ADMIN' })
      .expect(201);

    expect(res.body.data.role).toBe('USER');
  });

  it('returns 400 for invalid input', async () => {
    await request(app).post('/api/auth/register').send({ email: 'nope' }).expect(400);
  });

  it('returns 409 for a duplicate email', async () => {
    await register();

    await register().expect(409);
  });
});

describe('login, me, refresh and logout', () => {
  it('sets both cookies as httpOnly', async () => {
    await register();

    const res = await request(app).post('/api/auth/login').send(credentials).expect(200);

    const cookies = String(res.headers['set-cookie']);
    expect(cookies).toMatch(/accessToken=.*HttpOnly/);
    expect(cookies).toMatch(/refreshToken=.*Path=\/api\/auth\/refresh/);
  });

  it('returns the logged-in user from /me', async () => {
    const agent = await loggedIn();

    const res = await agent.get('/api/auth/me').expect(200);

    expect(res.body.data.email).toBe(account.email);
  });

  it('returns 401 from /me without a cookie', async () => {
    await request(app).get('/api/auth/me').expect(401);
  });

  it('refreshes the tokens', async () => {
    const agent = await loggedIn();

    await agent.post('/api/auth/refresh').expect(200);
    await agent.get('/api/auth/me').expect(200);
  });

  it('logs out, so the old cookie stops working', async () => {
    await register();
    const login = await request(app).post('/api/auth/login').send(credentials);
    const cookie = String(login.headers['set-cookie']).match(/accessToken=[^;]+/)![0];

    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(200);

    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });
});

describe('password reset', () => {
  it('lets the user log in with the new password, once per link', async () => {
    await register();
    await request(app).post('/api/auth/password/forgot').send({ email: account.email }).expect(200);
    const token = sentLinks.at(-1)!.split('/').at(-1);
    const reset = () =>
      request(app).post(`/api/auth/password/reset/${token}`).send({ password: 'new-secret-1' });

    await reset().expect(200);
    await reset().expect(400);

    await request(app)
      .post('/api/auth/login')
      .send({ ...credentials, password: 'new-secret-1' })
      .expect(200);
  });
});

describe('POST /api/auth/google', () => {
  it('signs a new user up and logs them in', async () => {
    const agent = request.agent(app);

    await agent.post('/api/auth/google').send({ credential: 'good-token' }).expect(200);

    const res = await agent.get('/api/auth/me').expect(200);
    expect(res.body.data.email).toBe('ravi@example.com');
  });

  it('returns 401 for a bad token', async () => {
    await request(app).post('/api/auth/google').send({ credential: 'bad-token' }).expect(401);
  });
});
```

## 10. Frontend

For when `apps/web` exists. When a request gets a 401, the app refreshes once, then repeats the request. If the refresh fails, the user is logged out.

### `apps/web/src/lib/http.ts`

```ts
import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';

import { useAuthStore } from '../store/auth.store';

export const http = axios.create({ baseURL: '/api' });

// A 401 from these means "wrong details", so refreshing would not help.
const NO_REFRESH = [
  '/auth/login',
  '/auth/register',
  '/auth/google',
  '/auth/refresh',
  '/auth/password',
];

// One refresh at a time. Every request that fails meanwhile waits for it.
let refreshing: Promise<unknown> | null = null;

type RetriableRequest = InternalAxiosRequestConfig & { retried?: boolean };

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const request = error.config as RetriableRequest | undefined;
    const skip = NO_REFRESH.some((path) => request?.url?.startsWith(path));

    if (error.response?.status !== 401 || !request || request.retried || skip) {
      return Promise.reject(error);
    }

    request.retried = true;
    try {
      refreshing ??= http.post('/auth/refresh').finally(() => {
        refreshing = null;
      });
      await refreshing;
    } catch {
      useAuthStore.getState().clearUser();
      return Promise.reject(error);
    }
    return http(request); // try the original request again
  },
);
```

### `apps/web/src/store/auth.store.ts`

```ts
import type { PublicUser } from '@event-booking/shared';
import { create } from 'zustand';

type AuthState = {
  user: PublicUser | null;
  setUser: (user: PublicUser) => void;
  clearUser: () => void;
};

// Only the user's details. The tokens stay in httpOnly cookies.
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
  clearUser: () => set({ user: null }),
}));
```

### `apps/web/src/api/auth.ts`

```ts
import type { LoginInSchema, PublicUser, RegisterSchema } from '@event-booking/shared';

import { http } from '../lib/http';

type Envelope<T> = { data: T };

export const register = async (body: RegisterSchema) =>
  (await http.post<Envelope<PublicUser>>('/auth/register', body)).data.data;

export const login = async (body: LoginInSchema) =>
  (await http.post<Envelope<PublicUser>>('/auth/login', body)).data.data;

// Works for both sign-in and sign-up.
export const googleLogin = async (credential: string) =>
  (await http.post<Envelope<PublicUser>>('/auth/google', { credential })).data.data;

export const getMe = async () => (await http.get<Envelope<PublicUser>>('/auth/me')).data.data;

export const logout = async () => {
  await http.post('/auth/logout');
};

export const forgotPassword = async (email: string) => {
  await http.post('/auth/password/forgot', { email });
};

export const resetPassword = async (token: string, password: string) => {
  await http.post(`/auth/password/reset/${token}`, { password });
};
```

### Google button

Put `<GoogleSignInButton />` on both the Login and the Register page.

#### `apps/web/src/lib/google/google.d.ts`

```ts
// Types for the parts of Google's script that we use.
export {};

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }): void;
          renderButton(element: HTMLElement, options: { text?: string; width?: number }): void;
        };
      };
    };
  }
}
```

#### `apps/web/src/lib/google/loadGsi.ts`

```ts
let loading: Promise<void> | null = null;

// Adds Google's sign-in script to the page, only once.
export function loadGoogleScript() {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null; // allow another try
      script.remove();
      reject(new Error('Could not load Google sign-in'));
    };
    document.head.appendChild(script);
  });

  return loading;
}
```

#### `apps/web/src/hooks/auth/useGoogleLogin.ts`

```ts
import { useMutation } from '@tanstack/react-query';

import { googleLogin } from '../../api/auth';
import { useAuthStore } from '../../store/auth.store';

export function useGoogleLogin() {
  const setUser = useAuthStore((state) => state.setUser);

  return useMutation({ mutationFn: googleLogin, onSuccess: (user) => setUser(user) });
}
```

#### `apps/web/src/components/auth/GoogleSignInButton.tsx`

```tsx
import { useEffect, useRef } from 'react';

import { useGoogleLogin } from '../../hooks/auth/useGoogleLogin';
import { loadGoogleScript } from '../../lib/google/loadGsi';

const clientId: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID;

// Use on both the Login and the Register page.
export function GoogleSignInButton() {
  const container = useRef<HTMLDivElement>(null);
  const { mutate, isError } = useGoogleLogin();

  useEffect(() => {
    if (!clientId) return;

    loadGoogleScript()
      .then(() => {
        if (!window.google || !container.current) return;

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) => mutate(credential),
        });
        window.google.accounts.id.renderButton(container.current, {
          text: 'continue_with',
          width: 300,
        });
      })
      .catch((error: unknown) => console.error(error));
  }, [mutate]);

  // No client ID configured: just don't show the button.
  if (!clientId) return null;

  return (
    <div>
      <div ref={container} />
      {isError && <p className="text-sm text-red-600">Google sign-in failed. Please try again.</p>}
    </div>
  );
}
```
