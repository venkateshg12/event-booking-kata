# Frontend data layer

How the web app talks to the API: the client, one hook per call, query keys, what reloads after each change, errors, pagination, and filters in the URL.
Endpoints: [tracker.md](../tracker.md). Envelope: [decisions.md](../decisions.md) §5.

_Written: 2026-12-12. TanStack Query 5.108.7, Axios 1.22.0._

---

## 1. The API client

### `lib/http.ts`

One Axios instance, `baseURL: '/api'`, with the refresh-and-retry interceptor from [routing-and-auth.md](routing-and-auth.md) §6. Nothing else in the app creates an Axios instance.

### The envelope type (moved to `packages/shared` in group W1)

```ts
// packages/shared/src/api.ts
export type ApiErrorItem = { message: string; code?: string; field?: string };

export type ApiEnvelope<T, M = undefined> = {
  status: 'success' | 'error';
  data: T;
  meta?: M;
  errors?: ApiErrorItem[];
};

export type PageMeta = { page: number; pageSize: number; total: number; totalPages: number };
export type Page<T> = { items: T[]; meta: PageMeta };
```

### API functions

One file per feature, one function per endpoint. Each returns only what the page needs: `data`, or `{ items, meta }` for lists.

```ts
// features/events/api/events.api.ts
export const listEvents = async (query: EventQuery): Promise<Page<PublicEvent>> => {
  const path = hasFilters(query) ? '/events/search' : '/events'; // DESIGN §5.6; a sort alone is no filter
  const { data } = await http.get<ApiEnvelope<PublicEvent[], PageMeta>>(path, { params: query });
  return { items: data.data, meta: data.meta! };
};

export const getEvent = async (id: string) =>
  (await http.get<ApiEnvelope<PublicEvent>>(`/events/${id}`)).data.data;
```

| Feature  | Functions                                                                                                                                                            |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| auth     | `register`, `login`, `googleLogin`, `verifyEmail`, `resendActivation`, `getMe`, `logout`, `forgotPassword`, `resetPassword` (auth §7)                                |
| events   | `listEvents(query)`, `getEvent(id)` (B2)                                                                                                                             |
| bookings | `bookTickets({ eventId, tickets, idempotencyKey })` (`POST /events/:id/book`), `cancelBooking(id)`, `listMyBookings(tab, page)` (`GET /bookings/me`, 10 a page, X10) |
| admin    | `createEvent`, `updateEvent(id, body)`, `deleteEvent(id)`, `addSeats(id, seats)`; X6: `listAdminEvents(query)`, `getAdminStats()`                                    |
| profile  | X5: `updateName(name)`, `changePassword(body)`                                                                                                                       |

Prices go to and from the API in **paise**, dates as **ISO text**. Converting to rupees and local time happens only in `utils/format/` (display) and the form schemas (input).

---

## 2. Query keys

Keys and fetching are kept apart, so two features never need to import each other (booking reloads events; editing an event reloads bookings):

- **`lib/queryKeys/`** holds the keys only, as plain arrays, one file per area. Every feature may import them, to read, prefetch or invalidate.
- **`features/<name>/api/<name>.queries.ts`** puts a key and its fetch function together with `queryOptions` (TanStack Query 5), so a hook and a prefetch of the same query use the same key and the same types.

```ts
// lib/queryKeys/events.ts — no imports from any feature
export const eventKeys = {
  all: ['events'] as const,
  lists: () => [...eventKeys.all, 'list'] as const,
  list: (query: object) => [...eventKeys.lists(), query] as const,
  details: () => [...eventKeys.all, 'detail'] as const,
  detail: (id: string) => [...eventKeys.details(), id] as const,
};

// features/events/api/events.queries.ts
export const eventQueries = {
  list: (query: EventQuery) =>
    queryOptions({
      queryKey: eventKeys.list(query),
      queryFn: () => listEvents(query),
      placeholderData: keepPreviousData,
    }),
  detail: (id: string) =>
    queryOptions({ queryKey: eventKeys.detail(id), queryFn: () => getEvent(id) }),
};
```

Hooks use `eventQueries` (`useQuery(eventQueries.detail(id))`); mutations invalidate with `eventKeys` (`invalidateQueries({ queryKey: eventKeys.lists() })`).

| Keys          | Shape                                                                           |
| ------------- | ------------------------------------------------------------------------------- |
| `eventKeys`   | `['events','list',query]`, `['events','detail',id]`                             |
| `bookingKeys` | `['bookings','list',tab]` (X10: `['bookings','list',tab]` as an infinite query) |
| `adminKeys`   | `['admin','events',query]`, `['admin','stats',view]` (X6, X9)                   |
| `authKeys`    | none: the user lives in Zustand, `/me` is called by `loadSession` only          |
| `profileKeys` | none in X5: the profile shows the Zustand user                                  |

The query object (`query`) holds only defined values in a fixed order, so `{ page: 1 }` and `{ page: 1, name: undefined }` are the same key.

---

## 3. Hooks

One hook per API call. Components call hooks; hooks call API functions.

| Hook                                                                                                                | Kind     | Key / reloads             | Notes                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `useEvents(query)`                                                                                                  | query    | `eventKeys.list(query)`   | Keeps the old page on screen while the next loads.                                                                                   |
| `useEvent(id)`                                                                                                      | query    | `eventKeys.detail(id)`    | Starts with the card's data if the list already has it (`initialData` from the list cache, marked stale), so the page draws at once. |
| `useEventFilters()`                                                                                                 | URL      | —                         | Section 6.                                                                                                                           |
| `useBookTickets()`                                                                                                  | mutation | section 4                 | No optimistic update: the server decides the seats.                                                                                  |
| `useMyBookings(tab)`                                                                                                | infinite | `bookingKeys.list(tab)`   | `GET /api/bookings/me`; "Load more" asks for the next page.                                                                          |
| `useCancelBooking()`                                                                                                | mutation | section 4                 |                                                                                                                                      |
| `useLogin`, `useRegister`, `useLogout`, `useGoogleLogin`, `useVerifyEmail`, `useForgotPassword`, `useResetPassword` | mutation | section 4                 | Login-type hooks call `setUser`.                                                                                                     |
| `useCreateEvent`, `useUpdateEvent`, `useDeleteEvent`, `useAddSeats`                                                 | mutation | section 4                 |                                                                                                                                      |
| `useAdminEvents(query)`                                                                                             | query    | `adminKeys.events(query)` | `GET /api/admin/events` (X6). Admin queries have `staleTime: 0`: others book all the time, so every visit asks again.                |
| `useAdminStats(view)`                                                                                               | query    | `adminKeys.stats(view)`   | X6.                                                                                                                                  |
| `useUpdateName`, `useChangePassword`                                                                                | mutation | section 4                 | X5.                                                                                                                                  |

---

## 4. What reloads after each change

Invalidation marks a query old and reloads it if it is on screen; queries not on screen reload when next shown.

| After                                         | Reload                                                                                            | Why                                                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Book** (success)                            | `eventKeys.lists()`, **`eventKeys.detail(eventId)`**, `bookingKeys.all`, `adminKeys.all`          | Seats changed on cards and on the event page; a new booking exists; admin seat counts and stats changed. |
| **Book** (409: no seats, started)             | `eventKeys.lists()`, **`eventKeys.detail(eventId)`**                                              | Someone else got the seats, or the event started: show the real state (DESIGN §5.7).                     |
| **Cancel** (success)                          | `bookingKeys.all`, `eventKeys.lists()`, **`eventKeys.detail(booking.event.id)`**, `adminKeys.all` | The booking is now cancelled; its seats are back on the list and on that event's page.                   |
| **Cancel** (409, already cancelled / started) | `bookingKeys.all`                                                                                 | Show the booking's real status.                                                                          |
| **Create event**                              | `eventKeys.lists()`, `adminKeys.all`                                                              | A new event in lists.                                                                                    |
| **Update event**                              | `eventKeys.lists()`, `eventKeys.detail(id)`, `bookingKeys.all`, `adminKeys.all`                   | Name, venue and time show on booking cards too.                                                          |
| **Add seats**                                 | `eventKeys.lists()`, `eventKeys.detail(id)`, `adminKeys.all`                                      |                                                                                                          |
| **Delete event**                              | `eventKeys.lists()`, `removeQueries(eventKeys.detail(id))`, `bookingKeys.all`, `adminKeys.all`    | Gone from lists; its confirmed bookings are now cancelled (E8). Anyone on its page gets a fresh 404.     |
| Admin change rejected (409 started, 404 gone) | `eventKeys.all`, `adminKeys.all`                                                                  | DESIGN §5.9: refresh the table.                                                                          |
| **Log in** (any way)                          | `removeQueries` for `bookings`, `admin`                                                           | Never show another account's data.                                                                       |
| **Log out / session ended**                   | `queryClient.clear()`                                                                             |                                                                                                          |
| Update name (X5)                              | `setUser` with the reply                                                                          | The top bar shows the new name.                                                                          |

**Cancel without a full reload (DESIGN §5.8):** on success, the mutation first writes the returned booking into every cached `bookingKeys` list with `setQueriesData`, so the badge turns to Cancelled at once, and then invalidates as above. This is not optimistic: it uses the server's reply.

**My bookings in pages (X10):** `useMyBookings` is an infinite query; a reload after a booking or cancel reads every loaded page again. A change made elsewhere would shift the pages between two "Load more"s, so when the next page disagrees with the earlier ones (another total, or a booking twice) all of them are read again. A booking is shown once, by id.

Each mutation hook owns its reload list in `onSuccess`, next to the call, so adding X6's `adminKeys.all` is one line per hook.

---

## 5. Errors

### From the envelope to one type

```ts
// lib/apiError.ts
export type ApiError = {
  status: number | null; // null: no reply (offline, timeout)
  code?: string; // e.g. 'EMAIL_NOT_VERIFIED'
  message: string; // first error's message, or a general one
  fieldErrors: Record<string, string>; // from errors[].field
};

export const toApiError = (error: unknown): ApiError => {
  /* reads AxiosError → envelope */
};
export const errorMessage = (error: unknown) => toApiError(error).message; // design.md §6 helper, same name
```

| Reply                    | `message`                                                                | Shown as                                                                     |
| ------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| 400 with `field`s        | First message                                                            | **Under each field** (`form.setError(field, …)`), never a popup (DESIGN §6). |
| 400 without fields       | Server's message                                                         | Error popup, or the page's error line.                                       |
| 401 on login             | "Invalid email or password"                                              | Line above the button.                                                       |
| 401 elsewhere            | (handled by refresh-and-retry)                                           | Session ended toast if refresh fails.                                        |
| 403 `EMAIL_NOT_VERIFIED` | —                                                                        | Info popup "Activate your account".                                          |
| 403 other                | "You don't have access to this."                                         | Error popup.                                                                 |
| 404 on an event page     | —                                                                        | "Event not found" state with "Browse events".                                |
| 409                      | Server's message ("Not enough seats left", "Event code is already used") | Field error for the code; otherwise error popup.                             |
| 429 `RATE_LIMITED`       | Server's message ("Too many attempts. Try again in 12 minutes.")         | Line above the button on login, register and forgot password; never retried. |
| 429 without envelope     | "Too many requests. Please wait a moment and try again." (from a host)   | Same.                                                                        |
| 5xx                      | "Something went wrong. Please try again."                                | Error popup / page error state.                                              |
| No reply                 | "Can't reach the server. Check your connection."                         | Same.                                                                        |

`applyFieldErrors(form, apiError)` copies `fieldErrors` into React Hook Form, so every form handles server field errors the same way.

### Where errors are shown

| Kind                          | Who handles it                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------- |
| A query fails (list, detail)  | The page's **error state**: message and "Try again" (`refetch`). Never a popup.                     |
| A mutation fails              | The page, in the mutation's `onError`: field errors or `AlertPopup` (design.md §6).                 |
| A render crashes              | `RouteErrorBoundary` (route level): "Something went wrong" and "Reload". Other routes keep working. |
| A lazy page fails to download | Same boundary, with "Reload" (usually a new deploy replaced the file).                              |

---

## 6. Query client defaults

```ts
// lib/queryClient.ts
new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // lists and details are fresh for 30 s
      refetchOnWindowFocus: true, // coming back to the tab updates seat counts
      retry: (count, error) => {
        const status = toApiError(error).status;
        return (status === null || status >= 500) && count < 2; // never retry a 4xx
      },
    },
    mutations: { retry: false }, // never repeat a booking by accident
  },
});
```

The booking dialog reloads its event when it opens (`refetch` on open), so the stepper's limit uses the latest seats.

---

## 7. Pagination

The events list (E9: 12 a page) and the admin table use page numbers from the URL.

- `placeholderData: keepPreviousData`: the current page stays on screen, slightly faded (`isPlaceholderData`), while the next one loads. No jump to a skeleton.
- **Next page ahead of time:** when page _n_ arrives and `n < totalPages`, `queryClient.prefetchQuery(eventQueries.list({ ...query, page: n + 1 }))`.
- A page past the end (`?page=9` with 3 pages, e.g. after events started): the hook sees `page > totalPages > 0` and replaces the URL with the last page.
- Changing page scrolls to the top of the results, and moves focus to the results heading (for screen readers).
- My bookings is not paged in the core (the API returns all). X10 adds paging with a **"Load more"** button (`useInfiniteQuery`), which suits a personal list better than page numbers.

---

## 8. Filters, search and sort in the URL

`useEventFilters()` (in `src/hooks/`, shared by the events page and the admin table) is the only code that reads or writes event filters. Pages and components get `filters` and `setFilter`.

### URL ↔ API

| In the URL (what people see and share) | Sent to the API                                        |
| -------------------------------------- | ------------------------------------------------------ |
| `name=rock`                            | `name=rock`                                            |
| `venue=palace`                         | `venue=palace`                                         |
| `category=concert`                     | `category=concert`                                     |
| `from=2027-03-01` (a local day)        | `from=` start of that day, local, as ISO               |
| `to=2027-03-08` (a local day)          | `to=` end of that day (23:59:59.999), local, as ISO    |
| `minPrice=500` (rupees)                | `minPrice=50000` (paise)                               |
| `maxPrice=1000` (rupees)               | `maxPrice=100000`                                      |
| `free=1` (X2)                          | `maxPrice=0`                                           |
| `when=today` / `when=weekend` (X2)     | `from`/`to` for that range, worked out at request time |
| `sort=price-asc` (X1)                  | `sort=price-asc`                                       |
| `page=2`                               | `page=2`                                               |

Rupees and plain dates in the URL keep links readable (`?minPrice=500`, not `?minPrice=50000&from=2027-02-28T18:30:00.000Z`). The conversion lives in `utils/events/filtersToQuery.ts` and is unit tested.

### Rules

| Rule                              | How                                                                                                                                                        |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bad values never break the page   | The URL is parsed with a web schema built from `searchEventsSchema`; any value that fails is dropped (`?page=abc` → page 1, `?category=opera` → all).      |
| Typing waits                      | Name, venue **and price** fields keep their own text and write to the URL 300 ms after typing stops (`DebouncedInput`), so "500" is one search, not three. |
| Typing doesn't flood the history  | Text changes use `setSearchParams(…, { replace: true })`. Chips, dates, prices, sort and page **push**, so Back undoes them.                               |
| Any filter change resets the page | `setFilter` always drops `page`.                                                                                                                           |
| Defaults stay out of the URL      | `page=1`, `sort=date` and empty values are removed, so `/events` stays clean.                                                                              |
| Clear filters                     | Removes every filter and the page. The sort is not a filter: it stays, and choosing one shows no button.                                                   |
| Scroll                            | Filter and page changes use `preventScrollReset` and scroll to the results themselves.                                                                     |

The admin table uses the same hook with its own key prefix, so it gets the same URL rules (DESIGN §5.9).

### Same rules for My bookings

`/bookings?tab=past`: the tab is read from the URL, checked against `BOOKING_TABS`, `all` is left out of the URL, and switching tabs pushes history.
