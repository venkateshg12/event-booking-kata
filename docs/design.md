# Frontend Design

How the web app looks and behaves, screen by screen. Build it with the frontend (step 5).
Rules come from [decisions.md](decisions.md), structure from [architecture.md](architecture.md).

_Last updated: 2026-12-11_

---

## 1. Inspiration

The look borrows the **style** of two event sites. Nothing else: no code, logos, images or text.

| From       | What we take                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| **Luma**   | Calm pages with lots of white space, one centred column, soft rounded cards, muted grey text, one accent colour |
| **Meetup** | A grid of event cards for browsing, the date in small accent capitals above the title, a row of filter chips    |

Our own choices on top:

- **No images.** Events have no pictures (image uploads are not planned), so each card shows a **date tile** in its category's colour instead.
- **Light theme by default**, with a dark theme and a 'system' choice (X4). shadcn's colour variables carry both.
- **One primary action per screen**: "Book", "Cancel booking", "New event".

---

## 2. Design tokens

### Colours

Set as shadcn CSS variables, so every component picks them up.

| Use                | Colour           | Tailwind      |
| ------------------ | ---------------- | ------------- |
| Primary (buttons)  | Indigo `#4F46E5` | `indigo-600`  |
| Primary hover      | `#4338CA`        | `indigo-700`  |
| Page background    | `#FAFAFA`        | `zinc-50`     |
| Cards, dialogs     | White            | `white`       |
| Main text          | `#18181B`        | `zinc-900`    |
| Secondary text     | `#71717A`        | `zinc-500`    |
| Borders            | `#E4E4E7`        | `zinc-200`    |
| Error, destructive | `#DC2626`        | `red-600`     |
| Success, confirmed | `#059669`        | `emerald-600` |
| Warning, few seats | `#D97706`        | `amber-600`   |

**Category colours**, used for the date tile and the category badge (light background, dark text):

| Category   | Tile background | Text          |
| ---------- | --------------- | ------------- |
| Concert    | `rose-100`      | `rose-700`    |
| Conference | `sky-100`       | `sky-700`     |
| Sports     | `emerald-100`   | `emerald-700` |
| Theatre    | `amber-100`     | `amber-800`   |

### Dark theme (X4)

The same variable names get other values under `.dark`, so components need nothing extra. Text pairs stay at 4.5:1 or better.

| Use             | Light          | Dark                       |
| --------------- | -------------- | -------------------------- |
| Page background | `zinc-50`      | `zinc-950`                 |
| Cards, dialogs  | `white`        | `zinc-900`                 |
| Main text       | `zinc-900`     | `zinc-50`                  |
| Secondary text  | `zinc-500`     | `zinc-400`                 |
| Muted fills     | `zinc-100`     | `zinc-800`                 |
| Borders, inputs | `zinc-200`     | `zinc-800`, `zinc-700`     |
| Primary buttons | `indigo-600`   | the same (white text)      |
| Accent text     | the 600/700    | the 300/400 of each colour |
| Category tiles  | 100 behind 700 | 950 behind 300             |

The primary button keeps indigo in both themes. Native controls (date pickers, lists, scrollbars) follow through `color-scheme`.

### Type

- Font: **Inter** (system sans-serif as fallback).
- Page title: `text-3xl font-semibold tracking-tight`
- Card title: `text-lg font-semibold`
- Body: `text-sm` on cards and tables, `text-base` in forms
- Date line above a title: `text-xs font-semibold uppercase tracking-wide text-indigo-600`
- Numbers that line up (prices, seats): `tabular-nums`

### Spacing, shape and depth

| Token        | Value                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------- |
| Page width   | `max-w-6xl mx-auto px-4 sm:px-6`                                                                  |
| Form width   | `max-w-sm` (auth), `max-w-lg` (event form)                                                        |
| Section gap  | `space-y-8`                                                                                       |
| Card padding | `p-5`                                                                                             |
| Grid gap     | `gap-6`                                                                                           |
| Corners      | Cards and dialogs `rounded-2xl`, inputs and buttons `rounded-lg`, chips and badges `rounded-full` |
| Shadow       | Cards `shadow-sm`, on hover `shadow-md` and `-translate-y-0.5`                                    |
| Motion       | `transition` 150 ms; nothing moves more than that                                                 |

---

## 3. Formatting

| Value        | Shown as                                                               | Rule                                                          |
| ------------ | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| Price        | `₹500`, `₹1,250.50`, **`Free`**                                        | Paise ÷ 100, `Intl.NumberFormat('en-IN')`, no `.00`. 0 → Free |
| Date on card | `SAT, 1 MAR · 6:30 PM`                                                 | In the user's own time zone                                   |
| Date tile    | `MAR` over a large `1`                                                 |                                                               |
| Full date    | `Saturday, 1 March 2027 at 6:30 PM`                                    | Dialogs and booking cards                                     |
| Seats        | `48 seats left`, **`Only 6 left`**, **`Selling fast`**, **`Sold out`** | "Only n left" in amber when 10 or fewer                       |
| Total        | `3 × ₹500 = ₹1,500`                                                    | In the booking dialog                                         |

The API sends ISO dates and paise; formatting lives in `src/utils/` and nowhere else.

---

## 4. Layout

### Top bar (every page except the auth pages)

```
┌──────────────────────────────────────────────────────────────────────┐
│  ▣ Seatwise             Events   My bookings   Manage events    ☀  (AR) ▾ │
└──────────────────────────────────────────────────────────────────────┘
```

- White, `border-b`, sticky. On the left the logo (`public/favicon.svg`, 24px: an indigo ticket with a tick) and the name **Seatwise**. The same pair is on the auth pages and the splash; the logo is also the favicon.
- Below 380px the bar sits closer together (less padding, smaller name), so the guest bar fits 320px.
- **Guests** see the app name, **Events**, then **Log in** and **Sign up** on the right. While the session is still loading, the right side shows a small grey circle.
- **Manage events** appears only for admins (B3: admins also see Events and My bookings).
- The avatar shows the user's initials; its menu has the name, email and **Log out**.
- The current page's link is `text-zinc-900 font-medium`, the others `text-zinc-500`.
- On phones the links move into a menu button.
- Everything clickable shows the hand cursor (a base rule in `styles/index.css`: buttons, selects, tabs, menu items); disabled controls show "not allowed" or the arrow. Every link and button has a hover state.
- The **theme button** (☀ / ☾ / screen, for what is chosen) sits before the account area, for guests, users and admins, on every screen size. Its menu is **Light** (default), **Dark**, **System**. The auth pages follow the choice and have no button.

### Auth pages

No top bar. One centred card on the grey background, app name above it.

### Route guards (in `routes.tsx`)

| Route                                                               | Who                | Otherwise                           |
| ------------------------------------------------------------------- | ------------------ | ----------------------------------- |
| `/events`, `/events/:id`                                            | Everyone           | —                                   |
| `/login`, `/register`, `/forgot-password`, `/password/reset/:token` | Guests             | Logged in → `redirect` or `/events` |
| `/auth/verify/:token`                                               | Everyone           | —                                   |
| `/bookings`, `/profile`                                             | Any logged-in user | → `/login?redirect=…`               |
| `/admin/events`, `/admin/stats`                                     | Admins             | Guests → login; users → `/events`   |
| `/`                                                                 | Redirect           | → `/events`                         |
| Anything else                                                       | Not-found page     |                                     |

---

## 5. Screens

Every screen that loads data has four states: **loading** (skeletons the shape of the content, never a full-page spinner), **empty**, **error** (message and a "Try again" button), and **data**.

### 5.1 Register — `/register`

```
                    ▣ Seatwise
        ┌────────────────────────────────┐
        │  Create your account           │
        │  Book tickets in a few clicks. │
        │                                │
        │  Name      [               ]   │
        │  Email     [               ]   │
        │  Password  [               ]   │
        │  Confirm   [               ]   │
        │                                │
        │  [        Create account     ] │
        │  ─────────── or ───────────    │
        │  [ G  Continue with Google   ] │
        │                                │
        │  Have an account? Log in       │
        └────────────────────────────────┘
```

- Errors show under each field, from the shared Zod schema, after the field is left or the form is sent.
- Password hint below the field: "At least 8 characters".
- While sending, the button shows a spinner and the form is disabled.
- Success → **success** popup "Check your email", button "Go to login".
- 409 → error under the email field: "Email is already registered".
- The Google button appears only when a Google client ID is set.

### 5.2 Log in — `/login`

Same card: Email, Password, **Log in**, "Forgot password?" link on the right of the password label, Google button, "New here? Create an account".

- 401 → one message above the button: "Invalid email or password". Never says which one was wrong.
- 429 → the server's message in the same place: "Too many attempts. Try again in 12 minutes." Register and forgot password show it the same way, and clear it when sent again.
- 403 `EMAIL_NOT_VERIFIED` → **info** popup "Activate your account": the server has already emailed a new link.
- Success → `/events` (or the page the user first asked for).

### 5.3 Activate — `/auth/verify/:token`

A small centred card with a spinner: "Activating your account…". Success logs the user in and goes to `/events`. Failure shows "This link is invalid or has expired" and a link to log in, which sends a fresh link.

### 5.4 Forgot password — `/forgot-password`

Card: "Reset your password", one Email field, **Send reset link**, "Back to login".
Always shows the same **success** popup "Check your email", whether or not the account exists.

### 5.5 Reset password — `/password/reset/:token`

Card: "Choose a new password", New password, Confirm password, **Save password**.

- Success → **success** popup "Password changed", button "Log in". Every other device is logged out.
- 400 → "This link is invalid or has expired" with a link to `/forgot-password`.
- "Confirm password" is checked in the browser only (`features/auth/schemas.ts` extends `resetPasswordSchema`); the API receives just `password`.

### 5.6 Events — `/events`

```
 Upcoming events
 Find something to do.

 [ 🔍 Search by name                        ]  [ Venue        ]
 (All) (Concert) (Conference) (Sports) (Theatre)
 From [ date ]  To [ date ]   Price ₹[ min ] – ₹[ max ]   Clear filters

 ┌────────────────────┐ ┌────────────────────┐ ┌────────────────────┐
 │ ┌─────┐            │ │ ┌─────┐            │ │ ┌─────┐            │
 │ │ MAR │  CONCERT   │ │ │ MAR │  SPORTS    │ │ │ APR │  THEATRE   │
 │ │  1  │            │ │ │  8  │            │ │ │  2  │            │
 │ └─────┘            │ │ └─────┘            │ │ └─────┘            │
 │ SAT, 1 MAR · 6:30PM│ │ SAT, 8 MAR · 4 PM  │ │ WED, 2 APR · 7 PM  │
 │ Rock Night         │ │ City Marathon      │ │ Hamlet             │
 │ 📍 Palace Grounds   │ │ 📍 Cubbon Park      │ │ 📍 Ranga Shankara   │
 │                    │ │                    │ │                    │
 │ ₹500   48 left [Book]│ Free  Only 6 [Book]│ │ ₹750   [Sold out]  │
 └────────────────────┘ └────────────────────┘ └────────────────────┘

                         ‹ Prev   Page 1 of 3   Next ›
```

**Filters (E10)**

- Name search, venue, category chips, date range and price range. Prices are typed in rupees and sent as paise.
- Every filter and the page number live in the **URL** (`?name=rock&category=concert&page=2`), so a reload or a shared link shows the same results.
- Text fields wait 300 ms after typing stops. Changing any filter goes back to page 1.
- No filters → `GET /api/events`; any filter → `GET /api/events/search`.
- "Clear filters" appears only when a filter is set.
- On phones the date and price filters fold into a "More filters" button.

**Grid (E9)**

- 1 column on phones, 2 on tablets, 3 on desktops. 12 cards a page, earliest first.
- Pagination shows only when there is more than one page.
- Empty, no filters: "No upcoming events yet." Empty, with filters: "No events match your filters" and a "Clear filters" button.

**Event card**

- Date tile in the category colour, category in small capitals beside it.
- Date line, name (two lines at most), venue with a pin icon.
- Bottom row: price on the left; seats and the **Book** button on the right.
- **Sold out**: the Book button stays, turned off and grey, and reads "Sold out" (DECISIONS UI2). The seats text is left out, so the reason shows once. A started event's page does the same with "Started".
- The whole card opens the event page (`/events/:id`); the **Book** button opens the booking dialog directly. The card is a link with the event name as its text, so screen readers announce it once.

### 5.7 Booking tickets (dialog from the event card or the event page)

```
 ┌───────────────────────────────────────┐
 │  Rock Night                         ✕ │
 │  Saturday, 1 March 2027 at 6:30 PM    │
 │  Palace Grounds · 48 seats left       │
 │                                       │
 │  Tickets        [ − ]   2   [ + ]     │
 │  Up to 7 per booking                  │
 │                                       │
 │  2 × ₹500                    ₹1,000   │
 │  ─────────────────────────────────    │
 │  Total                       ₹1,000   │
 │                                       │
 │  [            Book 2 tickets        ] │
 └───────────────────────────────────────┘
```

- shadcn `Dialog`. The stepper goes from 1 to **the smaller of 7 and the seats left** (B1); the + button disables at the limit and says why.
- The total updates as the count changes. Free events show "Free" and the button says "Book for free".
- Success → the dialog closes, **success** popup "Booking confirmed", button "View my bookings". The event list refreshes so seats are right.
- 409 "Not enough seats left" or "This event has already started" → **error** popup with the server's message, then the list refreshes (someone else may have booked the seats).

### 5.8 My bookings — `/bookings`

```
 My bookings

 [ All ]  Upcoming   Past   Cancelled

 ┌────────────────────────────────────────────────────────────────┐
 │ ┌─────┐  Rock Night                              ● Confirmed   │
 │ │ MAR │  Saturday, 1 March 2027 at 6:30 PM                     │
 │ │  1  │  Palace Grounds                                        │
 │ └─────┘  2 tickets · ₹1,000 · booked 11 Dec       [ Cancel ]   │
 └────────────────────────────────────────────────────────────────┘
 ┌────────────────────────────────────────────────────────────────┐
 │ ┌─────┐  Hamlet                                  ○ Cancelled   │
 │ │ APR │  Wednesday, 2 April 2027 at 7:00 PM                    │
 │ │  2  │  Ranga Shankara                                        │
 │ └─────┘  1 ticket · ₹750 · booked 9 Dec                        │
 └────────────────────────────────────────────────────────────────┘
```

- Tabs (B9): **All, Upcoming, Past, Cancelled**, newest booking first. The tab lives in the URL: `/bookings?tab=past`.
- One card per booking, full width, in a single column.
- Status badge: **Confirmed** (emerald), **Cancelled** (grey, with "Cancelled on 12 Dec"), **Ended** for confirmed bookings of events that have started (grey).
- The total is the price **paid**, which never changes with the event's price (E11).
- **Add to calendar** and **Cancel** appear only on confirmed bookings of events that haven't started (B7). Add to calendar is a menu: **Google Calendar**, **Download .ics**. An entry lasts 2 hours (UI1).
- **Cancel** opens a **warning** popup "Cancel this booking?" with "Yes, cancel it"; closing it does nothing.
- After cancelling: a toast 'Booking cancelled', the card's badge turns to Cancelled without a full reload, and the events list and that event's page are refreshed.
- Bookings of deleted events show as Cancelled like any other (E8).
- Empty states per tab: "No bookings yet" with a "Browse events" button; "No upcoming bookings"; "No past bookings"; "No cancelled bookings".

### 5.9 Manage events — `/admin/events` (admins only)

```
 Manage events                                         [ + New event ]

 [ 🔍 Search by name ]  (All) (Concert) (Conference) (Sports) (Theatre)

 ┌──────────┬──────────────┬────────────┬───────────────┬────────┬───────┬─────┐
 │ Code     │ Name         │ Category   │ Starts        │ Price  │ Seats │     │
 ├──────────┼──────────────┼────────────┼───────────────┼────────┼───────┼─────┤
 │ ROCK-2027│ Rock Night   │ ● Concert  │ 1 Mar, 6:30 PM│ ₹500   │ 48    │  ⋯  │
 │ RUN-25   │ City Marathon│ ● Sports   │ 8 Mar, 4 PM   │ Free   │ 6     │  ⋯  │
 └──────────┴──────────────┴────────────┴───────────────┴────────┴───────┴─────┘
                         ‹ Prev   Page 1 of 2   Next ›
```

- shadcn `Table`, same filters and URL rules as the events page, 12 rows a page. Like users, admins see upcoming events only (E9).
- Code in a monospace font. Seats in amber when 10 or fewer, red at 0.
- The **⋯** menu: **Edit**, **Add seats**, **Delete** (in red).
- On phones the table becomes a list of compact cards with the same menu.

**New / edit event (dialog, `max-w-lg`)**

```
 Code       [ ROCK-2027        ]   3–20 letters, numbers or hyphens
 Name       [                  ]
 Venue      [                  ]
 Category   [ Concert        ▾ ]
 Starts     [ 2027-03-01 18:30 ]   your local time
 Price (₹)  [ 500.00           ]   0 for a free event
 Seats      [ 100              ]   only when creating
                                   [ Cancel ]  [ Create event ]
```

- The code is shown uppercase as it is typed (E1).
- The start time is a local date-time field, sent as an ISO date. It must be in the future (E5).
- Price is typed in rupees with up to 2 decimals and sent as paise (E4).
- **Seats only appear when creating** (E6). Editing never shows them.
- 409 "Event code is already used" → error under the Code field (E2).
- 409 "This event has already started" → **error** popup, then the table refreshes (E7).
- Success → the dialog closes, a toast 'Event saved', the table refreshes.

**Add seats (small dialog)**: "Add seats to Rock Night", one whole-number field (at least 1), current seats shown below it ("Now 48, after: 73").

**Delete**: **warning** popup "Delete Rock Night?" with "Its confirmed bookings will be cancelled. This cannot be undone." and "Yes, delete it" (E8). Success → toast 'Event deleted'.

### 5.10 Not found

Centred: large "404" in the secondary text colour (a paler grey failed contrast), "This page doesn't exist", and a "Go to events" button.

---

## 6. Popups and toasts

Two kinds of message:

- **Popups** (one `AlertPopup` for the whole app) when the user must read or decide: confirmations that start a next step, rejections, and warnings before something that can't be undone.
- **Toasts** (shadcn `sonner`) for small successes that need no answer. They close by themselves after about 4 seconds and are read out by screen readers.

Pages open a popup with `usePopup()`, which drives `AlertPopup` (shadcn `Dialog`); `errorMessage` turns an API error into its text.

| When                                | Type      | Button           |
| ----------------------------------- | --------- | ---------------- |
| Registered                          | `success` | Go to login      |
| Login before activating the account | `info`    | OK               |
| Forgot password sent                | `success` | Back to login    |
| Password changed                    | `success` | Log in           |
| Booking confirmed                   | `success` | View my bookings |
| Before cancelling a booking         | `warning` | Yes, cancel it   |
| Admin, before deleting an event     | `warning` | Yes, delete it   |
| Any failed request                  | `error`   | OK               |

For the two warnings, closing the popup without pressing the button does nothing.

The API has already emailed a fresh link when it returns `EMAIL_NOT_VERIFIED`, so the popup only says so.

More popups:

| When                                  | Type    | Title                  | Button        |
| ------------------------------------- | ------- | ---------------------- | ------------- |
| Login before activating               | `info`  | Activate your account  | OK            |
| Activation link failed                | `error` | Link expired           | Back to login |
| Booking rejected (seats, started)     | `error` | Could not book         | OK            |
| Admin change rejected (started, gone) | `error` | Could not save         | OK            |
| Admin delete rejected (started, gone) | `error` | Could not delete       | OK            |
| The browser refused to copy a link    | `error` | Couldn't copy the link | OK            |

Toasts:

| When                   | Text                                     |
| ---------------------- | ---------------------------------------- |
| Event created or saved | Event saved                              |
| Seats added            | Seats added                              |
| Event deleted          | Event deleted                            |
| Booking cancelled      | Booking cancelled                        |
| Account activated      | Account activated                        |
| Event link copied      | Link copied                              |
| Session ended          | Your session ended. Please log in again. |

Field errors stay **under the field**, never in a popup or a toast.

---

## 7. Accessibility and responsiveness

- Every input has a visible label; errors are linked to their field and read out by screen readers.
- Visible focus on everything: a thin line in the text colour (`--ring`: zinc-900, zinc-100 in dark mode), the border plus a 1px ring, shown only for keyboard focus.
- Text contrast of at least 4.5:1 in both themes: secondary text is `zinc-500` on white and `zinc-400` on the dark cards, never paler. The browser tests run axe on every page in light and dark. While a dropdown menu is open they skip one rule, `aria-hidden-focus`: the menu is modal and Tab cannot leave it.
- Colour is never the only signal: status badges have words, category tiles have the category name.
- Everything works with the keyboard; dialogs trap focus and close with Escape.
- Breakpoints: phone first, `sm` 640 px, `md` 768 px, `lg` 1024 px. Touch targets at least 40 px tall.

---

## 8. shadcn components to add

`button`, `input`, `label`, `select`, `badge`, `card`, `tabs`, `dialog`, `table`, `dropdown-menu`, `skeleton`, `pagination`, `avatar`, `separator`.

## 9. Not in this design

Event images, payment screens, and the job-queue dashboard (later, admin only). The event page and dark theme are designed in [frontend/pages-and-components.md](frontend/pages-and-components.md).
