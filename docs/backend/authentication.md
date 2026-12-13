# Authentication

Register with an activation email, login, forgot/reset password and Google sign-in.

Register, login, refresh, logout and `/me` are **already built**. This file adds the rest.

## How to read this file

| Mark       | What to do                                           |
| ---------- | ---------------------------------------------------- |
| 🟢 NEW     | Create the file, paste the whole block               |
| 🔁 REPLACE | Open the file, delete everything, paste the block    |
| ✏️ YOU     | Not copy-paste: your own values, or clicks in a site |

Every code block in sections 3, 4 and 7 is a **complete file**.

Add all of this **before** starting events. The 🔁 files would overwrite any event code in them.

---

## 1. How it works

### Tokens

| Token         | Lasts      | Job                                       | Cookie is sent to        |
| ------------- | ---------- | ----------------------------------------- | ------------------------ |
| Access token  | 15 minutes | Proves who you are on every request       | every request            |
| Refresh token | 30 days    | Gets a new access token when the old ends | `/api/auth/refresh` only |

Both are httpOnly cookies. Every login creates a session row; deleting it logs that device out.

### Endpoints

| Method and path                        | What it does                                   | Status  |
| -------------------------------------- | ---------------------------------------------- | ------- |
| `POST /api/auth/register`              | Creates the user and emails an activation link | Changes |
| `POST /api/auth/login`                 | Logs in. 403 if the account isn't activated    | Changes |
| `POST /api/auth/verify/:token`         | Activates the account and logs in              | New     |
| `POST /api/auth/verify/resend`         | Emails a new activation link                   | New     |
| `POST /api/auth/password/forgot`       | Emails a reset link                            | New     |
| `POST /api/auth/password/reset/:token` | Sets a new password, logs out every device     | New     |
| `POST /api/auth/google`                | Signs in or signs up with Google               | New     |
| `POST /api/auth/refresh`               | New pair of tokens                             | Built   |
| `POST /api/auth/logout`                | Deletes the session                            | Built   |
| `GET /api/auth/me`                     | The logged-in user                             | Built   |
| `PATCH /api/auth/me`                   | Changes the name (U1)                          | Built   |
| `POST /api/auth/password/change`       | Replaces the password, logs out other devices  | Built   |
| `GET /api/auth/session`                | The logged-in user, or `null` for a guest      | Built   |

### Activation

```
register → save user (verified = false) → save HASH of a random token (10 min) → email the link
user clicks → web page /auth/verify/:token → POST /api/auth/verify/:token
           → verified = true → logged in

login before activating → 403 EMAIL_NOT_VERIFIED, and a fresh link is emailed
```

### Forgot and reset password

```
forgot → account exists? → save HASH of a random token (10 min) → email the link
         The reply is the same whether the account exists or not.
user clicks → web page /password/reset/:token → POST /api/auth/password/reset/:token
           → save new password → delete all sessions
```

### Google sign-in and sign-up

```
browser gets an ID token from Google → POST /api/auth/google
server checks it was signed by Google, for our app
  ├─ seen before                → log in
  ├─ email already registered   → link Google to it
  │                               (never activated? remove its password: someone else may have set it)
  └─ new                        → create an activated account, no password
```

### Sending email

The service only knows a `Mailer` with one method, `send`.

| Setup                            | What happens                            |
| -------------------------------- | --------------------------------------- |
| `GMAIL_SENDER_REFRESH_TOKEN` set | Sent through the Gmail API (over HTTPS) |
| Not set                          | Printed in the terminal, link included  |
| Tests                            | Collected in a list, nothing is sent    |

So anyone can run the project without Google credentials.

### Security choices

| Choice                                      | Protects against                                |
| ------------------------------------------- | ----------------------------------------------- |
| Only the hash of an emailed token is stored | A leaked database being used to take accounts   |
| Links work once, for 10 minutes             | An old email being used later                   |
| An activation link can't reset a password   | One kind of link being used as another          |
| Same reply for known and unknown emails     | Finding out which emails have accounts          |
| Activation checked **after** the password   | Strangers learning an account's state           |
| Reset deletes all sessions                  | Someone who stole the old password staying in   |
| Changing the password needs the current one | A stolen session taking over the account        |
| It deletes other sessions and reset links   | Another device or an old email staying in       |
| Google token checked on the server          | A made-up or another app's token being accepted |

Not covered yet: rate limiting on forgot password and resend. It is planned separately.

---

## 2. Order of work

1. Install one package (below)
2. Paste the **tests** (section 3), see them fail, commit
3. Paste the **code** (section 4), update the database, see them pass, commit
4. ✏️ Fill in `.env` (section 5)
5. ✏️ Create the Google sign-in client ID (section 6)
6. Frontend (section 7), later, when `apps/web` exists

```bash
cd ~/Code/event-booking-kata
pnpm --filter @event-booking/api add google-auth-library@11.4.0
```

---

## 3. Tests first (red)

### 🔁 REPLACE `apps/api/test/fakes/auth.fakes.ts`

```ts
import { randomUUID } from 'node:crypto';

import type {
  SessionRecord,
  SessionRepository,
} from '../../src/repositories/session.repository.js';
import type { UserRecord, UserRepository } from '../../src/repositories/user.repository.js';
import type { VerificationLinkType } from '../../src/constants/verificationLinkType.js';
import type { AuthDeps } from '../../src/services/auth.service.js';
import type { GoogleProfile } from '../../src/utils/auth/google.js';
import type { Mail } from '../../src/utils/email/mailer.js';

// In-memory versions of everything the auth service needs.
export function createFakeDeps() {
  const users: UserRecord[] = [];
  const sessions = new Map<string, SessionRecord>();
  const links = new Map<string, { userId: string; type: VerificationLinkType; expiresAt: Date }>();
  const outbox: Mail[] = []; // every email the app "sends"
  const googleTokens = new Map<string, GoogleProfile>();
  let now = new Date();

  const find = (id: string) => users.find((user) => user.id === id)!;

  const userRepository: UserRepository = {
    findByEmail: async (email) => users.find((user) => user.email === email) ?? null,
    findById: async (id) => users.find((user) => user.id === id) ?? null,
    async create(data) {
      const user: UserRecord = {
        id: randomUUID(),
        role: 'USER',
        createdAt: now,
        passwordHash: null,
        googleId: null,
        verified: false,
        ...data,
      };
      users.push(user);
      return user;
    },
    findByGoogleId: async (googleId) => users.find((user) => user.googleId === googleId) ?? null,
    markVerified: async (id) => Object.assign(find(id), { verified: true }),
    async resetPassword(id, passwordHash) {
      Object.assign(find(id), { passwordHash, verified: true });
    },
    async linkGoogle(id, googleId, removePassword) {
      const user = Object.assign(find(id), { googleId, verified: true });
      if (removePassword) user.passwordHash = null;
      return user;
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
      Object.assign(session, { refreshJti: newJti, prevRefreshJti: oldJti, rotatedAt, expiresAt });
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

  const deps: AuthDeps = {
    users: userRepository,
    sessions: sessionRepository,
    links: {
      async replace(userId, type, tokenHash, expiresAt) {
        for (const [hash, link] of links) {
          if (link.userId === userId && link.type === type) links.delete(hash);
        }
        links.set(tokenHash, { userId, type, expiresAt });
      },
      async consume(tokenHash, type, at) {
        const link = links.get(tokenHash);
        if (!link || link.type !== type || link.expiresAt <= at) return null;
        links.delete(tokenHash);
        return link.userId;
      },
    },
    mailer: {
      send: async (mail) => {
        outbox.push(mail);
      },
    },
    google: {
      verify: async (credential) => googleTokens.get(credential) ?? null,
    },
    // A fast, readable stand-in for bcrypt.
    hasher: {
      hash: async (password) => `hashed:${password}`,
      compare: async (password, hash) => hash === `hashed:${password}`,
    },
    // A clock the tests can move forward.
    clock: () => now,
  };

  return {
    deps,
    users,
    sessions,
    outbox,
    googleTokens,
    // As if every user had clicked their activation link.
    activate() {
      users.forEach((user) => (user.verified = true));
    },
    // The token inside the link of the newest email.
    lastToken: () => outbox.at(-1)!.text.match(/[a-f0-9]{64}/)![0],
    advanceTime(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}
```

### 🔁 REPLACE `apps/api/test/unit/auth.service.test.ts`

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

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

let fakes: ReturnType<typeof createFakeDeps>;
let auth: ReturnType<typeof createAuthService>;

beforeEach(() => {
  fakes = createFakeDeps();
  auth = createAuthService(fakes.deps);
});

// Registers and activates, so the user can log in.
const registerActive = async () => {
  await auth.register(input);
  fakes.activate();
};

describe('register', () => {
  it('creates a USER and does not return the password', async () => {
    const user = await auth.register(input);

    expect(user).toMatchObject({ name: input.name, email: input.email, role: 'USER' });
    expect(user).not.toHaveProperty('passwordHash');
    expect(user).not.toHaveProperty('password');
  });

  it('returns createdAt as an ISO string', async () => {
    const user = await auth.register(input);

    expect(new Date(user.createdAt).toISOString()).toBe(user.createdAt);
  });

  it('stores a hash, not the password', async () => {
    await auth.register(input);

    expect(fakes.users[0]?.passwordHash).toBe('hashed:secret123');
  });

  it('rejects an email that is already registered with 409', async () => {
    await auth.register(input);

    await expect(auth.register(input)).rejects.toMatchObject({
      statusCode: 409,
      message: 'Email is already registered',
    });
  });
});

describe('login', () => {
  beforeEach(async () => {
    await registerActive();
  });

  it('creates a session and returns the user and both tokens', async () => {
    const result = await auth.login(credentials);

    expect(result.user).toMatchObject({ email: input.email, role: 'USER' });
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(fakes.sessions.size).toBe(1);
  });

  it('creates a separate session for every login', async () => {
    await auth.login(credentials);
    await auth.login(credentials);

    expect(fakes.sessions.size).toBe(2);
  });

  it.each([
    ['wrong password', { ...credentials, password: 'nope-nope' }],
    ['unknown email', { ...credentials, email: 'who@example.com' }],
  ])('gives the same error for a %s', async (_case, attempt) => {
    await expect(auth.login(attempt)).rejects.toMatchObject({
      statusCode: 401,
      message: 'Invalid email or password',
    });
    expect(fakes.sessions.size).toBe(0);
  });
});

describe('getUser', () => {
  it('returns the public user', async () => {
    const registered = await auth.register(input);

    await expect(auth.getUser(registered.id)).resolves.toEqual(registered);
  });

  it('rejects a user that no longer exists with 401', async () => {
    await expect(auth.getUser('missing-id')).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('refresh', () => {
  beforeEach(async () => {
    await registerActive();
  });

  it('returns a new access token and a new refresh token', async () => {
    const { refreshToken } = await auth.login(credentials);

    const next = await auth.refresh(refreshToken);

    expect(next.accessToken).toBeTruthy();
    expect(next.refreshToken).not.toBe(refreshToken);
  });

  it('accepts the new refresh token next time', async () => {
    const { refreshToken } = await auth.login(credentials);
    const next = await auth.refresh(refreshToken);
    fakes.advanceTime(60_000);

    await expect(auth.refresh(next.refreshToken)).resolves.toHaveProperty('accessToken');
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

  it('rejects a token that is not a valid refresh token', async () => {
    await expect(auth.refresh('not-a-token')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects an access token used as a refresh token', async () => {
    const { accessToken } = await auth.login(credentials);

    await expect(auth.refresh(accessToken)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects the token once its session has been deleted (logged out)', async () => {
    const { refreshToken } = await auth.login(credentials);
    const [sessionId] = fakes.sessions.keys();
    await auth.logout(sessionId!);

    await expect(auth.refresh(refreshToken)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects the token once the session is older than 30 days', async () => {
    const { refreshToken } = await auth.login(credentials);
    fakes.advanceTime(THIRTY_DAYS_MS + 1_000);

    await expect(auth.refresh(refreshToken)).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('logout', () => {
  it('deletes only that session', async () => {
    await registerActive();
    await auth.login(credentials);
    await auth.login(credentials);
    const [first] = fakes.sessions.keys();

    await auth.logout(first!);

    expect(fakes.sessions.size).toBe(1);
    expect(fakes.sessions.has(first!)).toBe(false);
  });
});
```

### 🔁 REPLACE `apps/api/test/api/auth.test.ts`

```ts
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';

// A silent mailer, so tests don't print emails.
const app = createApp({ ...createDeps(), mailer: { send: async () => {} } });

const account = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};
const credentials = { email: account.email, password: account.password };

const register = (body: object = account) => request(app).post('/api/auth/register').send(body);

// Registers and activates, as if the user clicked the email link.
const registerActive = async () => {
  await register().expect(201);
  await prisma.user.updateMany({ data: { verified: true } });
};

// An agent keeps cookies between requests, like a browser does.
const loggedIn = async () => {
  await registerActive();
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send(credentials).expect(200);
  return agent;
};

const cookieFrom = (res: request.Response, name: string) =>
  String(res.headers['set-cookie']).match(new RegExp(`${name}=[^;]+`))?.[0] ?? '';

beforeEach(async () => {
  // Sessions are deleted together with their user.
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('POST /api/auth/register', () => {
  it('returns 201 with the user in the envelope and no password', async () => {
    const res = await register().expect(201);

    expect(res.body).toMatchObject({
      status: 'success',
      data: { name: account.name, email: account.email, role: 'USER' },
    });
    expect(res.body.data).not.toHaveProperty('passwordHash');
    expect(res.body.data).not.toHaveProperty('password');
  });

  it('stores a bcrypt hash in the database, not the password', async () => {
    await register().expect(201);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: account.email } });
    expect(user.passwordHash).not.toBe(account.password);
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('ignores a role sent by the client', async () => {
    const res = await register({ ...account, role: 'ADMIN' }).expect(201);

    expect(res.body.data.role).toBe('USER');
  });

  it('returns 400 with a field error for each invalid field', async () => {
    const res = await register({ email: 'nope' }).expect(400);

    expect(res.body).toMatchObject({ status: 'error', data: null });
    const fields = res.body.errors.map((error: { field: string }) => error.field);
    expect(fields).toEqual(expect.arrayContaining(['email', 'password', 'name']));
  });

  it('returns 400 for a body that is not valid JSON', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name":')
      .expect(400);

    expect(res.body.status).toBe('error');
  });

  it('returns 409 for an email that is already registered, ignoring case', async () => {
    await register().expect(201);

    const res = await register({ ...account, email: 'ASHA@example.com' }).expect(409);

    expect(res.body.errors[0].message).toBe('Email is already registered');
  });

  it('returns 409, not 500, when the same email registers twice at the same moment', async () => {
    // Two requests at once both pass the "email taken?" check before either
    // inserts. Racing real requests is timing-dependent, so the lookup here
    // always says "free" and only the database's unique index can catch it.
    const deps = createDeps();
    const racingApp = createApp({
      ...deps,
      users: { ...deps.users, findByEmail: async () => null },
    });
    const racingRegister = () => request(racingApp).post('/api/auth/register').send(account);

    await racingRegister().expect(201);
    const res = await racingRegister().expect(409);

    expect(res.body.errors[0].message).toBe('Email is already registered');
  });
});

describe('POST /api/auth/login', () => {
  it('returns the user and sets both cookies as httpOnly and SameSite=Lax', async () => {
    await registerActive();

    const res = await request(app).post('/api/auth/login').send(credentials).expect(200);

    expect(res.body.data).toMatchObject({ email: account.email, role: 'USER' });
    expect(res.body.data).not.toHaveProperty('passwordHash');
    const cookies = [res.headers['set-cookie']].flat().map(String);
    const access = cookies.find((cookie) => cookie.startsWith('accessToken='));
    const refresh = cookies.find((cookie) => cookie.startsWith('refreshToken='));
    expect(access).toMatch(/HttpOnly/);
    expect(access).toMatch(/SameSite=Lax/);
    expect(refresh).toMatch(/HttpOnly/);
    expect(refresh).toMatch(/Path=\/api\/auth\/refresh/);
  });

  it('stores a session in the database', async () => {
    await loggedIn();

    expect(await prisma.session.count()).toBe(1);
  });

  it.each([
    ['wrong password', { ...credentials, password: 'wrong-pass' }],
    ['unknown email', { ...credentials, email: 'who@example.com' }],
  ])('returns 401 "Invalid email or password" for a %s', async (_case, body) => {
    await register().expect(201);

    const res = await request(app).post('/api/auth/login').send(body).expect(401);

    expect(res.body.errors[0].message).toBe('Invalid email or password');
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

describe('GET /api/auth/me', () => {
  it('returns the logged-in user', async () => {
    const agent = await loggedIn();

    const res = await agent.get('/api/auth/me').expect(200);

    expect(res.body.data.email).toBe(account.email);
  });

  it('returns 401 without a cookie', async () => {
    const res = await request(app).get('/api/auth/me').expect(401);

    expect(res.body.status).toBe('error');
  });

  it('returns 401 for a made-up token', async () => {
    await request(app).get('/api/auth/me').set('Cookie', 'accessToken=made-up').expect(401);
  });
});

describe('POST /api/auth/refresh', () => {
  it('replaces both cookies and keeps the user logged in', async () => {
    const agent = await loggedIn();

    const res = await agent.post('/api/auth/refresh').expect(200);

    expect(cookieFrom(res, 'accessToken')).not.toBe('');
    expect(cookieFrom(res, 'refreshToken')).not.toBe('');
    await agent.get('/api/auth/me').expect(200);
  });

  it('returns 401 without a refresh cookie', async () => {
    await request(app).post('/api/auth/refresh').expect(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('deletes the session, so the old cookie stops working', async () => {
    await registerActive();
    const login = await request(app).post('/api/auth/login').send(credentials).expect(200);
    const cookie = cookieFrom(login, 'accessToken');

    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(200);

    expect(await prisma.session.count()).toBe(0);
    await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
  });

  it('clears both cookies', async () => {
    const agent = await loggedIn();

    const res = await agent.post('/api/auth/logout').expect(200);

    const cookies = String(res.headers['set-cookie']);
    expect(cookies).toMatch(/accessToken=;/);
    expect(cookies).toMatch(/refreshToken=;/);
  });

  it('succeeds even when not logged in', async () => {
    await request(app).post('/api/auth/logout').expect(200);
  });
});

describe('unknown routes', () => {
  it('returns 404 in the envelope', async () => {
    const res = await request(app).get('/api/nope').expect(404);

    expect(res.body).toMatchObject({ status: 'error', data: null });
  });
});
```

### 🟢 NEW `apps/api/test/unit/account.service.test.ts`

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

const ELEVEN_MINUTES_MS = 11 * 60 * 1000;

let fakes: ReturnType<typeof createFakeDeps>;
let auth: ReturnType<typeof createAuthService>;

beforeEach(() => {
  fakes = createFakeDeps();
  auth = createAuthService(fakes.deps);
});

describe('activation link', () => {
  beforeEach(async () => {
    await auth.register(input);
  });

  it('is emailed when a user registers', () => {
    expect(fakes.outbox).toHaveLength(1);
    expect(fakes.outbox[0]).toMatchObject({ to: input.email, subject: 'Activate your account' });
    expect(fakes.outbox[0]?.text).toContain('/auth/verify/');
  });

  it('blocks login until it is clicked, and sends a new one', async () => {
    await expect(auth.login(credentials)).rejects.toMatchObject({
      statusCode: 403,
      errorCode: 'EMAIL_NOT_VERIFIED',
    });
    expect(fakes.outbox).toHaveLength(2);
    expect(fakes.sessions.size).toBe(0);
  });

  it('activates the account and logs the user in', async () => {
    const result = await auth.verifyEmail(fakes.lastToken());

    expect(result.user.email).toBe(input.email);
    expect(fakes.users[0]?.verified).toBe(true);
    await expect(auth.login(credentials)).resolves.toHaveProperty('accessToken');
  });

  it('works only once', async () => {
    const token = fakes.lastToken();
    await auth.verifyEmail(token);

    await expect(auth.verifyEmail(token)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('expires after 10 minutes', async () => {
    fakes.advanceTime(ELEVEN_MINUTES_MS);

    await expect(auth.verifyEmail(fakes.lastToken())).rejects.toMatchObject({ statusCode: 400 });
  });

  it('stops working when a newer one is sent', async () => {
    const old = fakes.lastToken();
    await auth.resendActivation(input.email);

    await expect(auth.verifyEmail(old)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('gives the same reply to resend for an unknown email, and sends nothing', async () => {
    const known = await auth.resendActivation(input.email);
    const unknown = await auth.resendActivation('who@example.com');

    expect(unknown).toEqual(known);
    expect(fakes.outbox).toHaveLength(2);
  });
});

describe('forgot and reset password', () => {
  beforeEach(async () => {
    await auth.register(input);
    fakes.activate();
  });

  it('emails a reset link', async () => {
    await auth.forgotPassword(input.email);

    expect(fakes.outbox.at(-1)).toMatchObject({ subject: 'Reset your password' });
    expect(fakes.outbox.at(-1)?.text).toContain('/password/reset/');
  });

  it('gives the same reply for an unknown email, and sends nothing', async () => {
    const unknown = await auth.forgotPassword('who@example.com');
    expect(fakes.outbox).toHaveLength(1);

    await expect(auth.forgotPassword(input.email)).resolves.toEqual(unknown);
  });

  it('changes the password and logs out every device', async () => {
    await auth.login(credentials);
    await auth.forgotPassword(input.email);

    await auth.resetPassword(fakes.lastToken(), 'new-secret-123');

    expect(fakes.sessions.size).toBe(0);
    await expect(auth.login(credentials)).rejects.toMatchObject({ statusCode: 401 });
    await expect(
      auth.login({ ...credentials, password: 'new-secret-123' }),
    ).resolves.toHaveProperty('accessToken');
  });

  it('rejects a link that was already used', async () => {
    await auth.forgotPassword(input.email);
    const token = fakes.lastToken();
    await auth.resetPassword(token, 'new-secret-123');

    await expect(auth.resetPassword(token, 'another-123')).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('does not accept an activation link as a reset link', async () => {
    await auth.resendActivation(input.email);
    fakes.users[0]!.verified = false;
    await auth.resendActivation(input.email);

    await expect(auth.resetPassword(fakes.lastToken(), 'new-secret-123')).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe('Google sign-in', () => {
  beforeEach(() => {
    fakes.googleTokens.set('good', { googleId: 'g-1', email: input.email, name: input.name });
  });

  it('creates an activated account the first time', async () => {
    const result = await auth.loginWithGoogle('good');

    expect(result.user.email).toBe(input.email);
    expect(fakes.users[0]).toMatchObject({ verified: true, passwordHash: null });
    expect(fakes.outbox).toHaveLength(0);
  });

  it('uses the same account next time', async () => {
    await auth.loginWithGoogle('good');
    await auth.loginWithGoogle('good');

    expect(fakes.users).toHaveLength(1);
  });

  it('keeps the password of an activated account', async () => {
    await auth.register(input);
    fakes.activate();

    await auth.loginWithGoogle('good');

    expect(fakes.users).toHaveLength(1);
    await expect(auth.login(credentials)).resolves.toHaveProperty('accessToken');
  });

  it('removes the password of an account that was never activated', async () => {
    await auth.register(input);

    await auth.loginWithGoogle('good');

    await expect(auth.login(credentials)).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rejects a token Google does not trust', async () => {
    await expect(auth.loginWithGoogle('bad')).rejects.toMatchObject({ statusCode: 401 });
    expect(fakes.users).toHaveLength(0);
  });
});
```

### 🟢 NEW `apps/api/test/api/account.test.ts`

```ts
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { prisma } from '../../src/config/db.js';
import { createDeps } from '../../src/config/deps.js';
import type { Mail } from '../../src/utils/email/mailer.js';

const outbox: Mail[] = [];
const app = createApp({
  ...createDeps(),
  mailer: {
    send: async (mail) => {
      outbox.push(mail);
    },
  },
  google: {
    verify: async (credential) =>
      credential === 'good'
        ? { googleId: 'g-1', email: 'ravi@example.com', name: 'Ravi Kumar' }
        : null,
  },
});

const account = {
  name: 'Asha Rao',
  email: 'asha@example.com',
  password: 'secret123',
  confirmPassword: 'secret123',
};
const credentials = { email: account.email, password: account.password };

const post = (path: string, body: object = {}) => request(app).post(`/api/auth${path}`).send(body);

// The token inside the link of the newest email.
const lastToken = () => outbox.at(-1)!.text.match(/[a-f0-9]{64}/)![0];

beforeEach(async () => {
  outbox.length = 0;
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('account activation', () => {
  it('blocks login until the emailed link is clicked', async () => {
    await post('/register', account).expect(201);

    const blocked = await post('/login', credentials).expect(403);
    expect(blocked.body.errors[0].code).toBe('EMAIL_NOT_VERIFIED');

    const verified = await post(`/verify/${lastToken()}`).expect(200);
    expect(String(verified.headers['set-cookie'])).toMatch(/accessToken=/);

    await post('/login', credentials).expect(200);
  });

  it('returns 400 for a made-up link', async () => {
    await post('/verify/made-up').expect(400);
  });

  it('sends a new link on request', async () => {
    await post('/register', account).expect(201);

    await post('/verify/resend', { email: account.email }).expect(200);

    expect(outbox).toHaveLength(2);
  });
});

describe('forgot and reset password', () => {
  it('replaces the password using the emailed link, once', async () => {
    await post('/register', account).expect(201);
    await post('/password/forgot', { email: account.email }).expect(200);
    const token = lastToken();

    await post(`/password/reset/${token}`, { password: 'new-secret-123' }).expect(200);

    await post('/login', credentials).expect(401);
    await post('/login', { ...credentials, password: 'new-secret-123' }).expect(200);
    await post(`/password/reset/${token}`, { password: 'again-123456' }).expect(400);
  });

  it('answers 200 for an unknown email without sending anything', async () => {
    await post('/password/forgot', { email: 'who@example.com' }).expect(200);

    expect(outbox).toHaveLength(0);
  });

  it('returns 400 for a password that is too short', async () => {
    await post('/password/reset/anything', { password: 'short' }).expect(400);
  });
});

describe('POST /api/auth/google', () => {
  it('signs up and logs in', async () => {
    const res = await post('/google', { credential: 'good' }).expect(200);

    expect(res.body.data.email).toBe('ravi@example.com');
    expect(String(res.headers['set-cookie'])).toMatch(/refreshToken=/);
  });

  it('returns 401 for a bad Google token', async () => {
    await post('/google', { credential: 'bad' }).expect(401);
  });
});
```

### 🟢 NEW `apps/api/test/unit/gmailMailer.test.ts`

```ts
import { describe, expect, it, vi } from 'vitest';

import { gmailMailer } from '../../src/utils/email/gmailMailer.js';

const config = {
  clientId: 'id',
  clientSecret: 'secret',
  refreshToken: 'refresh',
  sender: 'sender@example.com',
};
const mail = { to: 'asha@example.com', subject: 'Hello', text: 'Hi', html: '<p>Hi</p>' };

describe('gmailMailer', () => {
  it('gets an access token, then sends the email with it', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'access' }))
      .mockResolvedValueOnce(Response.json({ id: '1' }));

    await gmailMailer(config, request).send(mail);

    const [url, options] = request.mock.calls[1]!;
    expect(url).toBe('https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
    expect(options?.headers).toMatchObject({ Authorization: 'Bearer access' });

    const { raw } = JSON.parse(String(options?.body));
    const message = Buffer.from(raw, 'base64url').toString();
    expect(message).toContain('From: sender@example.com');
    expect(message).toContain('To: asha@example.com');
    expect(message).toContain('Subject: Hello');
  });

  it('fails clearly when Google refuses the refresh token', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 400 }));

    await expect(gmailMailer(config, request).send(mail)).rejects.toThrow('refresh token');
  });
});
```

Run `pnpm test` (it should fail), then:

```bash
git add apps/api/test
git commit -m "test: add failing tests for email activation, password reset and Google sign-in" -m "Claude wrote the tests." -m "

Co-authored-by: Claude <claude@users.noreply.github.com>"
```

---

## 4. Code (green)

### Shared package and database

### 🔁 REPLACE `packages/shared/src/auth.ts`

```ts
import { z } from 'zod';

const emailField = z.string().trim().toLowerCase().pipe(z.email().max(255));

const newPasswordField = z
  .string()
  .min(8, { message: 'Password must be at least 8 characters long' })
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: 'Password is too long',
  });

export const credentialSchema = z.object({
  email: emailField,
  password: newPasswordField,
  userAgent: z.string().optional(),
});

export const credentialsDataSchema = credentialSchema.extend({
  name: z.string().min(1).max(255),
});

export type CredentialSchema = z.infer<typeof credentialsDataSchema>;

// register schema
const registerFieldsSchema = credentialSchema.extend({
  name: z.string().trim().min(1).max(100),
  confirmPassword: z.string().min(1),
});

export const registerSchema = registerFieldsSchema.refine(
  (data) => data.password === data.confirmPassword,
  {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  },
);
export type RegisterSchema = z.infer<typeof registerSchema>;

// Login schema
export const loginInSchema = credentialSchema.extend({
  password: z.string().min(1, { message: 'Password is required' }).max(255),
});
export type LoginInSchema = z.infer<typeof loginInSchema>;

// What the API sends back about a user. Never includes the password or its hash.
export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'ADMIN';
  createdAt: string; // ISO 8601: JSON sends dates as text
};

// Used by "resend activation link" and "forgot password".
export const emailSchema = z.object({ email: emailField });

export const resetPasswordSchema = z.object({ password: newPasswordField });

export const googleAuthSchema = z.object({ credential: z.string().min(1) });
```

### 🔁 REPLACE `apps/api/prisma/schema.prisma`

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
  verified     Boolean  @default(false) // true once the email link is clicked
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

// Activation and password reset links. Only the hash of the token is stored.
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

### Constants and helpers

### 🔁 REPLACE `apps/api/src/constants/env.ts`

```ts
// Reads a variable once at startup. A missing required variable stops the
// app immediately with a clear message, instead of failing later.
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
export const JWT_SECRET = getEnv('JWT_SECRET');
export const JWT_REFRESH_SECRET = getEnv('JWT_REFRESH_SECRET');

// Where the links in emails point to.
export const CLIENT_URL = getEnv('CLIENT_URL', 'http://localhost:5173');

// One Google OAuth client does both "Sign in with Google" and sending email.
// All optional: without them, sign-in is off and emails are printed in the terminal.
export const GOOGLE_CLIENT_ID = getEnv('GOOGLE_CLIENT_ID', '');
export const GOOGLE_CLIENT_SECRET = getEnv('GOOGLE_CLIENT_SECRET', '');
export const GMAIL_SENDER_REFRESH_TOKEN = getEnv('GMAIL_SENDER_REFRESH_TOKEN', '');
export const GMAIL_SENDER_EMAIL = getEnv('GMAIL_SENDER_EMAIL', '');
```

### 🔁 REPLACE `apps/api/src/constants/appErrorCode.ts`

```ts
export enum appErrorCode {
  InvalidAccessToken = 'InvalidAccessToken',
  Forbidden = 'ForbiddenAccess',
  TokenExpired = 'TOKEN_EXPIRED',
  EmailNotVerified = 'EMAIL_NOT_VERIFIED',
}
```

### 🔁 REPLACE `apps/api/src/utils/date/date.ts`

```ts
// How long an emailed link works.
export const TEN_MINUTES_MS = 10 * 60 * 1000;
export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// Passed into services, so tests can move time forward.
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
```

### 🟢 NEW `apps/api/src/utils/auth/token.ts`

```ts
import { createHash, randomBytes } from 'node:crypto';

// The user gets the token by email; the database only keeps its hash.
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const createToken = () => {
  const token = randomBytes(32).toString('hex');
  return { token, tokenHash: hashToken(token) };
};
```

### 🟢 NEW `apps/api/src/utils/auth/google.ts`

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

### Email

### 🟢 NEW `apps/api/src/utils/email/mailer.ts`

```ts
export type Mail = { to: string; subject: string; text: string; html: string };

// An interface, so tests never send real email.
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

// Used when Gmail isn't set up: the link shows up in the terminal.
export const consoleMailer: Mailer = {
  async send({ to, subject, text }) {
    console.log(`\n[email to ${to}] ${subject}\n${text}\n`);
  },
};
```

### 🟢 NEW `apps/api/src/utils/email/templates.ts`

```ts
import type { Mail } from './mailer.js';

// Nothing the user typed goes into the HTML, so nothing needs escaping.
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
    'Welcome! Activate your account to log in.',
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
```

### 🟢 NEW `apps/api/src/utils/email/gmailMailer.ts`

```ts
import type { Mail, Mailer } from './mailer.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

type GmailConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  sender: string;
};

const base64 = (value: string) => Buffer.from(value, 'utf8').toString('base64');

// Email lines must stay short, so the encoded body is wrapped at 76 characters.
const part = (type: string, content: string) =>
  [
    `Content-Type: ${type}; charset="UTF-8"`,
    'Content-Transfer-Encoding: base64',
    '',
    base64(content).replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');

// Gmail wants the whole email as one base64url string.
export const toRawMessage = (from: string, { to, subject, text, html }: Mail) => {
  const boundary = 'mail-part';
  const message = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    part('text/plain', text),
    `--${boundary}`,
    part('text/html', html),
    `--${boundary}--`,
  ].join('\r\n');

  return Buffer.from(message, 'utf8').toString('base64url');
};

// Sends through the Gmail API over HTTPS. `request` is replaced in tests.
export const gmailMailer = (config: GmailConfig, request: typeof fetch = fetch): Mailer => {
  // The refresh token is long-lived. Google swaps it for a short access token.
  const getAccessToken = async () => {
    const res = await request(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
      }),
    });
    if (!res.ok) throw new Error(`Gmail refused the refresh token (${res.status})`);
    const { access_token } = (await res.json()) as { access_token: string };
    return access_token;
  };

  return {
    async send(mail) {
      const res = await request(SEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await getAccessToken()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: toRawMessage(config.sender, mail) }),
      });
      if (!res.ok) throw new Error(`Gmail could not send the email (${res.status})`);
    },
  };
};
```

### Repositories, service, controller, routes

### 🟢 NEW `apps/api/src/repositories/verificationLink.repository.ts`

```ts
import type { VerificationLinkType } from '../constants/verificationLinkType.js';
import type { PrismaClient } from '../generated/prisma/client.js';

export interface VerificationLinkRepository {
  /** Saves a new link and removes the user's older links of the same type. */
  replace(
    userId: string,
    type: VerificationLinkType,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void>;
  /** Uses up a valid link and returns its user's id. A link works only once. */
  consume(tokenHash: string, type: VerificationLinkType, now: Date): Promise<string | null>;
}

export const prismaVerificationLinkRepository = (
  prisma: PrismaClient,
): VerificationLinkRepository => ({
  async replace(userId, type, tokenHash, expiresAt) {
    await prisma.$transaction([
      prisma.verificationLink.deleteMany({ where: { userId, type } }),
      prisma.verificationLink.create({ data: { userId, type, tokenHash, expiresAt } }),
    ]);
  },
  async consume(tokenHash, type, now) {
    const link = await prisma.verificationLink.findUnique({ where: { tokenHash } });
    if (!link || link.type !== type || link.expiresAt <= now) return null;

    // If two requests arrive together, only one of them deletes the row.
    const { count } = await prisma.verificationLink.deleteMany({ where: { id: link.id } });
    return count === 1 ? link.userId : null;
  },
});
```

### 🔁 REPLACE `apps/api/src/repositories/user.repository.ts`

```ts
import { CONFLICT } from '../constants/http.js';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { Role } from '../types/auth.types.js';
import { AppError } from '../utils/errors/appError.js';

export type UserRecord = {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  googleId: string | null;
  verified: boolean;
  role: Role;
  createdAt: Date;
};

export type NewUser = {
  name: string;
  email: string;
  // Google accounts have no password, and are already verified.
  passwordHash?: string;
  googleId?: string;
  verified?: boolean;
};

// What the auth service needs from storage. Tests use an in-memory version.
export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  findByGoogleId(googleId: string): Promise<UserRecord | null>;
  create(data: NewUser): Promise<UserRecord>;
  markVerified(id: string): Promise<UserRecord>;
  /** A reset link proves the user owns the email, so this also verifies them. */
  resetPassword(id: string, passwordHash: string): Promise<void>;
  linkGoogle(id: string, googleId: string, removePassword: boolean): Promise<UserRecord>;
}

export const prismaUserRepository = (prisma: PrismaClient): UserRepository => ({
  findByEmail: (email) => prisma.user.findUnique({ where: { email } }),
  findById: (id) => prisma.user.findUnique({ where: { id } }),
  findByGoogleId: (googleId) => prisma.user.findUnique({ where: { googleId } }),
  markVerified: (id) => prisma.user.update({ where: { id }, data: { verified: true } }),
  async resetPassword(id, passwordHash) {
    await prisma.user.update({ where: { id }, data: { passwordHash, verified: true } });
  },
  linkGoogle: (id, googleId, removePassword) =>
    prisma.user.update({
      where: { id },
      data: { googleId, verified: true, ...(removePassword && { passwordHash: null }) },
    }),
  // `role` is never passed in, so every new account gets the default: USER.
  async create(data) {
    try {
      return await prisma.user.create({ data });
    } catch (error) {
      // P2002 = unique constraint broken. Two sign-ups with the same email at
      // the same moment both pass the service's check; the index stops one.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(CONFLICT, 'Email is already registered');
      }
      throw error;
    }
  },
});
```

### 🔁 REPLACE `apps/api/src/services/auth.service.ts`

```ts
import { randomUUID } from 'node:crypto';

import type { LoginInSchema, PublicUser, RegisterSchema } from '@event-booking/shared';

import { appErrorCode } from '../constants/appErrorCode.js';
import { CLIENT_URL } from '../constants/env.js';
import { BAD_REQUEST, CONFLICT, FORBIDDEN, UNAUTHORIZED } from '../constants/http.js';
import { VerificationLinkType } from '../constants/verificationLinkType.js';
import type { SessionRepository } from '../repositories/session.repository.js';
import type { UserRecord, UserRepository } from '../repositories/user.repository.js';
import type { VerificationLinkRepository } from '../repositories/verificationLink.repository.js';
import type { GoogleVerifier } from '../utils/auth/google.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/auth/jwt.js';
import type { PasswordHasher } from '../utils/auth/password.js';
import { createToken, hashToken } from '../utils/auth/token.js';
import { TEN_MINUTES_MS, THIRTY_DAYS_MS, type Clock } from '../utils/date/date.js';
import type { Mailer } from '../utils/email/mailer.js';
import { activationEmail, passwordResetEmail } from '../utils/email/templates.js';
import { appAssert } from '../utils/errors/appAssert.js';

// Everything the service needs, passed in from outside so tests can use fakes.
export type AuthDeps = {
  users: UserRepository;
  sessions: SessionRepository;
  links: VerificationLinkRepository;
  hasher: PasswordHasher;
  mailer: Mailer;
  google: GoogleVerifier;
  clock: Clock;
};

// Two browser tabs can refresh at the same moment. For this long, the
// token that was just replaced is still accepted.
const REUSE_GRACE_MS = 10 * 1000;

const INVALID_LOGIN = 'Invalid email or password';
// Same reply whether or not the account exists, so nobody can find out.
const ACTIVATION_SENT = 'If that account needs activating, we have sent a new link.';
const RESET_SENT = 'If an account with that email exists, we have sent a reset link.';

// Never send the password hash to the client.
const toPublicUser = ({ id, name, email, role, createdAt }: UserRecord): PublicUser => ({
  id,
  name,
  email,
  role,
  createdAt: createdAt.toISOString(),
});

export function createAuthService(deps: AuthDeps) {
  const { users, sessions, links, hasher, mailer, google, clock } = deps;
  const thirtyDaysFromNow = () => new Date(clock().getTime() + THIRTY_DAYS_MS);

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

  const emailLink = async (user: UserRecord, type: VerificationLinkType) => {
    const { token, tokenHash } = createToken();
    const expiresAt = new Date(clock().getTime() + TEN_MINUTES_MS);
    await links.replace(user.id, type, tokenHash, expiresAt);

    const mail =
      type === VerificationLinkType.EmailVerification
        ? activationEmail(user.email, `${CLIENT_URL}/auth/verify/${token}`)
        : passwordResetEmail(user.email, `${CLIENT_URL}/password/reset/${token}`);

    // Not awaited: a slow or broken email service must not fail the request.
    // The user can always ask for a new link.
    mailer.send(mail).catch((error) => console.error('Could not send email', error));
  };

  // Uses up an emailed link and returns its user's id.
  const useLink = async (token: string, type: VerificationLinkType) => {
    const userId = await links.consume(hashToken(token), type, clock());
    appAssert(userId, BAD_REQUEST, 'This link is invalid or has expired');
    return userId;
  };

  return {
    async register({ name, email, password }: RegisterSchema) {
      appAssert(!(await users.findByEmail(email)), CONFLICT, 'Email is already registered');

      const passwordHash = await hasher.hash(password);
      const user = await users.create({ name, email, passwordHash });
      await emailLink(user, VerificationLinkType.EmailVerification);
      return toPublicUser(user);
    },

    async login({ email, password, userAgent }: LoginInSchema) {
      const user = await users.findByEmail(email);
      // Same message and the same work for every failure, so neither the
      // reply nor its timing tells which emails exist: without a password
      // hash, the password is compared against a stand-in that matches
      // nothing anyone can type.
      const matches = await hasher.compare(password, user?.passwordHash ?? (await standInHash()));
      appAssert(user?.passwordHash && matches, UNAUTHORIZED, INVALID_LOGIN);

      // Checked after the password, so only the owner learns the account's state.
      if (!user.verified) {
        await emailLink(user, VerificationLinkType.EmailVerification);
        appAssert(
          false,
          FORBIDDEN,
          'Please activate your account. We have emailed you a new link.',
          appErrorCode.EmailNotVerified,
        );
      }

      return startSession(user, userAgent);
    },

    // Clicking the activation link also logs the user in.
    async verifyEmail(token: string, userAgent?: string) {
      const userId = await useLink(token, VerificationLinkType.EmailVerification);
      return startSession(await users.markVerified(userId), userAgent);
    },

    async resendActivation(email: string) {
      const user = await users.findByEmail(email);
      if (user && !user.verified) await emailLink(user, VerificationLinkType.EmailVerification);
      return { message: ACTIVATION_SENT };
    },

    async forgotPassword(email: string) {
      const user = await users.findByEmail(email);
      if (user) await emailLink(user, VerificationLinkType.PasswordReset);
      return { message: RESET_SENT };
    },

    async resetPassword(token: string, password: string) {
      const userId = await useLink(token, VerificationLinkType.PasswordReset);
      await users.resetPassword(userId, await hasher.hash(password));
      // Log out every device: whoever knew the old password loses access.
      await sessions.deleteByUserId(userId);
      return { message: 'Password reset successful. Please log in.' };
    },

    // Sign-in and sign-up in one: the account is created the first time.
    async loginWithGoogle(credential: string, userAgent?: string) {
      const profile = await google.verify(credential);
      appAssert(profile, UNAUTHORIZED, 'Google sign-in failed');

      let user = await users.findByGoogleId(profile.googleId);

      if (!user) {
        const existing = await users.findByEmail(profile.email);
        // If the account was never activated, someone else may have made it with
        // this email, so its password is removed.
        user = existing
          ? await users.linkGoogle(existing.id, profile.googleId, !existing.verified)
          : await users.create({ ...profile, verified: true });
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
        // The other tab already rotated: hand out the current token.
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
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
```

### 🔁 REPLACE `apps/api/src/controllers/auth.controller.ts`

```ts
import {
  emailSchema,
  googleAuthSchema,
  loginInSchema,
  registerSchema,
  resetPasswordSchema,
} from '@event-booking/shared';
import type { RequestHandler } from 'express';

import { appErrorCode } from '../constants/appErrorCode.js';
import { CREATED, OK, UNAUTHORIZED } from '../constants/http.js';
import type { AuthService } from '../services/auth.service.js';
import { ok } from '../utils/api/apiEnvelope.js';
import { clearAuthCookies, setAuthCookies } from '../utils/auth/cookies.js';
import { readExpiredAccessToken } from '../utils/auth/jwt.js';
import { appAssert } from '../utils/errors/appAssert.js';

type Handler =
  | 'register'
  | 'login'
  | 'google'
  | 'verifyEmail'
  | 'resendActivation'
  | 'forgotPassword'
  | 'resetPassword'
  | 'refresh'
  | 'logout'
  | 'me';

type AuthController = Record<Handler, RequestHandler>;

export const createAuthController = (auth: AuthService): AuthController => ({
  register: async (req, res) => {
    // Throws a ZodError on bad input; errorHandler turns it into a 400.
    const data = registerSchema.parse(req.body);
    const user = await auth.register(data);
    res.status(CREATED).json(ok(user));
  },

  login: async (req, res) => {
    const data = loginInSchema.parse({ ...req.body, userAgent: req.get('user-agent') });
    const { user, accessToken, refreshToken } = await auth.login(data);
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  },

  google: async (req, res) => {
    const { credential } = googleAuthSchema.parse(req.body);
    const { user, accessToken, refreshToken } = await auth.loginWithGoogle(
      credential,
      req.get('user-agent'),
    );
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  },

  verifyEmail: async (req, res) => {
    const { user, accessToken, refreshToken } = await auth.verifyEmail(
      String(req.params.token),
      req.get('user-agent'),
    );
    setAuthCookies(res, accessToken, refreshToken);
    res.status(OK).json(ok(user));
  },

  resendActivation: async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    res.status(OK).json(ok(await auth.resendActivation(email)));
  },

  forgotPassword: async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    res.status(OK).json(ok(await auth.forgotPassword(email)));
  },

  resetPassword: async (req, res) => {
    const { password } = resetPasswordSchema.parse(req.body);
    res.status(OK).json(ok(await auth.resetPassword(String(req.params.token), password)));
  },

  refresh: async (req, res) => {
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
  },

  // Always succeeds, even if the login has already expired.
  logout: async (req, res) => {
    const token: unknown = req.cookies?.accessToken;
    if (typeof token === 'string') {
      const { payload } = readExpiredAccessToken(token);
      if (payload) await auth.logout(payload.sessionId);
    }
    clearAuthCookies(res);
    res.status(OK).json(ok(null));
  },

  me: async (req, res) => {
    // authenticate has already checked the token and set req.userId.
    res.status(OK).json(ok(await auth.getUser(req.userId!)));
  },
});
```

### 🔁 REPLACE `apps/api/src/routes/auth.route.ts`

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
  // "resend" must come before ":token", or it would be read as a token.
  router.post('/verify/resend', controller.resendActivation);
  router.post('/verify/:token', controller.verifyEmail);
  router.post('/password/forgot', controller.forgotPassword);
  router.post('/password/reset/:token', controller.resetPassword);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticate, controller.me);

  return router;
}
```

### 🔁 REPLACE `apps/api/src/config/deps.ts`

```ts
import {
  GMAIL_SENDER_EMAIL,
  GMAIL_SENDER_REFRESH_TOKEN,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
} from '../constants/env.js';
import { prismaSessionRepository } from '../repositories/session.repository.js';
import { prismaUserRepository } from '../repositories/user.repository.js';
import { prismaVerificationLinkRepository } from '../repositories/verificationLink.repository.js';
import type { AuthDeps } from '../services/auth.service.js';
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

// The real implementations. Tests can pass their own instead.
export const createDeps = (): AuthDeps => ({
  users: prismaUserRepository(prisma),
  sessions: prismaSessionRepository(prisma),
  links: prismaVerificationLinkRepository(prisma),
  hasher: bcryptHasher,
  mailer,
  google: googleVerifier(GOOGLE_CLIENT_ID),
  clock: systemClock,
});
```

### 🔁 REPLACE `apps/api/.env.example`

```bash
# Copy to apps/api/.env and adjust if needed. These match docker-compose.yml.
# Local-only credentials; never use them in production.
DATABASE_URL=postgresql://booking:booking@localhost:5440/event_booking
TEST_DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test

# Port the API listens on (the web app proxies /api/* to it).
PORT=4000

# Make each with: openssl rand -hex 32
JWT_SECRET=
JWT_REFRESH_SECRET=

# Where the links in emails point to (the web app).
CLIENT_URL=http://localhost:5173

# One Google OAuth client for "Sign in with Google" and for sending email.
# Leave empty to switch sign-in off and print emails in the terminal.
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GMAIL_SENDER_REFRESH_TOKEN=
GMAIL_SENDER_EMAIL=
```

### Update the database

```bash
pnpm --filter @event-booking/shared build
cd apps/api
pnpm db:migrate --name email_auth      # dev database. If it warns about the unique googleId, type y
DATABASE_URL=postgresql://booking:booking@localhost:5441/event_booking_test pnpm db:deploy
cd ../..
pnpm typecheck && pnpm lint && pnpm test
```

Accounts you made earlier are now "not activated". Logging in sends them a link.

### Commit

```bash
git add apps/api/prisma apps/api/package.json apps/api/src/config apps/api/src/constants apps/api/src/controllers apps/api/src/repositories apps/api/src/routes apps/api/src/services apps/api/src/utils packages/shared/src apps/api/.env.example pnpm-lock.yaml
git commit -m "feat: add email activation, password reset and Google sign-in" -m "Claude wrote the code." -m "

Co-authored-by: Claude <claude@users.noreply.github.com>"
git push
```

---

## 5. ✏️ `apps/api/.env`

Add these to `apps/api/.env` (never to `.env.example`, and never commit `.env`):

```bash
CLIENT_URL=http://localhost:5173
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GMAIL_SENDER_REFRESH_TOKEN=
GMAIL_SENDER_EMAIL=
```

### Try it

Start the API (`pnpm --filter @event-booking/api dev`), then in another terminal:

```bash
curl -X POST http://localhost:4000/api/auth/register -H 'content-type: application/json' \
  -d '{"name":"Test","email":"YOUR_EMAIL","password":"secret123","confirmPassword":"secret123"}'
```

The email should arrive (check spam too). There is no web page yet, so copy the long code at the end of the link and run:

```bash
curl -X POST http://localhost:4000/api/auth/verify/PASTE_THE_CODE
```

### When you deploy

Set the same variables on the host, with `CLIENT_URL` as the live frontend address.

---

## 6. ✏️ Google Cloud

One OAuth client does both jobs. If you already have one, you only need these changes to it.

1. **Clients → your web client → Authorized JavaScript origins**: add `http://localhost` and `http://localhost:5173`, and your live frontend address after deploying.
2. **Audience → Publish app.** While the app is in "Testing", the refresh token stops working after 7 days.
3. Make a new refresh token after publishing:
   - In the same client, add `https://developers.google.com/oauthplayground` under **Authorized redirect URIs** and save.
   - Open the [OAuth Playground](https://developers.google.com/oauthplayground), click the gear, tick **Use your own OAuth credentials**, and enter the client ID and secret.
   - In the scope box enter `https://www.googleapis.com/auth/gmail.send`, then **Authorize APIs** with the sender Gmail account.
   - Click **Exchange authorization code for tokens** and copy the refresh token into `GMAIL_SENDER_REFRESH_TOKEN`.
4. Later, put the client ID into `apps/web/.env` as `VITE_GOOGLE_CLIENT_ID`.

---

## 7. Frontend (later)

Paste these once `apps/web` exists.

> The final file locations and four changes are in [frontend/routing-and-auth.md](../frontend/routing-and-auth.md) §6 and [frontend/data-layer.md](../frontend/data-layer.md):
>
> 1. Files live under `src/features/auth/` (store, api, hooks, google, components) and `src/lib/http.ts`; imports use `@/…`, not `../`.
> 2. `http.ts` does not import the store. It exports `onSessionExpired(callback)`; the auth feature registers `clearSession`, which clears the store **and** the TanStack cache.
> 3. Replies are typed with `ApiEnvelope<T, M>` from `@event-booking/shared` (it has `meta` for pagination), not a local `Envelope<T>`.
> 4. The store also has `status: 'loading' | 'ready'`.

### 🟢 NEW `apps/web/src/lib/http.ts`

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
  '/auth/verify',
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

### 🟢 NEW `apps/web/src/store/auth.store.ts`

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

### 🟢 NEW `apps/web/src/api/auth.ts`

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

// The link in the activation email. Success also logs the user in.
export const verifyEmail = async (token: string) =>
  (await http.post<Envelope<PublicUser>>(`/auth/verify/${token}`)).data.data;

export const resendActivation = async (email: string) => {
  await http.post('/auth/verify/resend', { email });
};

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

### 🟢 NEW `apps/web/src/lib/google/google.d.ts`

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

### 🟢 NEW `apps/web/src/lib/google/loadGsi.ts`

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

### 🟢 NEW `apps/web/src/hooks/auth/useGoogleLogin.ts`

```ts
import { useMutation } from '@tanstack/react-query';

import { googleLogin } from '../../api/auth';
import { useAuthStore } from '../../store/auth.store';

export function useGoogleLogin() {
  const setUser = useAuthStore((state) => state.setUser);

  return useMutation({ mutationFn: googleLogin, onSuccess: (user) => setUser(user) });
}
```

### 🟢 NEW `apps/web/src/components/auth/GoogleSignInButton.tsx`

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

### Pages to build

| Page                     | Calls            | Notes                                                                                                                                                                                  |
| ------------------------ | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/register`              | `register`       | Then show "Check your email". Add `<GoogleSignInButton />`                                                                                                                             |
| `/login`                 | `login`          | On code `EMAIL_NOT_VERIFIED`, show the 'Activate your account' popup; the API has already sent a new link. `resendActivation` stays for the expired-link card on `/auth/verify/:token` |
| `/auth/verify/:token`    | `verifyEmail`    | Save the user, go to the home page                                                                                                                                                     |
| `/forgot-password`       | `forgotPassword` | Show "Check your email"                                                                                                                                                                |
| `/password/reset/:token` | `resetPassword`  | Then go to `/login`                                                                                                                                                                    |
