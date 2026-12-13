# In-app notifications (the bell)

A bell in the top bar shows what happened to a user's bookings: booked, cancelled, or the event cancelled by an admin. A number on the bell counts the unread ones, and clicking a notification marks it read and opens that booking in My bookings.

Built on top of [background jobs](background-jobs.md): the same outbox and the same notification jobs that send the emails also write the bell's entries. See the [overview](overview.md) for how the platform pieces fit.

_Status: design, waiting for review. Last updated: 2026-12-13._

---

## 1. What the user sees

| When                       | Bell text                                                                                     | Click opens                      |
| -------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------- |
| A booking is made          | **Booking confirmed:** 2 tickets for Rock Night, 20 Dec                                       | My bookings, that booking marked |
| The user cancels a booking | **Booking cancelled:** 2 tickets for Rock Night                                               | My bookings, Cancelled tab       |
| An admin deletes the event | **Event cancelled:** Rock Night was cancelled by the organiser. Your 2 tickets are cancelled. | My bookings, Cancelled tab       |

- **Bell:** only for logged-in users and admins, next to the account menu. A red badge shows the unread count, "9+" above nine, and nothing at zero.
- **Panel:** opens under the bell (a full-width sheet on phones). Newest first, 10 at a time with "Show more". Each row: an icon for the type, the text, "5 min ago", and a dot while unread. Header: "Notifications" and "Mark all as read".
- **Click a row:** it is marked read at once (the dot and the count drop before the server answers), the panel closes, and the app goes to the booking.
- **Empty:** "No notifications yet. We'll let you know when something happens to your bookings."
- **Errors:** "Couldn't load notifications" with Try again inside the panel. The bell itself never shows an error; it keeps the last count.

Out of scope: browser push notifications, SMS, per-type settings ("don't notify me about…"). Section 10 says how each would fit later.

## 2. The industry pattern this follows

Large products (GitHub, LinkedIn, Slack) separate three things, and so does this design:

| Piece            | What it is                                            | Here                                                     |
| ---------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| **Domain event** | Something happened ("booking confirmed")              | The outbox row written in the booking's transaction      |
| **Notifier**     | Decides who hears about it and through which channels | The existing notification jobs (`notifications` queue)   |
| **Channels**     | Each way of telling a person: email, in-app, push…    | `email.send` jobs (built) and the **in-app inbox** (new) |

The in-app channel is an **inbox**: one row per person per notification, stored in the database, with its own read state. The booking code never knows notifications exist; it only writes the outbox row, which it already does.

## 3. Flow

```
 booking request (one transaction)          relay            notifications queue                    channels
┌────────────────────────────────┐   ┌──────────────┐   ┌──────────────────────────┐   ┌────────────────────────────┐
│ INSERT booking, take seats      │──►│ outbox row → │──►│ booking.confirmed job    │──►│ in-app: INSERT notification │
│ INSERT outbox 'booking.confirmed'│  │ BullMQ job   │   │ (decides who and how)    │   │   (ON CONFLICT DO NOTHING)  │
└────────────────────────────────┘   └──────────────┘   └──────────────────────────┘   │ email: add email.send job  │
                                                                                         └────────────────────────────┘
 browser
   bell ── every 30 s while the tab is visible, and on focus ──► GET /api/notifications/unread-count
   panel open ─────────────────────────────────────────────────► GET /api/notifications?limit=10
   row click ──────────────────────────────────────────────────► POST /api/notifications/:id/read  → navigate
```

The in-app row is written **before** the email job is added. Writing a row is a cheap database insert; if adding the email job then fails, BullMQ retries the whole job, and the unique key (section 4) stops a second bell entry.

## 4. Data model

```prisma
model Notification {
  id        String           @id @default(uuid())
  userId    String
  type      NotificationType
  bookingId String?          // the booking it is about (all three types today)
  eventId   String?
  data      Json             // what the text needs, copied when written (see below)
  dedupeKey String           // e.g. "booking.confirmed:<bookingId>"
  readAt    DateTime?        @db.Timestamptz
  createdAt DateTime         @default(now()) @db.Timestamptz

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, dedupeKey])
  @@index([userId, createdAt(sort: Desc), id])
}

enum NotificationType {
  BOOKING_CONFIRMED
  BOOKING_CANCELLED
  EVENT_CANCELLED
}
```

Plus one hand-written partial index in the migration, so the unread count reads only unread rows:

```sql
CREATE INDEX "Notification_unread_idx" ON "Notification" ("userId") WHERE "readAt" IS NULL;
```

**Why these choices**

- **`dedupeKey` + `@@unique`:** jobs are at-least-once (background-jobs §5). A retried job runs `INSERT … ON CONFLICT DO NOTHING`, so a person never gets the same entry twice. This is the same idea as the email's `SentEmail` table.
- **`data` is a snapshot, not a lookup.** A notification is a record of what happened: "Rock Night was cancelled" must still read correctly after the event is deleted or renamed. It holds only display fields (`eventName`, `startsAt`, `tickets`), never an email address or price the user didn't already see.
- **Text is built in the browser, not stored.** The row stores `type` + `data`; the web app turns them into a sentence. Wording can change without a data migration, and the API never stores HTML.
- **No link is stored.** The web app maps `type` + `bookingId` to a route (section 7). A stored URL could go stale when routes change, and could never point off-site.
- **`readAt` instead of `isRead`:** the time is useful for cleanup, and `null` means unread.
- **Keyset index `(userId, createdAt DESC, id)`:** serves the newest-first list and its "Show more" without `OFFSET`.

## 5. API

All routes need a login (`authenticate`), work for users and admins, and only ever touch the caller's own rows. None are cached (they are per user, and the cache is for public reads only: caching §1).

| Route                                     | Reply                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /api/notifications?limit=10&cursor=` | `200`, `data`: the notifications newest first; `meta`: `{ nextCursor }` (`null` at the end) |
| `GET /api/notifications/unread-count`     | `200`, `data`: `{ count }`                                                                  |
| `POST /api/notifications/:id/read`        | `204`. Already read: `204` again (idempotent). Someone else's or unknown id: `404`          |
| `POST /api/notifications/read-all`        | `204`. Marks every unread row of the caller read, in one `UPDATE`                           |

- **Cursor pagination, not page numbers.** New notifications arrive at the top while the user reads; with `?page=2` they would see one entry twice. The cursor is the last row's `createdAt` + `id`, base64url-encoded and checked with Zod; a bad cursor is `400`.
- **`limit`:** 1 to 50, default 10.
- **Another user's id is `404`, not `403`**, so ids can't be probed to learn they exist.
- **Shape**, in `packages/shared` as `PublicNotification`: `{ id, type, bookingId, eventId, data, read, createdAt }`.
- **Rate limits** (one row each in `policies.ts`): the count and the list 120 a minute per user (polling from a few tabs stays well under), the two read routes 60 a minute per user.

## 6. How the bell stays up to date

**Polling the unread count**, with TanStack Query:

- `refetchInterval: 30_000`, `refetchIntervalInBackground: false` (a hidden tab asks nothing), `refetchOnWindowFocus: true` (coming back shows the new count at once).
- After the user's own booking or cancel, the count is fetched again 2 s later, because the entry is written by the job about a second after the request.
- The count query is cheap: the partial index makes it an index-only count of a few rows.
- **Idle stop:** after 30 minutes with no pointer, key, touch or scroll in the tab, polling stops, even if the tab stays on screen. The first input after that fetches the count at once and polling starts again. A tab left open overnight therefore sends nothing, so the database can scale to zero and its free compute hours aren't spent on nobody. Activity is tracked by `useIdle` (`hooks/useIdle.ts`): passive listeners on `window` that only store the time of the last input, checked once a minute, so typing never re-renders the app.

**Why polling and not WebSockets or Server-Sent Events (SSE)**

| Option               | For                                                                                                         | Against                                                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Polling (chosen)** | Plain HTTP: works through every proxy, uses the existing auth cookies, refresh flow, rate limiter and tests | Up to 30 s late for events the user didn't cause                                                                                         |
| SSE                  | Instant, one-way, simple in the browser                                                                     | A long-lived connection per tab; needs Redis pub/sub so a job in one process reaches a tab held by another; proxies may cut idle streams |
| WebSocket            | Instant, two-way                                                                                            | All of SSE's costs plus its own protocol and auth; two-way isn't needed                                                                  |

A booking notice that is 30 s late harms nobody, and the user's own actions already show a popup at once. Section 10 shows how SSE can be added later without changing anything else.

## 7. Clicking a notification

| Type                | Goes to                                       |
| ------------------- | --------------------------------------------- |
| `BOOKING_CONFIRMED` | `/bookings?tab=upcoming&booking=<bookingId>`  |
| `BOOKING_CANCELLED` | `/bookings?tab=cancelled&booking=<bookingId>` |
| `EVENT_CANCELLED`   | `/bookings?tab=cancelled&booking=<bookingId>` |

- **`?booking=<id>` on My bookings:** the card with that id scrolls into view, gets a short highlight ring, and receives focus for keyboard and screen reader users. Then the parameter is removed from the URL (replace, no new history entry), as `?book=1` already is on the event page.
- **The booking isn't on the first page of that tab** (or the tab changed meanwhile, such as an event that has since ended): the page shows the tab as usual and a toast "That booking is in another tab". The id is a UUID checked before use, so the parameter can't inject anything.
- **Order of actions:** mark read in the cache at once, send `POST …/read` in the background, then navigate. A failed mark-as-read is retried on the next poll; it never blocks the navigation.
- **Guests** never see the bell. A notification link opened after logging out goes through the normal login redirect and back.

## 8. Frontend structure

```
features/notifications/
  api/notifications.api.ts        list, unreadCount, markRead, markAllRead
  hooks/useUnreadCount.ts         the 30 s poll, paused while idle
  hooks/useNotifications.ts       useInfiniteQuery with the cursor
  hooks/useMarkRead.ts            optimistic: dot and count drop at once, rolled back on error
  components/NotificationBell.tsx the button, the badge, the popover (shadcn Popover; Sheet on phones)
  components/NotificationItem.tsx one row
  utils/describe.ts               type + data → icon, title, sentence, route
lib/queryKeys/notifications.ts    keys, so bookings and notifications never import each other
```

- **Logging out** clears the notification queries with the rest of the cache (`clearSession`), so the next user never sees the last one's bell.
- **Accessibility:** the button's name is "Notifications, 3 unread" (or "Notifications"), `aria-expanded` on the button, the list is a `list` of buttons, Escape closes and returns focus to the bell. A rising count is announced once in a polite live region ("1 new notification"), never on every poll. Badge colours must pass AA contrast in both themes.
- **Relative time** ("5 min ago") uses `Intl.RelativeTimeFormat`, with the full date in a `title` and `<time dateTime>`.

## 9. Behaviour in edge cases

| Case                                                  | Result                                                                                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| A job runs twice                                      | `ON CONFLICT DO NOTHING`: one entry                                                                                          |
| Redis is down when the booking is made                | The outbox row waits (background-jobs §3); the bell entry and the email both appear once Redis is back                       |
| The event is deleted after the "confirmed" entry      | The old entry still reads correctly (snapshot); an "Event cancelled" entry follows                                           |
| The user is deleted                                   | Their notifications go with them (`onDelete: Cascade`)                                                                       |
| An admin deletes an event with 300 bookings           | The existing fan-out pages through 100 people at a time and writes one entry per **booking** (so each links to its own card) |
| Two tabs open                                         | Each polls; marking read in one shows in the other on its next poll or focus                                                 |
| Mark-as-read for an entry already read in another tab | `204`, nothing changes                                                                                                       |
| The panel is open when a new entry arrives            | It appears at the top on the next poll; "Show more" is unaffected (cursor, not offset)                                       |

**Cleanup**, added to the nightly `maintenance.cleanup` job (03): read notifications older than 90 days and any older than 1 year are deleted, in batches of 1,000 so a large delete never holds a long lock.

## 10. Growing it later (not in this build)

- **Instant delivery (SSE):** add `GET /api/notifications/stream`. The notifier publishes `{ userId }` to a Redis channel after inserting; each API process forwards it to that user's open streams, and the browser then refetches the count. Polling stays as the fallback, so nothing above changes.
- **More channels (browser push, SMS):** one more step in the notifier, beside email and in-app.
- **Preferences:** a `NotificationPreference (userId, type, channel, enabled)` table the notifier reads before each channel.
- **Admin notices** (an event selling out, a failed email): new types, and the notifier picks admins as the recipients.

## 11. Testing

| Level      | What                                                                                                                                                                                             | How                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| Unit       | Each processor writes the in-app entry with the right type, user and snapshot, then adds the email job; a repeat writes nothing new                                                              | Fake repository, `InlineJobQueue` |
| Unit       | Event cancelled: one entry per cancelled booking across several pages of people                                                                                                                  | Fakes                             |
| Repository | `ON CONFLICT` against the real database; list order; cursor across equal `createdAt`; unread count; read-all touches only the caller                                                             | Test database                     |
| API        | Every route: guest 401; own rows only; another user's id 404; bad cursor and limit 400; read twice 204; rate-limit rows exist                                                                    | Supertest                         |
| API        | Booking → after the job runs, the count is 1 and the list shows it; with Redis down, it appears once Redis is back                                                                               | Supertest + `redis-test`          |
| Web        | Bell hidden for guests; badge 0 / 3 / "9+"; panel states (skeleton, empty, error, list, Show more); click marks read at once and navigates to the right URL; rollback on error; logout clears it | Vitest + Testing Library + MSW    |
| Web        | Idle stop: no request after 30 min without input even with the tab visible; the first input fetches at once and polling resumes; listeners removed on unmount                                    | Vitest, fake timers               |
| Web        | My bookings with `?booking=<id>`: focuses and highlights the card, removes the parameter; unknown id shows the toast                                                                             | Vitest                            |
| Web        | `describe.ts`: every type gives text and a route; a new type without a case fails typecheck (`never` check)                                                                                      | Plain function tests              |
| Playwright | Book → within a few seconds the bell shows 1 → click → My bookings with that card focused → bell shows 0; axe on the open panel in both themes                                                   | Real API and queue, test database |

## 12. Phases

Each phase is one red commit, then one green commit.

### N0: Rules (docs only)

- decisions.md entries N1–N6 below, after review.

### N1: Inbox table and repository

- **Red:** repository tests in section 11.
- **Green:** the Prisma model, the migration with the partial index, `notification.repository.ts` (`createOnce`, `list`, `unreadCount`, `markRead`, `markAllRead`).

### N2: The notifier writes in-app entries

- **Red:** processor tests; the booking-to-count API test.
- **Green:** the three processors write the entry before adding the email job; `event.cancelled` reads cancelled bookings (not only people) for the in-app channel.

### N3: API routes

- **Red:** route tests, rate-limit rows, shared schema tests.
- **Green:** controller, routes, `PublicNotification` and the cursor schema in `packages/shared`, policies.

### N4: Bell and panel

- **Red:** web tests for the bell, the panel and `describe.ts`.
- **Green:** `features/notifications/`, the bell in `AppLayout`, query keys, the 2 s refetch after booking and cancelling, `useIdle` and the idle stop.

### N5: Open the booking

- **Red:** My bookings `?booking=<id>` tests; the Playwright flow.
- **Green:** focus and highlight in My bookings; the toast; cleanup in the nightly job.

### N6: Docs

- architecture.md: `features/notifications/` and the inbox. tracker.md. This file marked done.

**Done when:** booking a ticket puts an unread entry on the bell within one poll, clicking it opens that booking, every test passes with Redis on and off, and axe passes on the open panel.

## 13. Rules for decisions.md (drafts, for review)

| #   | Rule                                                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | **In-app notifications** are written by the notification jobs, never by the request: booking confirmed, booking cancelled, and event cancelled (one per cancelled booking).                                             |
| N2  | **One entry per event per person:** `(userId, dedupeKey)` is unique, so a retried job never adds a second one.                                                                                                          |
| N3  | **Stored as type + snapshot data**, not text or links. The web app builds the sentence and the route.                                                                                                                   |
| N4  | **Private:** every route reads and changes only the caller's rows; anyone else's id is 404.                                                                                                                             |
| N5  | **Delivery is by polling** the unread count every 30 s while the tab is visible and the user has been active in the last 30 minutes, and at once on focus or the first input after idling. Up to 30 s late is accepted. |
| N6  | **Kept** 90 days after being read, at most 1 year.                                                                                                                                                                      |

## 14. Trade-offs and limits

- **Up to 30 s late** for things the user didn't do themselves (an admin cancelling the event). Instant delivery is section 10's SSE step.
- **Polling costs a small query per open tab every 30 s.** It stops in hidden tabs and after 30 idle minutes, and the partial index keeps it cheap. A user back from idle sees the count after their first input, not before.
- **Snapshots can go out of date:** an entry keeps the event name it had when written. That is intended: it records what the user was told at that moment.
- **About 1 s between the booking and its entry,** because the job writes it. The booking popup already confirms the booking at once.
