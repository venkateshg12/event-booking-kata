# Frontend pages and components

Every page, its parts, its states and its popups, for the core and the extra features.
The look (colours, type, spacing, wireframes) is in [design.md](../design.md) and is not repeated here; this file says **what each screen is made of and how it behaves**. Popups follow [design.md](../design.md).

_Written: 2026-12-12._

---

## 1. Features

From research on booking sites (Eventbrite, Luma, Meetup, BookMyShow; Baymard's event ticketing research) and what fits our API.
"Backend" means it has its own red/green group and a decisions.md entry ([build plan](build-plan.md)).

### Core

| #   | Feature                                                                         | Needs                                  |
| --- | ------------------------------------------------------------------------------- | -------------------------------------- |
| C1  | Browse without logging in; log in only to book                                  | **Backend** B1 (E12)                   |
| C2  | Auth pages: register, login, activate, forgot/reset, Google                     | Frontend                               |
| C3  | App shell: top bar for guests and users, phone menu, 404, error boundary        | Frontend                               |
| C4  | Events list: search, category chips, date and price filters, URL filters, pages | Frontend                               |
| C5  | Event page `/events/:id`, shareable, booking panel, back after login            | **Backend** B2 (`GET /api/events/:id`) |
| C6  | Seat states: "48 seats left", "Only 6 left", "Sold out", "Started"              | Frontend                               |
| C7  | Booking dialog with summary, confirmation popup                                 | Frontend                               |
| C8  | My bookings: tabs in the URL, cancel with a warning                             | Frontend                               |
| C9  | Admin: manage events (table, create, edit, add seats, delete)                   | Frontend                               |

### Extras, in build order

| #   | Feature                                                    | Needs                                                                   |
| --- | ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| X2  | Quick filters: Free, Today, This weekend                   | Frontend                                                                |
| X3  | Share link; Add to calendar                                | Frontend                                                                |
| X4  | Dark mode (light, dark, system)                            | Frontend                                                                |
| X1  | Sorting: soonest, price low→high, price high→low, name A→Z | **Backend** B3 (`sort`)                                                 |
| X6  | Admin stats: sold, revenue, fill per event, plus totals    | **Backend** B4 (`/api/admin/events`, `/api/admin/stats`)                |
| X5  | Profile: details, change name, change password             | **Backend** B5 (`PATCH /api/auth/me`, `POST /api/auth/password/change`) |
| X7  | "Selling fast" badge                                       | **Backend** B6 (`sellingFast` in `PublicEvent`)                         |
| X8  | Event description                                          | **Backend** B7 (column, schemas)                                        |
| X9  | Admin sees past events                                     | **Backend** B8 (`when=past` on `/api/admin/events`)                     |
| X10 | My bookings in pages ("Load more")                         | **Backend** B9 (`page` on `GET /api/bookings/me`)                       |

### Total seats without a new column (X6, X7)

As you asked: **total seats = `seatsAvailable` + tickets in CONFIRMED bookings.** I checked it against every way seats change:

| Change        | `seatsAvailable` | Confirmed tickets | Total                                 |
| ------------- | ---------------- | ----------------- | ------------------------------------- |
| Book _n_      | − _n_            | + _n_             | same ✅                               |
| Cancel _n_    | + _n_            | − _n_             | same ✅                               |
| Add seats _n_ | + _n_            | —                 | + _n_ ✅                              |
| Delete event  | —                | all → cancelled   | not shown (deleted events are hidden) |

It can't drift, because it is never stored. A stored `totalSeats` column would need updating inside every booking, cancel and add-seats transaction, and a migration filling it for old rows; one missed path and it is wrong forever. **I agree with deriving it.** The cost is one grouped query (`SUM(tickets) … WHERE status = 'CONFIRMED' GROUP BY eventId`) per page of 12 events, served by the existing `Booking(eventId)` index. I'd only switch to a stored column if lists ever got slow, which needs far more data than this app will have.

**Decided (X7):** the public reply gets a **`sellingFast: boolean`** worked out on the server, not the sold count. Reasons: the rule lives in one place (the API) instead of being copied into the web; and guests don't see exact sales numbers, which real sites keep private (they show "Selling fast", not "312 sold"). Admins get the numbers in X6. The 70% is one named constant, `SELLING_FAST_SHARE = 0.7`, in `packages/shared/src/event.ts`.

### Left out, and why

| Feature               | Why not                                                                   |
| --------------------- | ------------------------------------------------------------------------- |
| Guest checkout        | My bookings and cancelling need an account.                               |
| Seat maps             | Events have no seat layout; tickets are general admission.                |
| Payments              | Not in the brief; architecture.md lists it as not planned.                |
| Event images          | architecture.md: image uploads not planned. The date tile replaces them.  |
| Waitlists, favourites | Not asked for; each needs new tables. Could follow later as new features. |

---

## 2. Every data screen has four states

DESIGN §5: **loading** (skeletons shaped like the content), **empty**, **error** (message + "Try again"), **data**.

| State   | Shared piece                                 | Rule                                                                         |
| ------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| Loading | `SkeletonGrid`, `Skeleton` rows              | Only on the **first** load. Later loads keep the old data (section 3 of 03). |
| Empty   | `EmptyState` (icon, title, text, one action) | Different text when filters are set (DESIGN §5.6).                           |
| Error   | `ErrorState` (message, "Try again")          | Only for failed **queries**; mutations use popups.                           |
| Data    | the page's own components                    |                                                                              |

A small `QueryState` helper picks the right one from a query, so every page handles all four the same way and none is forgotten.

---

## 3. App shell

### `AppLayout` — top bar + page

| Part            | Guest                               | User                     | Admin                                          |
| --------------- | ----------------------------------- | ------------------------ | ---------------------------------------------- |
| Left            | ● Event Booking (link to `/events`) | same                     | same                                           |
| Links           | Events                              | Events, My bookings      | Events, My bookings, Manage events, Stats (X6) |
| Right           | Theme button, Log in, **Sign up**   | Theme button, `UserMenu` | same                                           |
| Session loading | grey circle skeleton                | —                        | —                                              |

- `UserMenu` (shadcn `dropdown-menu`): name, email, Profile (X5), **Log out**.
- `ThemeToggle` (X4): in the top bar for everyone, not in the account menu, so a guest can choose too.
- Phones (< `md`): links and the account area move into a `Sheet` opened by a menu button.
- The active link uses `NavLink`'s active state: `text-zinc-900 font-medium` (DESIGN §4), plus `aria-current="page"` (NavLink adds it).
- **Skip to content** link, first in the tab order, visible on focus.
- A thin progress bar at the top while a lazy page downloads.
- `<Toaster />` (sonner) is mounted once in the root layout, bottom-right; on phones sonner stretches it across the screen.

### `AuthLayout`

No top bar. App name above one centred card (DESIGN §4). Holds `<Outlet/>`.

### `RouteErrorBoundary`

"Something went wrong" + **Reload** + "Go to events". Shows the error's message only in development.

### `NotFoundPage`

DESIGN §5.10. Also used for an event that doesn't exist (with "Event not found").

---

## 4. Auth pages

All five follow DESIGN §5.1–5.5 and the behaviour in [routing and auth](routing-and-auth.md) §7.

| Page               | Components                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| RegisterPage       | `AuthCard`, `FormField` + `PasswordInput`, `SubmitButton`, `GoogleSignInButton`, link to login |
| LoginPage          | The same parts, "Forgot password?" link, link to register                                      |
| VerifyEmailPage    | Card with spinner → success redirect, or the expired-link card                                 |
| ForgotPasswordPage | `EmailForm`                                                                                    |
| ResetPasswordPage  | `ResetPasswordForm`                                                                            |

Forms use React Hook Form + `zodResolver(sharedSchema, friendlyErrors)` + `components/common/FormField` (label, input, hint, error). `friendlyErrors` (`features/auth/schemas.ts`) swaps Zod's default texts for plain ones ("Enter your name"); messages the shared schema sets itself win, so client and server say the same thing:

- Errors show **after the field is left or the form is sent** (`mode: 'onTouched'`), under the field, linked with `aria-describedby`; the field gets `aria-invalid`.
- Sending: the button shows a spinner and says "Logging in…"; the fieldset is disabled.
- After a failed send, focus moves to the first field with an error.

| When                     | Popup / toast                                        |
| ------------------------ | ---------------------------------------------------- |
| Registered               | **success** popup "Check your email" → Go to login   |
| Login before activating  | **info** popup "Activate your account" → OK          |
| Activation link failed   | **error** popup "Link expired" → Back to login       |
| Activated                | toast "Account activated"                            |
| Forgot password sent     | **success** popup "Check your email" → Back to login |
| Password changed (reset) | **success** popup "Password changed" → Log in        |

---

## 5. Events page — `/events`

DESIGN §5.6 wireframe.

```
EventsPage
├── PageHeader              "Upcoming events" / "Find something to do."
├── EventFilters
│   ├── SearchInput         name (debounced)
│   ├── VenueInput          venue (debounced)
│   ├── CategoryChips       All + EVENT_CATEGORIES (toggle buttons, aria-pressed)
│   ├── QuickFilters        Free · Today · This weekend          (X2)
│   ├── DateRange           From / To (native date inputs)
│   ├── PriceRange          ₹ min – ₹ max
│   ├── SortSelect          Soonest · Price ↑ · Price ↓ · Name   (X1)
│   └── ClearFilters        only when a filter is set
├── ResultsSummary          "24 events" (aria-live="polite")
├── EventGrid               1 / 2 / 3 columns
│   └── EventCard ×12
└── Pagination              only when totalPages > 1
```

`SortSelect` is the browser's own `<select>`, labelled "Sort by": it works with the keyboard and on phones and adds nothing to the first load.

**Phones:** search and chips stay visible; dates and prices fold into a **"More filters"** button (with a count, "More filters · 2") that shows and hides them in place. Sort (X1) joins them there.

### `EventCard`

| Part       | Content                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DateTile` | Month over day, category colours (DESIGN §2)                                                                                                                |
| Category   | Small capitals beside the tile (the tile's colour is never the only sign)                                                                                   |
| Date line  | `SAT, 1 MAR · 6:30 PM` (user's time zone)                                                                                                                   |
| Name       | `<h3>` with a link to `/events/:id`; the link's area covers the card (`after:absolute after:inset-0`), so the whole card is clickable but is announced once |
| Venue      | pin icon + venue                                                                                                                                            |
| Bottom row | Price (`₹500` / `Free`), `SeatsBadge`, **Book** button (above the card link, `relative z-10`)                                                               |

Hover or focus on the card prefetches the event's details ([architecture](architecture.md) §7).

### `SeatsBadge` and the seat state

One function, `seatState(event, now)`, decides what every card, the event page and the booking dialog show:

| State         | When                                                                           | Shown                 | Book button           |
| ------------- | ------------------------------------------------------------------------------ | --------------------- | --------------------- |
| `started`     | `startsAt ≤ now` (only reachable on the event page; lists hide started events) | no badge              | off, reads "Started"  |
| `soldOut`     | `seatsAvailable = 0`                                                           | no badge              | off, reads "Sold out" |
| `few`         | 1–10 seats left                                                                | amber "Only 6 left"   | Book                  |
| `sellingFast` | `event.sellingFast` and more than 10 left (X7)                                 | indigo "Selling fast" | Book                  |
| `available`   | otherwise                                                                      | "48 seats left"       | Book                  |

Order matters: Started beats Sold out beats Only _n_ left beats Selling fast. Only one badge at a time (too many badges stop meaning anything).

**Sold out and Started turn Book off instead of removing it** (DECISIONS UI2). The button stays where people look for it and says why; its name is "Book Hamlet, Sold out", so the visible text is part of it (WCAG label in name). The badge is left out in those states, so the reason shows once.

**Sold out on the card**, not only on the event page: Baymard's research found people waste effort when they learn an event is sold out only after opening it.

### Book from a card

| Who                   | Click Book                             |
| --------------------- | -------------------------------------- |
| Guest                 | → `/login?redirect=/events/:id?book=1` |
| Session still loading | button disabled with a spinner         |
| User / admin          | opens `BookingDialog` for that event   |

`BookAction` (events feature) holds the Book button **and** the dialog, and the dialog stays mounted when the button turns off (sold out, started). That keeps the "Booking confirmed" popup on screen when the last seats sell out and the card stops offering Book. `?book=1` on the event page opens the dialog once, for a logged-in user only, then is removed from the URL (replace, so Back does not reopen it).

### States

| State                 | Shown                                              |
| --------------------- | -------------------------------------------------- |
| Loading (first)       | 6 card skeletons                                   |
| Loading (page/filter) | Old cards, faded (`opacity-60`), `aria-busy`       |
| Empty, no filters     | "No upcoming events yet."                          |
| Empty, filters        | "No events match your filters" + **Clear filters** |
| Error                 | "Couldn't load events" + **Try again**             |

---

## 6. Event page — `/events/:id` (C5)

```
EventDetailPage
├── BackLink                "← All events" (keeps the list's filters: goes Back if the user came from it)
├── EventHeader             DateTile (large), category, name <h1>, date line
├── EventMeta               full date · venue · price
├── SeatsBadge
├── EventDescription        (X8) only when there is one
├── EventActions            ShareButton (X3), AddToCalendar (X3)
└── BookingPanel            price, seats, Book button
```

| Screen  | Layout                                                                                                                     |
| ------- | -------------------------------------------------------------------------------------------------------------------------- |
| Desktop | Two columns: details on the left (`lg:col-span-2`), `BookingPanel` on the right, `sticky top-20`.                          |
| Phone   | One column; `BookingPanel` becomes a bar fixed to the bottom (price + Book), with page padding so it never covers content. |

- The document title becomes "Rock Night · Event Booking" (React 19 renders `<title>` from components).
- `?book=1` opens the dialog after login ([routing and auth](routing-and-auth.md) §5).
- **States:** loading → skeleton of the header and panel; **404** → "Event not found" + "Browse events" (deleted or wrong link); started → page shown, Book turned off and reading "Started"; error → "Couldn't load this event" + Try again.

### X3: Share and Add to calendar

| Button          | Does                                                                                                                                                                                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Share           | `navigator.share({ title, url })` where the browser has it (phones); closing the sheet does nothing. Otherwise, or if the sheet cannot open, copies the link and shows a toast "Link copied". If copying is refused, a popup shows the link to copy. |
| Add to calendar | Menu: **Google Calendar** (a link with the event's details) and **Download .ics** (Apple, Outlook). The `.ics` file is made in the browser (`utils/calendar/ics.ts`) and offered as a data link.                                                     |

- The link is always the event's own page, whatever else is in the address bar.
- Events have no end time. **Decided ([decisions](../decisions.md) UI1):** calendar entries last **2 hours**, from one constant `CALENDAR_DURATION_MINUTES = 120` in `constants/calendar.ts`, so a real end time can replace it later in one place.
- On the event page, Add to calendar goes when the event starts (also while the page is open) and stays for a sold-out event, which may be one the visitor booked. Share is always there.
- Also on confirmed upcoming booking cards, named "Add to calendar: <event>". Both pages use it, so `AddToCalendar` is in `components/common`.

---

## 7. Booking dialog (C7)

DESIGN §5.7 wireframe. shadcn `Dialog`, opened from a card or the event page.

```
BookingDialog
├── DialogHeader      name, full date, venue · seats left
├── TicketStepper     − n +   "Up to 7 per booking"
├── PriceSummary      n × ₹500 = ₹1,000 · Total ₹1,000   (Free → "Free")
└── ConfirmButton     "Book 2 tickets" / "Book for free"
```

- **Stepper limit:** 1 to `min(MAX_TICKETS, seatsAvailable)` (B1). At the limit, + is disabled and the hint says why ("Only 3 seats left" or "Up to 7 per booking"). It's a `group` with a label; the count is announced (`aria-live`).
- The event is **reloaded when the dialog opens**, so the limit uses the latest seats. If it is now sold out or started, the dialog says so instead of the stepper.
- Sending: button spinner, dialog can't be closed by accident mid-request (Escape and the backdrop are ignored while sending). A ref blocks a second click at once, before React has drawn the busy button, so a fast double click sends one request.
- **Idempotency-Key** (DECISIONS B11): each booking request carries a key kept in the dialog's state (the dialog stays mounted while closed). A retry after a failure sends the same key, so if the first request did book and only the reply was lost, the server returns that booking instead of a second one. A success or a different ticket count starts a new key.
- **Booking summary before confirming** = the price lines; nothing is charged, so there's no separate checkout page.

| Result                         | What happens                                                                                                                                                                                  |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Success                        | Dialog closes; **success** popup "Booking confirmed": "2 tickets for Rock Night · ₹1,000", buttons **View my bookings**. Lists and that event's page reload ([data layer](data-layer.md) §4). |
| 409 not enough seats / started | **error** popup "Could not book" with the server's message; that event reloads.                                                                                                               |
| 401 (session ended)            | Handled by refresh-and-retry; if that fails, the user goes to login with `redirect` back to the event.                                                                                        |
| Other error                    | **error** popup with `errorMessage`.                                                                                                                                                          |

---

## 8. My bookings — `/bookings` (C8)

DESIGN §5.8 wireframe.

```
MyBookingsPage
├── PageHeader       "My bookings"
├── BookingTabs      All · Upcoming · Past · Cancelled   (shadcn Tabs, value from ?tab=)
├── BookingList
│   └── BookingCard ×n
│       ├── date tile (plain: no category colour, bookings cannot import events)
│       ├── name (link to /events/:id), full date, venue
│       ├── "2 tickets · ₹1,000 · booked 11 Dec"
│       ├── BookingStatusBadge   Confirmed / Cancelled (+ "Cancelled on 12 Dec") / Ended
│       └── actions              Cancel · Add to calendar (X3)   (confirmed + not started only)
└── LoadMore         (X10)
```

- Status rules (DESIGN §5.8): Confirmed (emerald), Cancelled (grey), **Ended** for confirmed bookings whose event started. The total is what was paid (E11).
- **Cancel** → **warning** popup "Cancel this booking?" → "Yes, cancel it". Closing does nothing. Success → toast "Booking cancelled" and the badge turns at once ([data layer](data-layer.md) §4). 409 or 404 → error popup "Could not cancel", list reloads. The popups live on the page, not on a card, because a reload can remove the card (a booking cancelled elsewhere leaves Upcoming) while its popup is open.
- The event link goes to the event page; for a deleted event it shows the 404 state, which is honest.
- Empty states per tab (DESIGN §5.8): "No bookings yet" + **Browse events**; "No upcoming bookings"; "No past bookings"; "No cancelled bookings".

---

## 9. Admin — `/admin/events` (C9), loaded lazily

DESIGN §5.9 wireframe.

```
ManageEventsPage
├── PageHeader       "Manage events"  [+ New event]
├── AdminFilters     name search, category chips, Upcoming · Past (X9)
├── EventTable       (≥ md) shadcn Table
│   └── row: Code (mono) · Name · Category · Starts · Price · Seats · Sold (X6) · ⋯
├── EventRowCards    (< md) one compact card per event, same menu
├── Pagination
├── EventFormDialog  create / edit
└── AddSeatsDialog
```

- Seats in amber at 10 or fewer, red at 0 (DESIGN §5.9).
- The filters are the events page's own pieces (`useEventFilters`, `EventFilters`), kept in shared folders so both pages use the same code. Empty table: "No events yet" with no button, because New event is already in the header.
- **⋯ menu:** Edit, Add seats, Delete (red). For started events (X9 past tab) the menu items are disabled with the reason "This event has started" (E7).
- **EventFormDialog:** form schema in `features/admin/schemas.ts`: code shown uppercase as typed (E1), start time as a local date-time field converted to ISO (must be future, E5), price in rupees with up to 2 decimals → paise (E4), seats only when creating (E6), description textarea (X8, optional, counter "0/2000"). It `.pipe()`s into `createEventSchema` / `updateEventSchema`, so the shared rules still decide.
- **AddSeatsDialog:** one whole-number field (≥ 1), "Now 48, after: 73".

| Result                        | Shown                                                                                                                                                |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Created / saved / seats added | **toast** "Event saved" / "Seats added"; dialog closes; table reloads                                                                                |
| 409 code used                 | under Code: "Event code is already used" (E2)                                                                                                        |
| 409 started, 404 gone         | **error** popup "Could not save"; table reloads                                                                                                      |
| Delete refused (409, 404)     | **error** popup "Could not delete"; table reloads                                                                                                    |
| Delete                        | **warning** popup "Delete Rock Night?" "Its confirmed bookings will be cancelled. This cannot be undone." → "Yes, delete it" → toast "Event deleted" |

### X6: Admin stats — `/admin/stats`

```
AdminStatsPage
├── StatTiles        Upcoming events · Tickets sold · Revenue · Average fill
└── StatsTable       Event · Starts · Sold / Total · Fill bar · Revenue · Bookings
```

- Numbers in `tabular-nums`; the fill bar has its percentage written next to it (colour is never the only sign).
- Revenue = sum of confirmed bookings' `totalPrice` (what people paid, E11); nothing is "₹0", not "Free".
- Average fill and the rounding: E15. A row's percentage is rounded down.
- The table is paged (12 a page) and takes no filters; the totals are over every upcoming event. On a phone only the table scrolls sideways, and the box that scrolls can be reached with the keyboard.
- `FillBar` is a small element of our own with `role="progressbar"`, not shadcn's `progress`, so the first load doesn't grow.
- Same Upcoming / Past switch as the table (X9).

---

## 10. Profile — `/profile` (X5), loaded lazily

```
ProfilePage
├── ProfileDetails       name, email, role badge (Admin), "Member since Dec 2026"
├── NameForm             change name (registerSchema's name rule)
└── ChangePasswordForm   current password, new password, confirm
```

- Google-only accounts (no password): the password form is replaced by "You sign in with Google. To add a password, log out and use Forgot password on the login page." (the API says whether a password exists, B5). It isn't a link: the forgot-password page is for guests only.
- Success: name → toast "Name updated" and the top bar updates; password → toast "Password changed. Other devices were logged out."
- Wrong current password → under that field.

---

## 11. X4: Dark mode

- **Light**, **Dark**, **System**; default **Light**, as [design](../design.md) §1 chose. Chosen from the theme button in the top bar.
- `ThemeProvider` (React context) keeps the `dark` class on `<html>`, follows the device under System, and remembers the choice in `localStorage` under `theme`. If the browser blocks storage, the choice lasts as long as the page.
- A small script in `index.html` sets the class before React loads, so a dark page never flashes white.
- The colours are the shadcn variables, with dark values under `.dark` in `index.css` ([design](../design.md) §2); components use those names (`bg-card`, `text-foreground`, `text-muted-foreground`). Accent colours and category tiles have `dark:` pairs.
- `color-scheme: dark` makes the browser's own controls dark.
- Kept out of Zustand: [decisions](../decisions.md) §1 says Zustand holds only the user.
- Not themed: Google's own sign-in button.

---

## 12. Shared UI pieces

### shadcn/ui components

From DESIGN §8: `button`, `input`, `label`, `select`, `badge`, `card`, `tabs`, `dialog`, `table`, `dropdown-menu`, `skeleton`, `pagination`, `avatar`, `separator`.
Added by this plan:

| Component      | For                                                                        |
| -------------- | -------------------------------------------------------------------------- |
| `field`        | Labels, hints and errors for every form (shadcn's React Hook Form pattern) |
| `sonner`       | Toasts                                                                     |
| `sheet`        | Phone menu, phone filters                                                  |
| `textarea`     | Event description (X8)                                                     |
| `toggle-group` | Category chips, quick filters                                              |
| ~~`progress`~~ | Not added: `FillBar` (X6) is our own                                       |

Pick the **Radix** base when `shadcn init` asks (design.md §6's code uses Radix `Dialog`).

### Our own common components

| Component       | Job                                            |
| --------------- | ---------------------------------------------- |
| `AlertPopup`    | design.md §6, unchanged                        |
| `EmptyState`    | Icon, title, text, one action                  |
| `ErrorState`    | Message + Try again                            |
| `QueryState`    | Picks loading / empty / error / data           |
| `Pagination`    | Prev · Page n of m · Next, links with `?page=` |
| `PageHeader`    | `<h1>` + text + one action                     |
| `Splash`        | App name + spinner for guarded routes          |
| `SkeletonGrid`  | Card-shaped skeletons                          |
| `ThemeToggle`   | X4: Light, Dark, System                        |
| `AddToCalendar` | X3: Google Calendar or an .ics file            |

### Popups or toasts

DESIGN §6 (updated): **popups** when the user must read or decide (confirmed, rejected, warnings), **toasts** for small successes that need no answer.

| Toast                                   |
| --------------------------------------- |
| Event saved, Seats added, Event deleted |
| Booking cancelled                       |
| Account activated                       |
| Link copied (X3)                        |
| Name updated, Password changed (X5)     |
| Your session ended (refresh failed)     |

Toasts are announced politely to screen readers (sonner uses a live region) and stay at least 4 seconds.

---

## 13. Responsive layout

Phone first; breakpoints from DESIGN §7: `sm` 640, `md` 768, `lg` 1024.

| Screen         | Phone (< 640)                    | Tablet (≥ 640)       | Desktop (≥ 1024)          |
| -------------- | -------------------------------- | -------------------- | ------------------------- |
| Top bar        | App name + menu button (`Sheet`) | same until `md`      | Links inline              |
| Events grid    | 1 column                         | 2                    | 3                         |
| Filters        | Search + chips; rest in a sheet  | All inline, wrapping | All inline                |
| Event page     | One column, bottom Book bar      | One column           | Two columns, sticky panel |
| Booking dialog | Nearly full width                | `max-w-md`           | `max-w-md`                |
| My bookings    | Card stacks tile above text      | Tile beside text     | same                      |
| Admin table    | Cards                            | Cards until `md`     | Table                     |

Touch targets at least 40 px tall (DESIGN §7). Nothing scrolls sideways at 320 px wide.

---

## 14. Accessibility

DESIGN §7, plus:

| Rule                      | How                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| Every page has one `<h1>` | `PageHeader`; the event name on the event page                                                          |
| Focus after navigation    | On a route change, focus moves to the new `<h1>` (`tabIndex={-1}`), so screen readers hear the new page |
| Skip link                 | "Skip to content" → `<main id="main">`                                                                  |
| Landmarks                 | `<header>`, `<nav aria-label="Main">`, `<main>`                                                         |
| Live updates              | Result counts and the ticket count use `aria-live="polite"`                                             |
| Busy content              | `aria-busy` while a list reloads                                                                        |
| Toggle chips              | `aria-pressed`                                                                                          |
| Errors                    | `aria-invalid` + `aria-describedby` to the message; focus the first bad field                           |
| Dialogs                   | Radix: focus trap, Escape, focus returns to the button that opened it                                   |
| Icons                     | Decorative icons `aria-hidden`; icon-only buttons have `sr-only` text                                   |
| Motion                    | `motion-reduce:` turns off the card lift and the progress bar animation                                 |
| Checked                   | axe in Playwright on every main page (05)                                                               |
